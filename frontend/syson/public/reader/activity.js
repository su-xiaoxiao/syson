// SPDX-License-Identifier: EPL-2.0
import {connect,project} from './graph.js?v=6.2';
import {route} from './routes.js?v=6.2';

import {sequence,isAction} from './native.js?v=6.2';
export const isStep=e=>sequence.has(e.kind)&&!e.visual&&!e.projected;
const boundary=n=>n.packages[1]||n.packages[0];
const byName=(a,b)=>a.label.localeCompare(b.label,'zh-CN',{numeric:true});

// Index explicit allocations by semantic ID. Pure behavior diagrams may omit the parts.
export function performers(views){
 const result=new Map();
 for(const v of views)for(const e of v.es){
   if(e.kind!=='AllocationUsage'||e.projected)continue;
   const a=v.byId.get(e.a),b=v.byId.get(e.b);
   if(isAction(a.kind)&&b.kind==='PartUsage'){
     const step=a,part=b;
     if(!result.has(step.semantic))result.set(step.semantic,new Map());
     result.get(step.semantic).set(part.semantic,part);
   }
 }
 return result;
}

export function processPlan(view,actors,swim){
 const steps=view.es.filter(isStep);
 const adjacency=new Map(),items=new Map(),segments=[];
 for(const e of steps)for(const id of [e.a,e.b]){
   if(adjacency.has(id))continue;
   const node=view.byId.get(id);
   const parts=[...actors.get(node.semantic)?.values()||[]].sort(byName);
   const domain=boundary(node),pkg=node.packages.at(-1);
   let lane=swim==='package'?{key:domain?.id||'none',name:domain?.name||'未标注包'}:null;
   if(swim==='part')lane={key:parts.map(p=>p.semantic).sort().join('/')||'none',name:parts.map(p=>p.label).join(' ＋ ')||'未见动作到部件分配'};
   items.set(id,{node,parts,domain,pkg,lane});
   adjacency.set(id,[]);
 }
 for(const e of steps){
   adjacency.get(e.a).push(e.b);adjacency.get(e.b).push(e.a);
 }
 // Only connected actions in the same owning package and lane can be folded together.
 // A collapsed segment is an index of occurrences, never an executable macro.
 const seen=new Set();
 for(const [id,item] of items){
   if(seen.has(id)||!item.pkg||!isAction(item.node.kind))continue;
   const queue=[id],members=[];
   seen.add(id);
   for(const here of queue){
     members.push(items.get(here));
     for(const next of adjacency.get(here)){
       const it=items.get(next);
       if(!isAction(it.node.kind)||seen.has(next)||it.pkg!==item.pkg||it.lane?.key!==item.lane?.key)continue;
       seen.add(next);queue.push(next);
     }
   }
   if(members.length<2)continue;
   members.sort((a,b)=>byName(a.node,b.node));
   const group={id:'segment-'+members[0].node.id,name:item.pkg.name,members};
   segments.push(group);
   for(const m of members)m.segment=group;
 }
 const grouped=new Map();
 for(const s of segments){
   if(!grouped.has(s.name))grouped.set(s.name,[]);
   grouped.get(s.name).push(s);
 }
 for(const list of grouped.values())if(list.length>1)list.forEach((s,i)=>s.name+=' · '+(i+1));
 const contexts=new Map();
 for(const n of view.ns)if(!items.has(n.id)){
   if(!contexts.has(n.role))contexts.set(n.role,[]);
   contexts.get(n.role).push(n);
 }
 return {steps,items,segments,contexts};
}

export function flow(view,opened,{plan=processPlan(view,performers([view]),'none'),closed=new Set(),overlay=false}={}){
 const {steps,items,segments,contexts}=plan;
 const cards=[],owner=new Map(),shown=new Set();
 for(const it of items.values()){
   const s=it.segment,fold=!!s&&closed.has(s.id);
   if(fold&&shown.has(s))continue;
   if(fold)shown.add(s);
   const nodes=fold?s.members.map(m=>m.node):[it.node];
   const card={id:fold?s.id:it.node.id,role:it.node.role,nodes,fold,inside:[],width:228,height:84,step:true,
     lane:it.lane,segment:s,domain:it.domain,inputs:[],outputs:[]};
   cards.push(card);
   for(const n of nodes)owner.set(n.id,card);
 }
 if(overlay){
   const groups=project({groups:contexts,es:[]},opened);
   for(const c of groups.cards){cards.push(c);for(const n of c.nodes)owner.set(n.id,c);}
 }
 const selected=overlay?view.es:steps;
 // Keep trace edges separate from control edges even if a folded pair shares endpoints.
 const g=connect({es:selected},cards,owner,false,e=>isStep(e)?'step':'context');
 for(const l of g.bundles){
   l.step=isStep(l.edges[0]);l.context=!l.step;
   if(!l.step)continue;
   l.a.outputs.push(l);l.b.inputs.push(l);
 }
 for(const c of cards.filter(c=>c.step)){
   c.layoutSource=!c.inputs.length;c.layoutSink=!c.outputs.length;
   c.outCount=c.outputs.reduce((count,l)=>count+l.edges.length,0);
 }
 return {...g,steps,segments,contexts,overlay,plan,shownCount:selected.length};
}

// Ignore feedback arcs for ranking only. Every arc still participates in drawing and selection.
function rank(cards){
 const active=new Set(),done=new Set(),order=[],depth=new Map(),feedback=new Set();
 function dfs(c){
   if(done.has(c))return;
   active.add(c);
   for(const l of c.outputs){
     if(active.has(l.b))feedback.add(l);
     else dfs(l.b);
   }
   active.delete(c);done.add(c);order.push(c);
   const exits=c.outputs.filter(l=>!feedback.has(l));
   depth.set(c,1+Math.max(0,...exits.map(l=>depth.get(l.b)||0)));
 }
 for(const c of cards)if(c.layoutSource)dfs(c);
 cards.forEach(dfs);
 const spine=new Set();
 for(let c=cards.filter(c=>c.layoutSource).sort((a,b)=>depth.get(b)-depth.get(a))[0]||cards[0];c&&!spine.has(c);){
   spine.add(c);
   c=c.outputs.filter(l=>!l.exception&&!feedback.has(l)).sort((a,b)=>depth.get(b.b)-depth.get(a.b))[0]?.b;
 }
 for(const c of order.reverse()){
   c.predecessors=c.inputs.filter(l=>!feedback.has(l)).map(l=>l.a);
   c.rank=Math.max(0,...c.inputs.filter(l=>!feedback.has(l)).map(l=>l.a.rank+1));
   c.spine=spine.has(c);
 }
 return order.sort((a,b)=>a.rank-b.rank||Number(b.spine)-Number(a.spine)||byName(a.nodes[0],b.nodes[0]));
}
function tracks(order,horizontal){
 const lanes=new Map(),taken=new Set();
 let low=0,high=0;
 for(const c of order){
   if(c.lane){
     const k=c.lane.key;
     if(!lanes.has(k))lanes.set(k,{...c.lane,index:lanes.size,cards:[]});
     const lane=lanes.get(k);
     c.track=lane.index;lane.cards.push(c);
     c.rank=Math.max(c.rank,...c.predecessors.map(p=>p.rank+1));
     while(taken.has(c.rank+'/'+c.track))c.rank++;
   }else{
     let i=c.spine?0:c.layoutSink?1:-1;
     while(taken.has(c.rank+'/'+i))i+=i>=0?1:-1;
     c.track=i;low=Math.min(low,i);high=Math.max(high,i);
   }
   taken.add(c.rank+'/'+c.track);
 }
 const pitch=horizontal?192:396;
 const ntracks=lanes.size||high-low+1,levels=Math.max(0,...order.map(c=>c.rank))+1;
 const breadth=ntracks*pitch,extent=levels*(horizontal?396:192);
 for(const c of order){
   c.x=horizontal?c.rank*396+96:(c.track-low)*396+96;
   c.y=horizontal?(c.track-low)*192+66:c.rank*192+66;
   if(lanes.size){if(horizontal)c.x+=240;else c.y+=60;}
 }
 const w=horizontal?extent+(lanes.size?240:0):breadth,h=horizontal?breadth:extent+(lanes.size?60:0);
 for(const lane of lanes.values()){
   Object.assign(lane,horizontal?
    {x:12,y:lane.index*pitch+18,width:w,height:pitch-12,headWidth:226,headHeight:pitch-12}:
    {x:lane.index*pitch+18,y:12,width:pitch-12,height:h,headWidth:pitch-12,headHeight:52});
 }
 return {lanes:[...lanes.values()],w,h};
}
export async function arrangeFlow(g,elk,mode){
 const actors=g.cards.filter(c=>c.step),side=g.cards.filter(c=>!c.step);
 const horizontal=mode==='right';
 const order=rank(actors);
 const {lanes,w,h}=tracks(order,horizontal);
 g.lanes=lanes;
 let width=w,height=h;
 const count=Math.max(1,Math.floor((horizontal?w:h)/(horizontal?396:252)));
 side.forEach((c,i)=>{
   const col=Math.floor(i/count),row=i%count;
   c.x=horizontal?row*396+96:w+72+col*396;
   c.y=horizontal?h+72+col*252:row*252+78;
   width=Math.max(width,c.x+c.width+72);height=Math.max(height,c.y+c.height+72);
 });
 const size={width:width+24,height:height+24};
 // Reserve straight channels for adjacent spine steps before routing branches.
 const priority=l=>!l.step?4:l.a.spine&&l.b.spine?0:1;
 const links=[...g.bundles].sort((a,b)=>priority(a)-priority(b));
 route({...g,frames:lanes.map(l=>({x:l.x,y:l.y,width:l.headWidth,headerHeight:l.headHeight}))},size,links);
 return size;
}
