// SPDX-License-Identifier: EPL-2.0
package org.eclipse.syson.studio;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.eclipse.sirius.components.capabilities.api.ICapabilityEvaluator;
import org.eclipse.sirius.components.core.api.IEditingContextSearchService;
import org.eclipse.sirius.web.application.project.services.api.IProjectEditingContextService;
import org.eclipse.sirius.web.domain.boundedcontexts.representationdata.services.api.IRepresentationContentSearchService;
import org.eclipse.sirius.web.domain.boundedcontexts.representationdata.services.api.IRepresentationMetadataSearchService;
import org.eclipse.sirius.web.domain.boundedcontexts.semanticdata.SemanticData;
import org.eclipse.sirius.web.domain.boundedcontexts.semanticdata.services.api.ISemanticDataSearchService;
import org.eclipse.sirius.web.projects.domain.services.api.IProjectSearchService;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.Succession;
import org.eclipse.syson.sysml.TransitionUsage;
import org.eclipse.syson.sysml.metamodel.util.ElementUtil;
import org.eclipse.syson.sysml.rest.api.SysONObjectRestService;
import org.springframework.data.jdbc.core.mapping.AggregateReference;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.ObjectMapper;

/** Read-only Studio projections. The original download endpoint remains the interchange format. */
@RestController
public class StudioReadController {
    private final ICapabilityEvaluator capabilities;
    private final IProjectSearchService projects;
    private final IProjectEditingContextService contexts;
    private final ISemanticDataSearchService data;
    private final IRepresentationMetadataSearchService metadata;
    private final IRepresentationContentSearchService content;
    private final IEditingContextSearchService editing;
    private final SysONObjectRestService elements;
    private final ObjectMapper json;

    public StudioReadController(ICapabilityEvaluator capabilities, IProjectSearchService projects, IProjectEditingContextService contexts,
            ISemanticDataSearchService data, IRepresentationMetadataSearchService metadata, IRepresentationContentSearchService content,
            IEditingContextSearchService editing, SysONObjectRestService elements, ObjectMapper json) {
        this.capabilities = capabilities;
        this.projects = projects;
        this.contexts = contexts;
        this.data = data;
        this.metadata = metadata;
        this.content = content;
        this.editing = editing;
        this.elements = elements;
        this.json = json;
    }

    private String context(String project) {
        // Same capability and default editing context as Sirius Web ProjectDownloadController.
        if (!this.capabilities.hasCapability("Project", project, "download")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        if (this.projects.findById(project).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return this.contexts.getEditingContextId(project).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private static void entry(ZipOutputStream zip, String name, byte[] value) throws IOException {
        zip.putNextEntry(new ZipEntry("studio/" + name));
        zip.write(value);
        zip.closeEntry();
    }

    private static ResponseStatusException unsupported() {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY);
    }

    @GetMapping(value = "/api/studio/{project}/snapshot", produces = "application/zip")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ResponseEntity<byte[]> snapshot(@PathVariable("project") String project) throws IOException {
        var id = UUID.fromString(this.context(project));
        var model = this.data.findById(id).orElseThrow(StudioReadController::unsupported);
        var ref = AggregateReference.<SemanticData, UUID>to(id);
        var output = new ByteArrayOutputStream();
        var names = new HashMap<UUID, String>();
        try (var zip = new ZipOutputStream(output)) {
            zip.setLevel(Deflater.BEST_SPEED);
            for (var doc : model.getDocuments()) {
                var bytes = doc.getContent().getBytes(StandardCharsets.UTF_8);
                var root = this.json.readTree(bytes);
                // Only serve the persisted formats verified with this distribution. Let the
                // standard exporter handle older formats, including any in-memory migrations.
                if (!root.path("content").isArray() || !"2026.11.0-202610271109".equals(root.path("migration").path("migrationVersion").asString(""))) {
                    throw unsupported();
                }
                names.put(doc.getId(), doc.getName());
                entry(zip, "documents/" + doc.getId() + ".json", bytes);
            }
            for (var view : this.metadata.findAllRepresentationMetadataBySemanticData(ref)) {
                if (!"siriusComponents://representation?type=Diagram".equals(view.getKind())) {
                    continue;
                }
                var key = view.getRepresentationMetadataId();
                var stored = this.content.findContentById(ref, AggregateReference.to(key)).orElseThrow(StudioReadController::unsupported);
                if (!"2026.7.0-202606240000".equals(stored.getMigrationVersion())) {
                    throw unsupported();
                }
                var diagram = this.json.readTree(stored.getContent());
                if (!diagram.path("nodes").isArray() || !diagram.path("edges").isArray()) {
                    throw unsupported();
                }
                var row = Map.of("id", key, "label", view.getLabel(), "targetObjectId", view.getTargetObjectId(), "representation", diagram);
                entry(zip, "representations/" + key + ".json", this.json.writeValueAsBytes(row));
            }
            entry(zip, "manifest.json", this.json.writeValueAsBytes(Map.of("documentIdsToName", names)));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(output.toByteArray());
    }

    private static Map<String, String> reference(Element element) {
        return element == null ? Map.of() : Map.of("@id", element.getElementId());
    }

    private static List<Map<String, String>> projectEnds(List<Element> ends) {
        // Match SysON REST. Library start/done are external references, resolved by the
        // reader from their typed library URIs, not project-local element IDs.
        return ends.stream().filter(end -> !ElementUtil.isStandardLibraryResource(end.eResource()))
                .map(StudioReadController::reference).toList();
    }

    /** Resolve derived ends with the SysML metamodel once per project, never from drawing order. */
    @GetMapping("/api/studio/{project}/behavior")
    public ResponseEntity<List<Map<String, Object>>> behavior(@PathVariable("project") String project) {
        var ctx = this.editing.findById(this.context(project)).orElseThrow(StudioReadController::unsupported);
        var rows = this.elements.getElements(ctx).stream()
                .filter(item -> item instanceof TransitionUsage || item instanceof Succession)
                .map(Element.class::cast)
                .map(element -> {
                    var row = new HashMap<String, Object>();
                    row.put("@id", element.getElementId());
                    row.put("@type", element.eClass().getName());
                    row.put("owner", reference(element.getOwner()));
                    if (element instanceof TransitionUsage transition) {
                        row.put("source", reference(transition.getSource()));
                        row.put("target", reference(transition.getTarget()));
                    } else if (element instanceof Succession succession) {
                        row.put("source", projectEnds(succession.getSource()));
                        row.put("target", projectEnds(succession.getTarget()));
                    }
                    return Map.copyOf(row);
                }).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rows);
    }
}
