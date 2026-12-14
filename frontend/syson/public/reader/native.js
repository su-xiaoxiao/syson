// SPDX-License-Identifier: EPL-2.0
// Display metadata only. Never infer a metaclass from a label, a color or the number of edges.
export const controls={DecisionNode:['决策','decision'],MergeNode:['合并','merge'],ForkNode:['分叉','fork'],JoinNode:['汇合','join']};
export const sequence=new Set(['Succession','SuccessionAsUsage','TransitionUsage']);
export const behavior=new Set(['ActionUsage','ActionDefinition','PerformActionUsage','StateUsage','StateDefinition','ExhibitStateUsage']);
const kind=x=>x?.eClass?.split(':').pop();
const rel=x=>x?.data?.ownedRelationship||[];
const children=r=>r?.data?.ownedRelatedElement||[];
const owned=x=>rel(x).flatMap(children);
export const isControl=k=>Object.hasOwn(controls,k);
export const isAction=k=>/Action(Usage|Definition)$/.test(k);
export function roleOf(k){
 if(isControl(k))return 'control';
 if(isAction(k))return 'action';
 if(k==='RequirementUsage'||k==='RequirementDefinition')return 'req';
 if(k==='PartUsage'||k==='PartDefinition')return 'part';
 if(k==='ItemUsage'||k==='ItemDefinition')return 'data';
 if(k==='VerificationCaseUsage'||k==='VerificationCaseDefinition')return 'test';
 if(['StateDefinition','StateUsage','ExhibitStateUsage'].includes(k))return 'state';
 return 'other';
}
export const typeLabel=k=>controls[k]?.[0]||({
  ActionUsage:'动作',ActionDefinition:'动作定义',PerformActionUsage:'执行动作',AcceptActionUsage:'接收动作',
  SendActionUsage:'发送动作',TerminateActionUsage:'终止动作',StateUsage:'状态',StateDefinition:'状态定义',
  ExhibitStateUsage:'展现状态',SuccessionAsUsage:'接续',Succession:'接续',TransitionUsage:'转移',
  FlowUsage:'流',PartUsage:'部件',PartDefinition:'部件定义',ItemUsage:'项',ItemDefinition:'项定义',
  VerificationCaseUsage:'验证用例',VerificationCaseDefinition:'验证用例定义',RequirementUsage:'需求',
  RequirementDefinition:'需求定义',SatisfyRequirementUsage:'满足需求',RequirementVerificationMembership:'验证成员',
  InterfaceUsage:'接口',AllocationUsage:'分配',Dependency:'依赖',PortUsage:'端口',Package:'包',LibraryPackage:'标准库包'
})[k]||k;

// RequirementVerificationMembership points from a verification objective to its actual requirement.
// Keep it separate from all Dependency links, including manually drawn trace lines.
export function verificationLinks(objects,info){
 const verification=[];
 for(const it of info.values()){
   if(it.type!=='VerificationCaseUsage'&&it.type!=='VerificationCaseDefinition')continue;
   for(const objective of rel(objects.get(it.id)).filter(r=>kind(r)==='ObjectiveMembership').flatMap(children)){
     for(const m of rel(objective).filter(r=>kind(r)==='RequirementVerificationMembership')){
       const req=children(m)[0];
       const target=rel(req).find(r=>kind(r)==='ReferenceSubsetting')?.data.referencedFeature||req?.id;
       if(info.has(target))verification.push({id:m.id,caseId:it.id,requirement:target});
     }
   }
 }
 return verification;
}

// Render a supported expression tree or a typed placeholder. Never substitute an edge name for a guard.
export function expression(x,info,depth=0){
 if(!x||depth>24)return '';
 const k=kind(x),d=x.data;
 if(k==='LiteralBoolean')return String(d.value??false);
 if(k==='LiteralInteger'||k==='LiteralRational')return String(d.value??0);
 if(k==='LiteralString')return JSON.stringify(d.value??'');
 const ref=rel(x).find(r=>kind(r)==='Membership')?.data.memberElement;
 const label=info.get(ref)?.name;
 if(k==='FeatureReferenceExpression'){
   if(label)return label;
   const nested=rel(x).filter(r=>kind(r)==='FeatureMembership').flatMap(children);
   if(!ref&&nested.length===1&&(kind(nested[0])?.endsWith('Expression')||kind(nested[0])?.startsWith('Literal')))
     return expression(nested[0],info,depth+1)||'〔引用未解析〕';
   return '〔引用未解析〕';
 }
 if(k==='ConstructorExpression'&&label&&!rel(x).some(r=>kind(r)==='ParameterMembership'))return label+'()';
 const args=rel(x).filter(r=>kind(r)==='ParameterMembership').flatMap(children)
    .flatMap(a=>rel(a).filter(r=>kind(r)==='FeatureValue').flatMap(children))
    .map(a=>expression(a,info,depth+1));
 if(k==='FeatureChainExpression'&&args.length===1&&label)return args[0]+'.'+label;
 if(k==='OperatorExpression'&&d.operator&&args.length&&args.length<=2){
   const text=args.length===1?d.operator+' '+args[0]:args.join(' '+d.operator+' ');
   return depth?'('+text+')':text;
 }
 return '〔'+(k||'表达式')+'〕';
}
export function transitionText(element,info){
 const features=rel(element).filter(r=>kind(r)==='TransitionFeatureMembership');
 const guard=children(features.find(r=>r.data.kind==='guard'))[0];
 const trigger=children(features.find(r=>r.data.kind==='trigger'))[0];
 const effect=children(features.find(r=>r.data.kind==='effect'||(!r.data.kind&&children(r).some(x=>isAction(kind(x))))))[0];
 const parameters=x=>rel(x).filter(r=>kind(r)==='ParameterMembership').flatMap(children);
 const value=x=>children(rel(x).find(r=>kind(r)==='FeatureValue'))[0];
 // SysML 2.0 Part 1 pp. 440–441. The second transition parameter takes its
 // effective name from the first parameter of the trigger's accept action.
 const payload=kind(trigger)==='AcceptActionUsage'?parameters(trigger)[0]:null;
 const alias=parameters(element)[1],name=info.get(payload?.id)?.name;
 const local=alias&&name?{get:id=>id===alias.id?{name}:info.get(id)}:info;
 function describe(x){
   if(!x)return '';
   const item=info.get(x.id);
   if(item&&!item.unnamed)return item.name;
   const [first]=parameters(x);
   if(kind(x)==='AcceptActionUsage'){
     const type=rel(first).find(r=>kind(r)==='FeatureTyping')?.data.type;
     const parameter=info.get(first?.id)?.name||info.get(type)?.name||expression(value(first),local);
     if(parameter)return '接收 '+parameter;
   }
   if(kind(x)==='SendActionUsage'){
     const msg=expression(value(first),local);
     if(msg)return '发送 '+msg;
   }
   return typeLabel(kind(x));
 }
 return {guard:expression(guard,local),trigger:describe(trigger),effect:describe(effect)};
}

// Stable element IDs from the bundled SysON standard-library resources Actions.json and UseCases.json.
// Match typed external references only. A project-local action called "done" is an ordinary action.
const boundaries=new Map([
 ['9a0d2905-0f9c-5bb4-af74-9780d6db1817',['ActionUsage','start']],
 ['0cdc3cd3-b06c-5c32-beda-0cf4ba164a64',['ActionUsage','done']],
 ['8507a333-e9b7-5591-9b15-57b03c67f53e',['UseCaseUsage','start']],
 ['e03c2665-c39d-526e-bee8-f6ba2de4f7aa',['UseCaseUsage','done']]
]);
function formal(ref){
 if(typeof ref!=='string'||!ref.includes('sysmllibrary:///'))return;
 const id=ref.split('#').at(-1),entry=boundaries.get(id);
 if(entry&&ref.startsWith('sysml:'+entry[0]+' '))return {id:'library-'+id,type:entry[0],name:entry[1],external:true};
}
const single=r=>Array.isArray(r)?(r.length===1?r[0]:null):r;
const endpoints=e=>rel(e).filter(r=>kind(r)==='EndFeatureMembership').map(r=>
 rel(children(r)[0]).find(a=>kind(a)==='ReferenceSubsetting')?.data.referencedFeature);

// Construct read-only projections of explicit behavior missing from saved diagrams.
// REST resolves SysON's implicit end features. Do not reconstruct a link from diagram coordinates.
export async function nativeBehaviors(views,objects,info,resolve){
 const bySemantic=new Map([...info.values()].map(m=>[m.elementId,m]));
 const displayed=new Set(views.flatMap(v=>v.representation.edges.map(e=>e.targetObjectId)));
 const pending=[];
 for(const owner of info.values()){
   if(!behavior.has(owner.type))continue;
   const object=objects.get(owner.id);
   const edges=owned(object).filter(a=>sequence.has(kind(a)));
   if(!edges.length||edges.every(e=>displayed.has(e.id)))continue;
   const nodes=[],links=[],index=new Map();
   const path=[...owner.parents.filter(m=>m.type!=='Package').map(m=>m.name),owner.name].join(' / ');
   const v={id:'behavior-'+owner.id,label:'行为 · '+path,targetObjectId:owner.id,virtual:true,behavior:true,
     unresolved:0,representation:{nodes,edges:links}};
   function node(m){
     if(index.has(m.id))return index.get(m.id);
     const n={id:'occ-'+m.id,targetObjectId:m.id,targetObjectLabel:m.name,targetObjectKind:m.type,derived:true,external:m.external};
     nodes.push(n);index.set(m.id,n);return n;
   }
   for(const child of owned(object)){
     if((isControl(kind(child))||isAction(kind(child))||kind(child)==='StateUsage')&&info.has(child.id))node(info.get(child.id));
   }
   const results=new Map();
   for(const e of edges)pending.push(async()=>{
     const row=resolve?await resolve(e.data.elementId).catch(()=>null):null;
     if(!row||row['@type']!==kind(e)||row['@id']!==e.data.elementId||single(row.owner)?.['@id']!==owner.elementId)return;
     const succession=kind(e)==='TransitionUsage'?owned(e).find(x=>kind(x)==='SuccessionAsUsage'):e;
     const ends=endpoints(succession);
     const resolveEnd=(raw,i)=>bySemantic.get(single(raw)?.['@id'])||(!single(raw)&&!raw?.length?formal(ends[i]):undefined);
     let a=resolveEnd(row.source,0),b=resolveEnd(row.target,1);
     if(!a&&!row.source?.length&&succession===e&&!ends[0]){
       // Explicit membership immediately preceding an implicit succession (first start; then ...).
       const members=rel(object),pos=members.findIndex(r=>children(r).includes(e)),prev=members[pos-1];
       if(kind(prev)==='Membership')a=formal(prev.data.memberElement);
     }
     if(!a||!b)return;
     results.set(e.id,{a,b});
   });
   v.finish=()=>{
     for(const e of edges){
       const pair=results.get(e.id);
       if(!pair){v.unresolved++;continue;}
       const {a,b}=pair;
       const label=nameOfEdge(e,a,b);
       const meta=info.get(e.id);
       if(meta?.unnamed)meta.name=label;
       links.push({id:'rel-'+e.id,targetObjectId:e.id,targetObjectKind:kind(e),targetObjectLabel:label,
         sourceId:node(a).id,targetId:node(b).id,derived:true});
     }
   };
   views.push(v);
 }
 let i=0;
 await Promise.all(Array.from({length:Math.min(4,pending.length)},async()=>{while(i<pending.length)await pending[i++]();}));
 for(const v of views)if(v.finish){v.finish();delete v.finish;}
}
function nameOfEdge(e,a,b){
 return e.data.declaredName||e.data.declaredShortName||typeLabel(kind(e))+' · '+a.name+' → '+b.name;
}
