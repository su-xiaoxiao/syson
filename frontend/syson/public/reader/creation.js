// SPDX-License-Identifier: EPL-2.0
import {diagramInfo} from './session.js';

import {allowsOwner} from './semantics.js?v=6.10';
export {allowsOwner};

// These are display groups, never a whitelist of allowed children.
const groups=[
 ['结构',/Package|Part|Item|Port|Interface|Attribute|Enumeration|ReferenceUsage|Occurrence/],
 ['行为',/Action|State|Transition|Node|Succession/],
 ['需求与用例',/Requirement|Concern|UseCase|Subject|Stakeholder|Actor/],
 ['分析与验证',/Case|Calculation|Constraint|Objective|Verification/],
 ['关系',/Connection|Connector|Flow|Allocation|Dependency|Membership|Typing|Subsetting|Redefinition|Specialization/],
 ['视图与扩展',/View|Rendering|Metadata|Annotation/],
 ['其他',/.*/]
];
// Only templates with a simple named declaration use the textual editor.
// Everything else goes through SysON's own initializer.
const syntax={
 PartUsage:'part',
 RequirementUsage:'requirement',
 ActionUsage:'action',
 ItemDefinition:'item def',
 PortUsage:'port',
 UseCaseUsage:'use case',
 VerificationCaseUsage:'verification',
 AttributeUsage:'attribute',
 PartDefinition:'part def',
 Package:'package',
 ActionDefinition:'action def',
 StateDefinition:'state def',
 StateUsage:'state',
 ItemUsage:'item',
 PortDefinition:'port def',
 InterfaceDefinition:'interface def',
 ConstraintDefinition:'constraint def',
 RequirementDefinition:'requirement def',
 UseCaseDefinition:'use case def',
 AttributeDefinition:'attribute def',
 VerificationCaseDefinition:'verification def',
 AnalysisCaseDefinition:'analysis def',
 AnalysisCaseUsage:'analysis',
 EnumerationDefinition:'enum def',
 CalculationDefinition:'calc def',
 ConcernDefinition:'concern def',
 ConnectionDefinition:'connection def',
 OccurrenceDefinition:'occurrence def',
 AllocationDefinition:'allocation def',
 ViewDefinition:'view def',
 ViewUsage:'view',
 CaseDefinition:'case def',
 CaseUsage:'case',
 MetadataDefinition:'metadata def',
};
export function declaration(parent,choice){
 if(!choice?.child||parent.unnamed)return;
 if(parent.type==='Package'||/^(Part|Requirement|Action)(Definition|Usage)$/.test(parent.type))return syntax[choice.type];
}
export async function childDescriptions(api,id){
 return (await api.query('childCreationDescriptions(containerId:'+JSON.stringify(id)+'){id label iconURL}')).childCreationDescriptions;
}

export async function diagramCreations(api,view,live,node){
 const target=node||live.id;
 if(node&&!live.occurrences.some(n=>n.id===node))throw Error('图元已变化，请刷新视图');
 const fields='... on SingleClickOnDiagramElementTool{id label iconURL dialogDescriptionId}';
 const {palette:p}=await diagramInfo(api,view,'palette(diagramElementIds:'+JSON.stringify([target])+'){quickAccessTools{'+fields+'} paletteEntries{'+fields+' ... on ToolSection{label tools{'+fields+'}}}}');
 const entries=p.paletteEntries.flatMap(s=>s.tools?.map(t=>({...t,section:s.label}))||[s]);
 const tools=new Map();
 for(const t of [...entries,...p.quickAccessTools]){
   // Exclude palette actions such as editing, deletion, view changes and visibility.
   if(!t.id||!t.iconURL?.length||!/^((新建|创建)\s*|New\s+)/i.test(t.label)||tools.has(t.id))continue;
   tools.set(t.id,{...t,target,label:t.label.replace(/^((新建|创建)\s*|New\s+)/i,'')});
 }
 return [...tools.values()];
}

function iconType(x){
 return x.iconURL?.[0]?.split('/').pop()?.replace(/\.svg$/i,'');
}
export function groupChoices(owner,children,tools=[]){
 const items=children.map(child=>({key:'child:'+child.id,type:child.id.replace(/^SysMLv2EditService-/,''),label:child.label,child}));
 for(const tool of tools){
   const type=iconType(tool)||tool.label;
   // Preserve distinct operations with the same icon (e.g. state vs parallel state).
   const item=items.find(x=>x.child&&!x.tool&&x.type===type&&(x.label===tool.label||(!tool.dialogDescriptionId&&tools.filter(t=>iconType(t)===type).length===1)));
   if(item)item.tool=tool;
   else items.push({key:'tool:'+tool.id,type,label:tool.label,tool});
 }
 const buckets=new Map(groups.map(([key])=>[key,[]]));
 for(const item of items){
   if(!allowsOwner(owner,item.type))continue;
   if(item.label==='Parallel State')item.label='并行状态 (Parallel State)';
   if(item.label==='State')item.label='状态 (State)';
   if(item.tool?.section&&tools.some(t=>t.id!==item.tool.id&&t.label===item.tool.label))item.label+=' · '+item.tool.section;
   const group=groups.find(([,pattern])=>pattern.test(item.type))[0];
   const {child,tool}=item;
   item.icon=(child||tool).iconURL?.find(s=>/^\/api\/images\/[\w/.-]+\.svg$/i.test(s));
   item.external=!child&&!!tool.dialogDescriptionId;
   const direction={In:'输入',Out:'输出',Inout:'输入 输出 双向'}[item.label.split(' ').at(-1)];
   item.search=[group,item.label,tool?.label,item.type,syntax[item.type],tool?.section,direction].join(' ').toLowerCase();
   buckets.get(group).push(item);
 }
 const order=new Intl.Collator('zh-CN',{numeric:true});
 return [...buckets].filter(([,list])=>list.length).map(([label,list])=>({
   label,list:list.sort((a,b)=>order.compare(a.label,b.label))
 }));
}
export function filterChoices(groups,query){
 const terms=query.toLowerCase().trim().split(/\s+/);
 return groups.map(({label,list})=>({label,list:list.filter(x=>terms.every(s=>x.search.includes(s)))})).filter(g=>g.list.length);
}

export async function createChild(api,parent,choice,id){
 const result=await api.edit('createChild',{id,objectId:parent.id,childCreationDescriptionId:choice.child.id},
   '... on CreateChildSuccessPayload{object{id label} messages{level body}}');
 return result.object?.id;
}
export async function createOnDiagram(api,view,tool,id){
 if(tool.dialogDescriptionId)throw Error('此工具需要使用原版 SysON 对话框');
 const result=await api.edit('invokeSingleClickOnDiagramElementTool',{
   id,representationId:view.id,toolId:tool.id,diagramElementIds:[tool.target],startingPositionX:0,startingPositionY:0,variables:[]
 },'... on InvokeSingleClickOnDiagramElementToolSuccessPayload{messages{level body} newSelection{entries{id}}}');
 return result.newSelection?.entries[0]?.id;
}
