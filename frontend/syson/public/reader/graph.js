// SPDX-License-Identifier: EPL-2.0
import {isPackage,isKind,memberCounts} from './semantics.js?v=6.10';
import {fieldSource} from './fields.js';
import {typeLabel,roleOf,sequence,isControl,isAction,nativeBehaviors,transitionText,verificationLinks} from './native.js?v=6.10';
// Read only diagram and document entries from SysON's same-origin project export.
// Remove the presentation brackets as a pair. Keep quoted names in expressions.
export function guardText(text='') {
  const value=(text || '').trim();
  if (!value.startsWith('[') || !value.endsWith(']')) return value;
  return value.slice(1,-1).trim().replace(/^'([^'\\]+)'$/u,'$1');
}

async function entries(buffer) {
  const b = new DataView(buffer), u16 = i => b.getUint16(i,true), u32 = i => b.getUint32(i,true);
  let tail = b.byteLength - 22;
  while (tail >= Math.max(0,b.byteLength-65557) && u32(tail)!==0x06054b50) tail--;
  if (tail<0 || u32(tail)!==0x06054b50) throw Error('未收到有效的 SysON 项目包');
  const decode = a=>new TextDecoder('utf-8',{fatal:true}).decode(a);
  let pos=u32(tail+16), total=0;
  const docs=[], views=[],names=new Map();
  for (let i=0;i<u16(tail+10);i++) {
    if (u32(pos)!==0x02014b50) throw Error('项目包目录异常');
    const len=u16(pos+28), path=decode(buffer.slice(pos+46,pos+46+len));
    const mode=u16(pos+10), off=u32(pos+42), size=u32(pos+24), compressed=u32(pos+20);
    pos+=46+len+u16(pos+30)+u16(pos+32);
    if (!/\/(documents|representations)\/[^/]+\.json$/.test(path)&&!path.endsWith('/manifest.json')) continue;
    if ((total+=size)>192*1024*1024 || ![0,8].includes(mode)) throw Error('项目过大或压缩格式不支持，请使用原生编辑器');
    const start=off+30+u16(off+26)+u16(off+28);
    const data=buffer.slice(start,start+compressed);
    const raw=mode===0 ? data : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    if(raw.byteLength!==size) throw Error('项目数据不完整');
    const obj=JSON.parse(decode(raw));
    if(path.endsWith('/manifest.json')) Object.entries(obj.documentIdsToName||{}).forEach(([id,name])=>names.set(id,name));
    else if (path.includes('/documents/')) docs.push({id:path.split('/').pop().slice(0,-5),content:obj.content});
    else if(Array.isArray(obj.representation?.nodes) && Array.isArray(obj.representation.edges)) views.push(obj);
  }
  return {docs,views,names};
}

// Keep derived endpoint IDs only as long as their source model is in use.
// Reuse requires an explicit previous snapshot and identical structure across ALL
// documents. Labels and paths are always rebuilt from the new server response.
const endpointsByModel=new WeakMap();
export async function structureKey(docs){
  if(!globalThis.crypto?.subtle)return null;
  const serialized=JSON.stringify(docs,(k,v)=>k==='declaredName'||k==='declaredShortName'?undefined:v);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
  return new Uint8Array(hash).join('.');
}
export async function loadProject(id,signal,studio=false,progress=()=>{},created,previous){
  const key=encodeURIComponent(id), options={cache:'no-store',signal};
  const endpoint='/api/studio/'+key;
  let response=await fetch(endpoint+'/snapshot',options);
  const available=response.ok&&response.headers.get('content-type')?.includes('application/zip');
  if(!available && ![401,403].includes(response.status)){
    progress('正在通过原生导出读取项目…');
    response=await fetch('/api/projects/'+key,options);
  }
  if(!response.ok) throw Error('无法读取项目 · HTTP '+response.status);
  const one=fieldSource(id);
  let batch,cache;
  async function behavior(docs){
    const old=endpointsByModel.get(previous);
    const fingerprint=await structureKey(docs).catch(()=>null);
    if(fingerprint&&old?.id===id&&old.fingerprint===fingerprint){
      cache=old;
      return old.endpoints;
    }
    progress('正在解析行为关系…');
    const res=await fetch(endpoint+'/behavior',options);
    if(!res.ok)return null;
    const rows=await res.json();
    const endpoints=new Map(rows.map(row=>[row['@id'],row]));
    if(fingerprint)cache={id,fingerprint,endpoints};
    return endpoints;
  }
  async function resolve(elementId,docs){
    if(available){
      batch??=behavior(docs).catch(()=>null);
      const rows=await batch;
      if(rows?.has(elementId))return rows.get(elementId);
    }
    signal?.throwIfAborted();
    return one(elementId);
  }
  const bytes=await response.arrayBuffer();
  progress('正在构建模型树…');
  const parsed=await parseProject(bytes,studio,studio?resolve:undefined,created);
  if(cache)endpointsByModel.set(parsed,cache);
  return parsed;
}

export async function parseProject(buffer,studio=false,resolve,created){
  const {views,docs,names}=await entries(buffer);
  let docId;
  const represented=new Set(views.flatMap(v=>[...v.representation.nodes,...v.representation.edges].map(x=>x.targetObjectId)));
  const info=new Map(), objects=new Map();
  function walk(obj,parents=[]){
    if(!obj || typeof obj!=='object') return;
    if(Array.isArray(obj)){for(const v of obj) walk(v,parents);return;}
    let next=parents;
    if(obj.id && obj.data && obj.eClass){
      const d=obj.data, type=obj.eClass.split(':').pop();objects.set(obj.id,obj);
      if(type==='Documentation' && parents.length) parents.at(-1).doc.push(d.body||'');
      const label=d.declaredName||d.declaredShortName;
      const include=studio&&(created?.has(obj.id)||represented.has(obj.id)||isControl(type)||isAction(type)||type==='StateUsage'||
        (sequence.has(type)&&parents.at(-1)?.type!=='TransitionUsage'));
      if(label||include&&d.elementId){
        const item={id:obj.id,order:info.size,elementId:d.elementId,docId,name:label||typeLabel(type)+' · 未命名 '+obj.id.slice(0,6),unnamed:!label,type,doc:[],parents};
        if(studio&&d.ownedRelationship){
          // Membership objects may be unnamed and absent from the visible tree.
          item.counts=memberCounts(d.ownedRelationship);
        }
        info.set(obj.id,item);
        next=[...parents,item];
      }
    }
    for(const v of Object.values(obj))walk(v,next);
  }
  docs.forEach(d=>{docId=d.id;walk(d.content);});
  let relations=[];
  if(studio){
    relations=extendViews(views,objects,info,docs);
    await nativeBehaviors(views,objects,info,resolve?id=>resolve(id,docs):undefined);
  }
  const collator=new Intl.Collator('zh-CN',{numeric:true});
  const order=(a,b)=>collator.compare(a.label,b.label);
  const parsed=views.sort(order).map(view=>{
    const ns=[], es=[], ends=new Map();
    for(const n of view.representation.nodes){
      const meta=info.get(n.targetObjectId), parents=meta?.parents||[];
      const kind=meta?.type||n.targetObjectKind?.split('=').pop()||'Element';
      const role=roleOf(kind);
      const node={id:n.id,external:!!n.external,derived:!!n.derived,semantic:n.targetObjectId,label:meta?.name||n.targetObjectLabel||kind,kind,role,
        packages:parents.filter(p=>isPackage(p.type)),path:parents.map(p=>p.name),doc:meta?.doc.join('\n')||'',ports:[],portIds:[]};
      ns.push(node);
      function index(v){
        ends.set(v.id,{node,portId:v.targetObjectId,port:v.borderNode?v.targetObjectLabel:''});
        if(v.borderNode){node.ports.push(v.targetObjectLabel);node.portIds.push(v.targetObjectId);}
        for(const child of [...v.borderNodes||[],...v.childNodes||[]]) index(child);
      }
      index(n);
    }
    let unresolved=view.unresolved||0;
    for(const e of view.representation.edges){
      const a=ends.get(e.sourceId), b=ends.get(e.targetId);
      if(!a||!b){unresolved++; continue;}
      const meta=info.get(e.targetObjectId);
      const kind=meta?.type||e.targetObjectKind?.split('=').pop()||'Relationship';
      const visual=['part','req','action','state','test','data','control'].includes(roleOf(kind))||['PortDefinition','UseCaseDefinition','Package'].includes(kind);
      const details=kind==='TransitionUsage'?transitionText(objects.get(e.targetObjectId),info):{};
      const guard=details.guard||'';
      const projected=visual||(!e.derived&&[e.sourceId,e.targetId].some(id=>!ns.some(n=>n.id===id)&&!ends.get(id)?.port));
      es.push({id:e.id,visual,projected,trigger:details.trigger,effect:details.effect,derived:!!e.derived,semantic:e.targetObjectId,kind,a:a.node.id,b:b.node.id,
        pa:a.port,pb:b.port,sourcePort:a.port?a.portId:null,targetPort:b.port?b.portId:null,label:visual?'图形连线 · '+typeLabel(kind):meta?.name||e.targetObjectLabel||kind,guard,doc:info.get(e.targetObjectId)?.doc.join('\n')||''});
    }
    ns.sort(order);
    const byId=new Map(ns.map(n=>[n.id,n]));
    const groups=new Map();
    for(const n of ns){
      if(!groups.has(n.role))groups.set(n.role,[]);
      groups.get(n.role).push(n);
    }
    return {id:view.id,behavior:!!view.behavior,virtual:!!view.virtual,target:view.targetObjectId,label:view.label,ns,es,groups,byId,unresolved};
  });
  if(studio){
    const children=new Map(),seen=new Set();
    for(const m of info.values()){
      const parent=m.parents.at(-1);
      if(!parent||!isPackage(parent.type))continue;
      if(!children.has(parent.id))children.set(parent.id,[]);
      children.get(parent.id).push(m);
    }
    const relatedPackages=new Set(relations.flatMap(([,a,b])=>[a,b]).filter(id=>isPackage(info.get(id)?.type)));
    for(const v of parsed){
      for(const e of v.es){
        if(!sequence.has(e.kind)||e.visual||seen.has(e.semantic))continue;
        const a=info.get(v.byId.get(e.a)?.semantic),b=info.get(v.byId.get(e.b)?.semantic);
        if(!a||!b)continue;
        seen.add(e.semantic);a.outgoing=(a.outgoing||0)+1;b.incoming=(b.incoming||0)+1;
      }
      if(v.ns.some(n=>isPackage(n.kind)&&children.has(n.semantic)||n.packages.some(p=>relatedPackages.has(p.id))))
        v.packageView=packageProjection(v,children,relations);
    }
  }
  parsed.info=info;
  parsed.verification=verificationLinks(objects,info);
  if(studio){
    parsed.references=new Map();
    for(const {id,eClass,data} of objects.values()){
      if(data.elementId)parsed.references.set(data.elementId,info.get(id)||{type:eClass.split(':').pop(),name:data.body||data.value});
    }
  }
  parsed.documents=docs.map(d=>({id:d.id,name:names.get(d.id)||d.id}));
  return parsed;
}

// The saved Sirius representation can lag the semantic model. Resolve explicit
// membership exposures and binary relationships directly from their native IDs.
function extendViews(views,objects,info,docs){
 const connectors=new Set([...sequence,'Dependency','AllocationUsage','InterfaceUsage','FlowUsage','ReferenceSubsetting','FeatureTyping','Redefinition','Subsetting','Subclassification']);
 const primary=m=>m&&!connectors.has(m.type)&&!['ViewUsage','ViewDefinition','Package','PortUsage'].includes(m.type);
 const edges=[];
 for(const item of info.values()){
   const d=objects.get(item.id).data;
   if(item.type==='Dependency'&&d.client?.length===1&&d.supplier?.length===1)edges.push([item,d.client[0],d.supplier[0]]);
   if(item.type==='AllocationUsage'){
     const ends=(d.ownedRelationship||[]).filter(i=>i.eClass==='sysml:EndFeatureMembership')
       .map(i=>i.data.ownedRelatedElement?.[0]?.data.ownedRelationship?.find(r=>r.eClass==='sysml:ReferenceSubsetting')?.data.referencedFeature);
     if(ends.length===2&&ends.every(Boolean))edges.push([item,...ends]);
   }
 }
 for(const doc of docs){
   const roots=[...info.values()].filter(i=>i.docId===doc.id&&i.type==='Package'&&!i.parents.length);
   for(const pkg of roots){
     const owned=[...info.values()].filter(i=>i.parents.includes(pkg));
     if(owned.some(i=>i.type==='ViewUsage'&&views.some(v=>v.targetObjectId===i.id)))continue;
     if(views.some(v=>v.targetObjectId===pkg.id))continue;
     if(!owned.some(i=>primary(i)&&i.parents.at(-1)?.id===pkg.id)){
       for(const sub of owned.filter(i=>i.type==='Package')){
         if(owned.some(i=>primary(i)&&i.parents.at(-1)===sub)&&!views.some(v=>v.targetObjectId===sub.id))
           views.push({id:'doc-'+sub.id,virtual:true,label:'包 · '+sub.name,targetObjectId:sub.id,representation:{nodes:[],edges:[]}});
       }
       continue;
     }
     views.push({id:'doc-'+pkg.id,virtual:true,label:pkg.name+' · 包内元素',targetObjectId:pkg.id,representation:{nodes:[],edges:[]}});
   }
 }
 for(const v of views){
   const {nodes,edges:links}=v.representation, target=objects.get(v.targetObjectId);
   const index=new Map(nodes.map(n=>[n.targetObjectId,n.id]));
   const exposed=(target?.data.ownedRelationship||[]).filter(r=>r.eClass==='sysml:MembershipExpose')
     .flatMap(r=>objects.get(r.data.importedMembership)?.data.ownedRelatedElement||[]).map(x=>info.get(x.id));
   if(target?.eClass==='sysml:Package'&&(v.virtual||!nodes.length)){
     exposed.push(...[...info.values()].filter(i=>i.parents.at(-1)?.id===target.id));
   }
   for(const m of exposed){
     if(!primary(m)||index.has(m.id))continue;
     const id='object-'+m.id;
     nodes.push({id,targetObjectId:m.id,targetObjectLabel:m.name,targetObjectKind:m.type,derived:true});
     index.set(m.id,id);
   }
   const existing=new Set(links.map(l=>l.targetObjectId));
   for(const [m,a,b] of edges){
     if(existing.has(m.id)||!index.has(a)||!index.has(b))continue;
     links.push({id:'edge-'+m.id,targetObjectId:m.id,targetObjectLabel:m.name,targetObjectKind:m.type,
       sourceId:index.get(a),targetId:index.get(b),derived:true});
   }
 }
 return edges;
}

// Only the package perspective augments explicitly represented packages.
// No implicit exposure, native occurrence or edit target is created.
export function packageProjection(view,children,relations=[]){
 const all=[...view.ns],es=[...view.es],visited=new Set(),containers=new Set();
 const present=new Map(all.map(n=>[n.semantic,n.id]));
 for(const n of all){
   if(!isPackage(n.kind)||visited.has(n.semantic)||n.external)continue;
   visited.add(n.semantic);
   for(const m of children.get(n.semantic)||[]){
     if(isKind(m.type,'Relationship')&&!isKind(m.type,'Usage'))continue;
     if(['AllocationUsage','SuccessionAsUsage','TransitionUsage'].includes(m.type))continue;
     containers.add(n.semantic);
     if(present.has(m.id))continue;
     const id='member-'+m.id;
     all.push({id,semantic:m.id,label:m.name,kind:m.type,role:roleOf(m.type),derived:true,packageOnly:true,
       packages:m.parents.filter(p=>isPackage(p.type)),path:m.parents.map(p=>p.name),ports:[],portIds:[],doc:m.doc.join('\n')});
     present.set(m.id,id);
   }
 }
 // A package can also be visible solely as an ancestor frame. Give it a
 // semantic endpoint only if a relationship actually needs it in this view.
 const frames=new Map(all.filter(n=>!n.external).flatMap(n=>n.packages.map(m=>[m.id,m])));
 function endpoint(id){
   if(present.has(id))return present.get(id);
   const m=frames.get(id),key='member-'+id;
   all.push({id:key,semantic:id,label:m.name,kind:m.type,role:roleOf(m.type),derived:true,packageOnly:true,
     packages:m.parents.filter(p=>isPackage(p.type)),path:m.parents.map(p=>p.name),ports:[],portIds:[],doc:m.doc.join('\n')});
   containers.add(id);present.set(id,key);return key;
 }
 const existing=new Map(es.map((e,i)=>[e.semantic,i]));
 for(const [m,left,right] of relations){
   if(![left,right].every(k=>present.has(k)||frames.has(k)))continue;
   const i=existing.get(m.id);
   if(i!==undefined&&!es[i].projected)continue;
   const a=endpoint(left),b=endpoint(right);
   if(![a,b].some(k=>k.startsWith('member-')))continue;
   // Sirius may draw a compartment link on the enclosing package. In this
   // perspective restore the actual client and supplier, without a second edge.
   const edge={id:es[i]?.id||'member-edge-'+m.id,semantic:m.id,kind:m.type,label:m.name,derived:true,packageOnly:true,a,b,pa:'',pb:'',guard:'',doc:m.doc.join('\n')};
   if(i===undefined){existing.set(m.id,es.length);es.push(edge);}
   else es[i]=edge;
 }
 if(!containers.size)return;
 // Preserve explicit package endpoints even when their members are unfolded.
 const endpoints=new Set(es.flatMap(e=>[e.a,e.b]));
 const ns=all.filter(n=>!containers.has(n.semantic)||endpoints.has(n.id)).map(n=>{
   if(!containers.has(n.semantic))return n;
   return {...n,packages:[...n.packages,frames.get(n.semantic)||children.get(n.semantic)[0].parents.at(-1)],label:n.label+' · 包端点'};
 });
 return {...view,ns,es,byId:new Map(ns.map(n=>[n.id,n])),containers};
}

// Port occurrences belong to the containing card in a representation.
export function occurrence(view,id){
  return view?.ns.find(n=>n.semantic===id||n.portIds.includes(id))||view?.es.find(e=>e.semantic===id);
}
export function locations(views,current,id,manual=false){
  const candidates=views.filter(v=>v.target===id||occurrence(v,id));
  if(!candidates.length)candidates.push(...views.filter(v=>v.packageView?.containers.has(id)||occurrence(v.packageView,id)));
  if(candidates.includes(current)){
    if(!manual)return [current];
    return [current,...candidates.filter(v=>v!==current)];
  }
  return candidates;
}

export const roles={
 req:['需求','#b37219','flag'],part:['部件','#3562ce','cube'],
 action:['动作','#008572','flow'],data:['项','#087eac','db'],test:['验证用例','#8960bd','check'],
 control:['控制节点','#975c0c','flow'],state:['状态','#5364aa','layers'],other:['其他元素','#546687','cube']
};
export function project(view,opened){
  const cards=[], owner=new Map();
  for(const [role,members] of view.groups){
    const fold=members.length>1&&!opened.has(role);
    for(const nodes of fold?[members]:members.map(n=>[n])){
      const card={role,nodes,id:fold?'group-'+role:nodes[0].id,fold,inside:[],width:fold?248:208,height:fold?178:78};
      cards.push(card);
      for(const n of nodes) owner.set(n.id,card);
    }
  }
  return connect(view,cards,owner);
}

export function connect(view,cards,owner,mergeDirections=false,partition=null){
  const links=new Map();
  for(const e of view.es){
    const a=owner.get(e.a),b=owner.get(e.b);
    if(a===b&&a.fold){a.inside.push(e);continue;}
    const pair=[a.id,b.id];
    if(mergeDirections)pair.sort();
    const id=a.fold||b.fold?pair.join('~')+(partition?'~'+partition(e):''):e.id;
    if(!links.has(id))links.set(id,{id,a,b,edges:[]});
    const link=links.get(id);
    if(a!==link.a)link.both=true;
    link.edges.push(e);
  }
  const bundles=[...links.values()];
  if(cards.reduce((i,c)=>i+c.inside.length,0)+bundles.reduce((i,l)=>i+l.edges.length,0)!==view.es.length)
    throw Error('聚合关系数不一致');
  return {cards,owner,bundles};
}

export function caption(l){
  if(l.step&&l.edges.length===1){
    const e=l.edges[0];
    return [e.trigger,e.guard?'['+e.guard+']':'',e.effect?'/ '+e.effect:''].filter(Boolean).join(' ');
  }
  if(l.context&&l.edges.length===1)return l.edges[0].guard||(l.edges[0].kind==='InterfaceUsage'?l.edges[0].label:'');
  if(l.edges.length>1||l.a.fold||l.b.fold)return l.edges.length+' 条';
  return l.edges[0].guard||(l.edges[0].kind==='InterfaceUsage'?l.edges[0].label:'');
}
const widthOf=s=>Math.max(46,[...s].reduce((w,c)=>w+(c.charCodeAt(0)>255?12:7),16));
export async function arrange(g,elk,mode='auto'){
  const vertical=mode==='down'||(mode==='auto'&&g.cards.filter(c=>c.role==='action').length>6);
  const graph={id:'diagram',layoutOptions:{
    'elk.algorithm':'layered','elk.direction':vertical?'DOWN':'RIGHT','elk.edgeRouting':'ORTHOGONAL',
    'elk.layered.spacing.nodeNodeBetweenLayers':'76','elk.spacing.nodeNode':'32',
    'elk.spacing.edgeNode':'22','elk.spacing.edgeEdge':'15','elk.layered.mergeEdges':'false',
    'elk.layered.nodePlacement.strategy':'NETWORK_SIMPLEX',
    'elk.layered.considerModelOrder.strategy':'NODES_AND_EDGES','elk.randomSeed':'17',
    'elk.edgeLabels.placement':'CENTER','elk.layered.crossingMinimization.strategy':'LAYER_SWEEP'
  },children:g.cards.map(({id,width,height})=>({id,width,height})),edges:g.bundles.map(l=>{
    const text=caption(l);
    return {id:l.id,sources:[l.a.id],targets:[l.b.id],labels:text?[{text,width:widthOf(text),height:22}]:[]};
  })};
  const res=await elk.layout(graph);
  const loc=new Map(res.children.map(c=>[c.id,c]));
  for(const c of g.cards) {const {x,y}=loc.get(c.id);Object.assign(c,{x,y});}
  const routes=new Map(res.edges.map(e=>[e.id,e]));
  for(const l of g.bundles){
    const edge=routes.get(l.id),s=edge.sections?.[0],label=edge.labels?.[0];
    if(!s)throw Error('图形路由未完成');
    l.points=[s.startPoint,...s.bendPoints||[],s.endPoint];
    if(label)l.center={x:label.x+label.width/2,y:label.y+label.height/2};
  }
  return {width:res.width,height:res.height};
}
