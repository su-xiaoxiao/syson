/*******************************************************************************
 * Copyright (c) 2024, 2026 Obeo.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Obeo - initial API and implementation
 *******************************************************************************/
package org.eclipse.syson.util;

import java.text.MessageFormat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.eclipse.emf.ecore.EClass;
import org.eclipse.emf.ecore.EClassifier;
import org.eclipse.emf.ecore.EReference;
import org.eclipse.sirius.components.diagrams.description.NodeDescription;
import org.eclipse.syson.sysml.SysmlPackage;

/**
 * Name generator for all SysON description providers.
 *
 * @author arichard
 */
public class DescriptionNameGenerator implements IDescriptionNameGenerator {

    protected static final String SPACE = " ";

    private static final Pattern WORD_FINDER = Pattern.compile("(([A-Z]?[a-z]+)|([A-Z]))");

    private static final Map<String, String> ZH_TERMS = createZhTerms();

    private static Map<String, String> createZhTerms() {
        Map<String, String> m = new HashMap<>();
        m.put("Accept Action", "接收动作");
        m.put("Action Definition", "动作定义");
        m.put("Action", "动作");
        m.put("Allocation Definition", "分配定义");
        m.put("Allocation", "分配");
        m.put("Analysis Case Definition", "分析用例定义");
        m.put("Analysis Case", "分析用例");
        m.put("Assert Constraint", "断言约束");
        m.put("Assignment Action", "赋值动作");
        m.put("Attribute Definition", "属性定义");
        m.put("Attribute", "属性");
        m.put("Binding Connector As Usage", "绑定连接器");
        m.put("Calculation Definition", "计算定义");
        m.put("Calculation", "计算");
        m.put("Case Definition", "用例定义");
        m.put("Case", "用例");
        m.put("Comment", "评论/注解");
        m.put("Concern Definition", "关注点定义");
        m.put("Concern", "关注点");
        m.put("Connection Definition", "连接定义");
        m.put("Connection", "连接");
        m.put("Connector As Usage", "连接器");
        m.put("Constraint Definition", "约束定义");
        m.put("Constraint", "约束");
        m.put("Decision Node", "决策节点");
        m.put("Dependency", "依赖");
        m.put("Documentation", "文档说明");
        m.put("Enumeration Definition", "枚举定义");
        m.put("Enumeration", "枚举");
        m.put("Event Occurrence", "事件发生");
        m.put("Exhibit State", "展示状态");
        m.put("Flow Definition", "流定义");
        m.put("Flow", "流");
        m.put("For Loop Action", "For循环动作");
        m.put("Fork Node", "分叉节点");
        m.put("If Action", "条件动作");
        m.put("Include Use Case", "包含用例");
        m.put("Interface Definition", "接口定义");
        m.put("Interface", "接口");
        m.put("Item Definition", "项/物料定义");
        m.put("Item", "项/物料");
        m.put("Join Node", "汇合节点");
        m.put("Library Package", "标准库包");
        m.put("Merge Node", "合并节点");
        m.put("Metadata Definition", "元数据定义");
        m.put("Metadata", "元数据");
        m.put("Namespace Import", "命名空间导入");
        m.put("Occurrence Definition", "发生体定义");
        m.put("Occurrence", "发生体");
        m.put("Package", "包");
        m.put("Part Definition", "部件定义");
        m.put("Part", "部件");
        m.put("Perform Action", "执行动作");
        m.put("Port Definition", "端口定义");
        m.put("Port", "端口");
        m.put("Reference", "引用");
        m.put("Rendering Definition", "渲染定义");
        m.put("Rendering", "渲染");
        m.put("Requirement Definition", "需求定义");
        m.put("Requirement", "需求");
        m.put("Satisfy Requirement", "满足需求");
        m.put("Send Action", "发送动作");
        m.put("Specialization", "特化/继承");
        m.put("State Definition", "状态定义");
        m.put("State", "状态");
        m.put("Subclassification", "子分类");
        m.put("Subsetting", "子集化");
        m.put("Succession As Usage", "顺序流");
        m.put("Succession Flow", "顺序数据流");
        m.put("Terminate Action", "终止动作");
        m.put("Transition", "状态转换");
        m.put("Use Case Definition", "用例定义");
        m.put("Use Case", "用例");
        m.put("Verification Case Definition", "验证用例定义");
        m.put("Verification Case", "验证用例");
        m.put("View Definition", "视图定义");
        m.put("View", "视图");
        m.put("Viewpoint Definition", "视点定义");
        m.put("Viewpoint", "视点");
        m.put("While Loop Action", "While循环动作");
        return m;
    }

    private static String toBilingual(String englishName) {
        String zh = ZH_TERMS.get(englishName);
        if (zh != null) {
            return zh + " (" + englishName + ")";
        }
        return englishName;
    }

    private static String localizePattern(String pattern) {
        if (pattern == null) {
            return "";
        }
        if (pattern.equals("New ")) {
            return "新建 ";
        }
        if (pattern.equals("New Derived ")) {
            return "新建 派生";
        }
        if (pattern.equals("New Framed ")) {
            return "新建 关联";
        }
        if (pattern.equals("New Assume ")) {
            return "新建 假设";
        }
        if (pattern.equals("New Require ")) {
            return "新建 必需";
        }
        if (pattern.startsWith("New ")) {
            return "新建 " + pattern.substring(4);
        }
        return pattern;
    }

    private final String diagramPrefix;

    public DescriptionNameGenerator(String diagramPrefix) {
        this.diagramPrefix = diagramPrefix;
    }

    /**
     * Returns the name of the creation tool of the given {@link EClassifier} with a specified prefix.
     *
     * @param pattern
     *            the pattern string use to form the name of the tool, see {@link MessageFormat}.<br>
     *            If the pattern does not contain {0}, it is just prepend to the name of the given {@link EClassifier}.
     * @param eClassifier
     *            the {@link EClassifier} the creation tool is in charge of.
     * @return a string starting with the given prefix and followed by the name of the given {@link EClassifier}.<br>
     *         If the given classifier is a usage, the word "Usage" is removed from the name of the classifier.
     */
    @Override
    public String getCreationToolName(String pattern, EClassifier eClassifier) {
        String nameToParse = eClassifier.getName();
        if (eClassifier instanceof EClass eClass) {
            if (SysmlPackage.eINSTANCE.getUsage().isSuperTypeOf(eClass)
                    && !SysmlPackage.eINSTANCE.getConnectorAsUsage().equals(eClass)
                    && !SysmlPackage.eINSTANCE.getBindingConnectorAsUsage().equals(eClass)
                    && !SysmlPackage.eINSTANCE.getSuccessionAsUsage().equals(eClass)) {
                if (eClass.getName().endsWith("Usage")) {
                    nameToParse = eClass.getName().substring(0, eClass.getName().length() - 5);
                }
            }
        }
        String englishTerm = this.findWordsInMixedCase(nameToParse).stream().collect(Collectors.joining(SPACE));
        String bilingualTerm = toBilingual(englishTerm);
        String localizedPattern = localizePattern(pattern);
        if (!localizedPattern.contains("{0}")) {
            return localizedPattern + bilingualTerm;
        } else {
            return MessageFormat.format(localizedPattern, bilingualTerm);
        }
    }

    private List<String> findWordsInMixedCase(String text) {
        Matcher matcher = WORD_FINDER.matcher(text);
        List<String> words = new ArrayList<>();
        while (matcher.find()) {
            words.add(matcher.group(0));
        }
        return words;
    }

    /**
     * Returns the name of a creation tool of the given {@link EClassifier}.
     *
     * @param eClassifier
     *            the {@link EClassifier} the creation tool is in charge of.
     * @return a string starting with the word {@code NEW} and followed by the name of the given {@link EClassifier}.
     */
    @Override
    public String getCreationToolName(EClassifier eClassifier) {
        return this.getCreationToolName("New ", eClassifier);
    }

    /**
     * Returns the name of a {@link NodeDescription} starting with the diagram prefix and followed by the given string.
     *
     * @param type
     *            a string to form the name of the node description.
     * @return a string starting with the diagram prefix and followed by the given string.
     */
    @Override
    public String getNodeName(String type) {
        return this.getNodeName(this.getDiagramPrefix(), type);
    }

    /**
     * Returns the name of a {@link NodeDescription} starting with the diagram prefix and followed by the name of the
     * given {@link EClass}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the {@link NodeDescription}.
     * @return a string starting with the diagram prefix and followed by the name of the given {@link EClass}
     */
    @Override
    public String getNodeName(EClass eClass) {
        return this.getNodeName(this.getDiagramPrefix(), eClass.getName());
    }

    /**
     * Returns the name of a border {@link NodeDescription} starting with the diagram prefix and followed by the given
     * string.
     *
     * @param type
     *            a string to form the name of the border node description.
     * @return a string starting with the diagram prefix and followed by the given string.
     */
    @Override
    public String getBorderNodeName(String type) {
        return this.getBorderNodeName(this.getDiagramPrefix(), type);
    }

    /**
     * Returns the name of a border {@link NodeDescription} starting with the diagram prefix and followed by the name of
     * the given {@link EClass}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the border {@link NodeDescription}.
     * @return a string starting with the diagram prefix and followed by the name of the given {@link EClass}
     */
    @Override
    public String getBorderNodeName(EClass eClass) {
        return this.getBorderNodeName(this.getDiagramPrefix(), eClass.getName());
    }

    /**
     * Returns the name of a border {@link NodeDescription} starting with the diagram prefix and followed by the name of
     * the given {@link EClass}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the border {@link NodeDescription}.
     * @param eReference
     *            the {@link EReference} that the border node is containing.
     * @return a string starting with the diagram prefix and followed by the name of the given {@link EClass}
     */
    @Override
    public String getBorderNodeName(EClass eClass, EReference eReference) {
        return this.getBorderNodeName(this.getDiagramPrefix(), eClass.getName() + SPACE + eReference.getName());
    }

    /**
     * Returns the name of an inherited border {@link NodeDescription} starting with the diagram prefix and followed by
     * the name of the given {@link EClass}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the border {@link NodeDescription}.
     * @return a string starting with the diagram prefix and followed by the name of the given {@link EClass}
     */
    @Override
    public String getInheritedBorderNodeName(EClass eClass) {
        return this.getInheritedBorderNodeName(this.getDiagramPrefix(), eClass.getName());
    }

    /**
     * Returns the name of an inherited border {@link NodeDescription} starting with the diagram prefix and followed by
     * the name of the given {@link EClass}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the border {@link NodeDescription}.
     * @param eReference
     *            the {@link EReference} that the border node is containing.
     * @return a string starting with the diagram prefix and followed by the name of the given {@link EClass}
     */
    @Override
    public String getInheritedBorderNodeName(EClass eClass, EReference eReference) {
        return this.getInheritedBorderNodeName(this.getDiagramPrefix(), eClass.getName() + SPACE + eReference.getName());
    }

    /**
     * Returns the name of a compartment {@link NodeDescription} starting with the diagram prefix, followed by the name
     * of the given {@link EClass} and the name of the given {@link EReference}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the {@link NodeDescription}.
     * @param eReference
     *            the {@link EReference} that the compartment is containing.
     * @return a string starting with the diagram prefix, followed by the name of the given {@link EClass} and the name
     *         of the given {@link EReference}
     */
    @Override
    public String getCompartmentName(EClass eClass, EReference eReference) {
        return this.getCompartmentName(this.getDiagramPrefix(), eClass.getName() + SPACE + eReference.getName());
    }

    /**
     * Returns the name of a free form compartment {@link NodeDescription} using the given {@link EClass} and
     * {@link EReference}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the {@link NodeDescription}.
     * @param eReference
     *            the {@link EReference} that the compartment is containing.
     *
     * @return a string used to name a compartment {@link NodeDescription}.
     */
    @Override
    public String getFreeFormCompartmentName(EClass eClass, EReference eReference) {
        return this.getCompartmentName(this.getDiagramPrefix(), eClass.getName() + SPACE + eReference.getName() + " FreeForm");
    }

    /**
     * Returns the name of a free form compartment {@link NodeDescription} based on the given name.
     *
     * @param name
     *            the name used to compute the name of the {@link NodeDescription}.
     *
     * @return a string used to name a compartment {@link NodeDescription}.
     */
    @Override
    public String getFreeFormCompartmentName(String name) {
        return this.getCompartmentName(this.getDiagramPrefix(), name + " FreeForm");
    }

    /**
     * Returns the name of a compartment items {@link NodeDescription} starting with the diagram prefix, followed by the
     * name of the given {@link EClass} and the name of the given {@link EReference}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the {@link NodeDescription}.
     * @param eReference
     *            the {@link EReference} that the compartment is containing.
     * @return a string starting with the diagram prefix, followed by the name of the given {@link EClass} and the name
     *         of the given {@link EReference}
     */
    @Override
    public String getCompartmentItemName(EClass eClass, EReference eReference) {
        return this.getCompartmentItemName(this.getDiagramPrefix(), eClass.getName() + SPACE + eReference.getName());
    }

    /**
     * Returns the name of the inherited compartment item {@link NodeDescription} starting with the diagram prefix,
     * followed by the name of the given {@link EClass} and the name of the given {@link EReference}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the {@link NodeDescription}.
     * @param eReference
     *            the {@link EReference} that the compartment is containing.
     * @return a string starting with the diagram prefix, followed by the name of the given {@link EClass} and the name
     *         of the given {@link EReference}
     */
    @Override
    public String getInheritedCompartmentItemName(EClass eClass, EReference eReference) {
        return this.getInheritedCompartmentItemName(this.getDiagramPrefix(), eClass.getName() + SPACE + eReference.getName());
    }

    /**
     * Returns the name of a domain based {@link EdgeDescription} starting with the diagram prefix and followed by the
     * given the given {@link EClass}.
     *
     * @param eClass
     *            the {@link EClass} used to compute the name of the domain based {@link NodeDescription}.
     * @return a string starting with the diagram prefix and followed by the name of the given {@link EClass}.
     */
    @Override
    public String getEdgeName(EClass eClass) {
        return this.getEdgeName(this.getDiagramPrefix(), eClass.getName());
    }

    /**
     * Returns the name of an {@link EdgeDescription} starting with the diagram prefix and followed by the given edge
     * type.
     *
     * @param type
     *            a string representing the name of the edge.
     * @return a string starting with the diagram prefix and followed by the given edge type.
     */
    @Override
    public String getEdgeName(String type) {
        return this.getEdgeName(this.getDiagramPrefix(), type);
    }

    @Override
    public String getDiagramPrefix() {
        return this.diagramPrefix;
    }

    @Override
    public boolean isCompartmentNodeDescriptionName(String name) {
        if (name != null) {
            return Pattern.compile(".+Compartment(?!Item).*").matcher(name).matches();
        }
        return false;
    }

    @Override
    public boolean isCompartmentItemNodeDescriptionName(String name) {
        if (name != null) {
            return Pattern.compile(".+CompartmentItem.*").matcher(name).matches();
        }
        return false;
    }
}
