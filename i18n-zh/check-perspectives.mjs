// SPDX-License-Identifier: EPL-2.0
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {parseProject} from '../frontend/syson/public/reader/graph.js';
import {hierarchy,packages,arrangePackages,flow,arrangeFlow,isStep} from '../frontend/syson/public/reader/perspectives.js';
import {performers,processPlan} from '../frontend/syson/public/reader/activity.js';
const elk=new (createRequire(import.meta.url)(resolve(process.argv[3])))();
const bytes=readFileSync(process.argv[2]);
const vs=await parseProject(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),true);
let states=0,layouts=0;
function verify(g,v){
 assert.equal(g.owner.size,v.ns.length);
 const actual=[];
 for(const c of g.cards)for(const e of c.inside){
   assert.equal(g.owner.get(e.a),c);assert.equal(g.owner.get(e.b),c);actual.push(e.id);
 }
 for(const l of g.bundles)for(const e of l.edges){
   const a=g.owner.get(e.a),b=g.owner.get(e.b);
   assert.ok(a===l.a&&b===l.b||l.both&&a===l.b&&b===l.a);
   actual.push(e.id);
 }
 assert.deepEqual(actual.sort(),v.es.map(e=>e.id).sort());
 states++;
}
function geometry(g,size){
 assert.ok(size.width&&size.height);
 const boxes=[...g.cards,...(g.lanes||[]).map(l=>({...l,width:l.headWidth,height:l.headHeight})),...(g.frames||[]).map(f=>({...f,height:40}))];
 for(const a of boxes)for(const b of boxes)if(a!==b)
   assert.ok(a.x+a.width<=b.x||a.y+a.height<=b.y||b.x+b.width<=a.x||b.y+b.height<=a.y);
 for(const l of g.bundles){
   assert.ok(l.points.length>1);
   for(const [i,p] of l.points.entries()){
     assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
     if(i===0)continue;
     const q=l.points[i-1];
     for(const b of boxes){
       if(Math.min(p.x,q.x)<b.x+b.width-.5&&Math.max(p.x,q.x)>b.x+.5&&Math.min(p.y,q.y)<b.y+b.height-.5&&Math.max(p.y,q.y)>b.y+.5)throw Error('route through '+(b.folder?.name||b.nodes[0].label));
     }
   }
 }
 layouts++;
}
for(const v of vs.filter(v=>v.ns.length)){
 const tree=hierarchy(v);
 const all=tree.groups.map(f=>f.id);
 console.log(v.label,v.ns.length,v.es.length,all.length);
 assert.equal(v.unresolved,0);
 for(const group of tree.groups){
   const keys=group.path.map(f=>f.id).concat(group.id);
   const g=packages(v,tree,new Set(keys));verify(g,v);
   geometry(g,arrangePackages(g,'auto'));
 }
 for(const e of v.es){
   const open=new Set([...tree.paths.get(e.a),...tree.paths.get(e.b)].map(f=>f.id));
   const g=packages(v,tree,open);verify(g,v);
   assert.ok(g.bundles.some(l=>l.edges.length===1&&l.edges[0]===e));
 }
 for(const dir of ['auto','right','down']){
   for(const ids of [[],tree.root.children.map(f=>f.id),all]){
     const g=packages(v,tree,new Set(ids));verify(g,v);geometry(g,arrangePackages(g,dir));
   }
   for(const swim of ['none','package','part']){
    const plan=processPlan(v,performers(vs),swim);
    assert.ok(plan.contexts instanceof Map);
    assert.equal([...plan.contexts.values()].flat().length+plan.items.size,v.ns.length);
    const subset={ns:v.ns.filter(n=>plan.items.has(n.id)),es:plan.steps};
    for(const overlay of [false,true])for(const folded of [false,true]){
     const closed=new Set(folded?plan.segments.map(s=>s.id):[]);
     const open=new Set(folded?[]:v.groups.keys());
     const g=flow(v,open,{plan,closed,overlay});verify(g,overlay?v:subset);
     geometry(g,await arrangeFlow(g,elk,dir));
     for(const l of g.bundles)assert.ok(l.edges.every(e=>isStep(e)===l.step));
     for(const c of g.cards.filter(c=>c.step)){
       if(swim!=='none')assert.ok(c.nodes.every(n=>plan.items.get(n.id).lane.key===c.lane.key));
       if(!c.fold){
         assert.equal(c.layoutSource,!plan.steps.some(e=>e.b===c.id));
         assert.equal(c.layoutSink,!plan.steps.some(e=>e.a===c.id));
       }
     }
     assert.equal(g.steps.length,v.es.filter(isStep).length);
     for(const e of g.steps)assert.ok(g.owner.get(e.a).step&&g.owner.get(e.b).step);
    }
   }
 }
}
console.log('PASS',{states,layouts});
