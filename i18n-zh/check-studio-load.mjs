// SPDX-License-Identifier: EPL-2.0
// Read-only integration check against a local Studio-enabled SysON.
import assert from 'node:assert/strict';
import {SysON} from '../frontend/syson/public/reader/api.js';
import {loadProject,parseProject} from '../frontend/syson/public/reader/graph.js';
import {fieldSource} from '../frontend/syson/public/reader/fields.js';

const base='http://127.0.0.1:8080';
const api=new SysON(base), request=globalThis.fetch;
const ids=process.argv.slice(2);
if(!ids.length)throw Error('Pass one or more local project IDs');
const calls=[];
globalThis.fetch=async (path,options)=>{
  const res=await request(new URL(path,base),options);
  calls.push([path,res.status]);
  return res;
};
function signature(views){
  const sorted=items=>[...items].sort((a,b)=>a.id.localeCompare(b.id));
  return {
    documents:sorted(views.documents),
    members:sorted(views.info.values()).map(({id,docId,elementId,type,name,parents,doc})=>
      ({id,docId,elementId,type,name,parents:parents.map(m=>m.id),doc})),
    views:sorted(views).map(({id,label,target,ns,es,unresolved})=>
      ({id,label,target,unresolved,ns:sorted(ns).map(n=>({...n,packages:n.packages.map(p=>p.id)})),es:sorted(es)})),
    verification:sorted(views.verification)
  };
}
for(const id of ids){
  calls.length=0;
  const start=performance.now();
  const [,fast]=await Promise.all([api.open(id),loadProject(id,undefined,true)]);
  const time=Math.round(performance.now()-start);
  const count=calls.length;
  assert.ok(calls.some(([url,status])=>url.endsWith('/snapshot')&&status===200),'expected fast snapshot');
  assert.ok(!calls.some(([path])=>path.includes('/api/rest/')||path.includes('/api/projects/')),'unexpected fallback');
  const original=await fetch('/api/projects/'+encodeURIComponent(id));
  assert.ok(original.ok);
  const slow=await parseProject(await original.arrayBuffer(),true,fieldSource(id));
  assert.deepEqual(signature(fast),signature(slow));
  console.log('PASS',id.slice(0,6),time+'ms',count,'requests',fast.info.size,'members',fast.length,'views',fast.reduce((n,v)=>n+v.es.length,0),'edges');
}
