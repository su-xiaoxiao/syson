// SPDX-License-Identifier: EPL-2.0
import {allowsPair,isPackage} from './semantics.js?v=6.10';
import {diagramInfo} from './session.js';

// Do not promote a semantic package member to a Sirius occurrence. Only the
// live diagram may authorize graphical tools, deletion and direct label edits.
export function linkTargets(view,info){
 const items=new Map(),native=new Set();
 function add(id){
   const m=info.get(id);
   if(m&&!m.unnamed)items.set(id,m);
 }
 for(const n of view?.ns||[]){
   if(n.external)continue;
   if(view.virtual)add(n.semantic);
   else if(!n.derived&&info.has(n.semantic)){
     native.add(n.semantic);items.set(n.semantic,info.get(n.semantic));
   }
 }
 for(const n of view?.packageView?.ns||view?.ns||[]){
   if(n.external)continue;
   if(n.packageOnly)add(n.semantic);
   for(const pack of n.packages||[])if(isPackage(pack.type))add(pack.id);
 }
 return {items,native};
}

// Resolve both presentation IDs from the same live representation. A model element
// can have several occurrences and the tools may differ between occurrences.
function occurrence(diagram,item,view){
 const matches=(diagram.occurrences||diagram.nodes).filter(n=>n.targetObjectId===item.id);
 const occurrences=new Set(view.ns.filter(n=>n.semantic===item.id).map(n=>n.id));
 const exact=matches.filter(n=>occurrences.has(n.id));
 if(exact.length===1)return exact[0].id;
 if(matches.length===1)return matches[0].id;
 throw Error('无法唯一定位「'+item.name+'」的图元，请选择原生视图中的端点。');
}

const toolFields='... on SingleClickOnTwoDiagramElementsTool{id label iconURL dialogDescriptionId}';
export async function connectorTools(api,view,diagram,source,target){
 const a=occurrence(diagram,source,view),b=occurrence(diagram,target,view);
 const query='connectorPalette(sourceDiagramElementId:'+JSON.stringify(a)+',targetDiagramElementId:'+JSON.stringify(b)+'){'+
   toolFields+' ... on Palette{quickAccessTools{'+toolFields+'} paletteEntries{'+toolFields+' ... on ToolSection{tools{'+toolFields+'}}}}}';
 const {connectorPalette:p}=await diagramInfo(api,view,query);
 const tools=p.id?[p]:[...p.quickAccessTools,...p.paletteEntries.flatMap(s=>s.tools||[s])];
 // Moving a target into a container is not a request to create a new link.
 const links=tools.filter(t=>{
   if(!t.id||t.iconURL.some(s=>s.endsWith('/Membership.svg')))return false;
   // Only direct relations with unambiguous native tool icons. Macro tools may
   // create intermediate ports or usages, so their native palette decides.
   const kind=t.iconURL[0]?.split('/').pop()?.replace(/\.svg$/,'');
   return !['Subsetting','Redefinition','ReferenceSubsetting','FeatureTyping','Subclassification','SuccessionAsUsage','TransitionUsage'].includes(kind)||allowsPair(kind,source,target);
 });
 return [...new Map(links.map(t=>[t.id,{...t,a,b}])).values()];
}

export async function invokeConnector(api,view,tool,id){
 if(!tool||tool.dialogDescriptionId)throw Error('该工具需要在原版 SysON 对话框中操作。');
 const result=await api.edit('invokeSingleClickOnTwoDiagramElementsTool',{
   id,representationId:view.id,toolId:tool.id,diagramSourceElementId:tool.a,diagramTargetElementId:tool.b,
   sourcePositionX:0,sourcePositionY:0,targetPositionX:0,targetPositionY:0,variables:[]
 },'... on InvokeSingleClickOnTwoDiagramElementsToolSuccessPayload{messages{level body} newSelection{entries{id}}}');
 if(result.messages.some(m=>m.level==='ERROR'))throw Error(result.messages.map(m=>m.body).join(' '));
 return result.newSelection?.entries[0]?.id;
}

// Studio projections have no Sirius representation. Keep this small textual
// subset separate from native palettes and always run server-side validation.
export function projectedTools(a,b){
 if(!a||!b||a.unnamed||b.unnamed||a.id===b.id)return [];
 const owner=a.parents.at(-1);
 const common=a.parents.findLast(m=>isPackage(m.type)&&b.parents.includes(m))||
   (isPackage(a.type)&&b.parents.includes(a)?a:isPackage(b.type)&&a.parents.includes(b)?b:null);
 if(!common||a.docId!==b.docId)return [];
 if([a,b].some(m=>m!==common&&m.parents.slice(m.parents.indexOf(common)+1).some(p=>p.unnamed)))return [];
 const tools=[];
 const add=(id,label,parent,join)=>{
   const kind={transition:'TransitionUsage',succession:'SuccessionAsUsage',dependency:'Dependency','ref allocation':'AllocationUsage'}[id];
   if(allowsPair(kind,a,b))tools.push({id,label,parent,join});
 };
 if(owner&&owner===b.parents.at(-1)){
   if(['StateUsage','ExhibitStateUsage','StateDefinition'].includes(owner.type)&&
      ['StateUsage','PerformActionUsage'].includes(a.type)&&b.type==='StateUsage'){
     add('transition','状态转移 (Transition)',owner,'first');
   }
   if(['ActionUsage','ActionDefinition'].includes(owner.type)&&
      [a,b].every(n=>['ActionUsage','PerformActionUsage','AcceptActionUsage','SendActionUsage'].includes(n.type))){
     add('succession','先后关系 (Succession)',owner,'first');
   }
 }
 add('dependency','依赖 (Dependency)',common,'from');
 if([a,b].every(n=>n.type.endsWith('Usage')&&!['TransitionUsage','ViewUsage'].includes(n.type))){
   add('ref allocation','分配 (Allocation)',common,'allocate');
 }
 return tools;
}
