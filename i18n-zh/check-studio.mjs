// SPDX-License-Identifier: EPL-2.0
// Read-only integration smoke test for named diagrams and the local SysML API.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject,locations,occurrence,guardText} from '../frontend/syson/public/reader/graph.js';
import {fieldSource} from '../frontend/syson/public/reader/fields.js';
assert.equal(guardText("['有效']"),'有效');
assert.equal(guardText("['有效' == false]"),"'有效' == false");
assert.equal(guardText("['输入' == '目标']"),"'输入' == '目标'");
assert.equal(guardText("[count > values[0]]"),'count > values[0]');
assert.equal(guardText(undefined),'');
const bytes=readFileSync(process.argv[2]);
const views=await parseProject(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),true);
const seen=new Set(),types=new Map();
function check(id){
  const m=views.info.get(id);
  assert.ok(m,'Missing tree entry '+id);
  assert.ok(m.elementId);
  assert.equal(views.references.get(m.elementId),m);
  assert.ok(m.parents.every(p=>views.info.has(p.id)));
  seen.add(id);
  if(!types.has(m.type))types.set(m.type,m);
}
for(const v of views){
  for(const n of v.ns){
    check(n.semantic);
    for(const id of n.portIds)check(id);
  }
  for(const e of v.es){
    check(e.semantic);
    if(e.pa)assert.ok(v.byId.get(e.a).portIds.includes(e.sourcePort));
    if(e.pb)assert.ok(v.byId.get(e.b).portIds.includes(e.targetPort));
  }
}
let multiple=0,outside=0;
for(const id of seen){
  const expected=views.filter(v=>[...v.ns,...v.es].some(n=>n.semantic===id||n.portIds?.includes(id))||v.target===id);
  for(const current of views){
    const manual=locations(views,current,id,true);
    const auto=locations(views,current,id);
    assert.equal(manual.length,expected.length);
    assert.ok(expected.every(v=>manual.includes(v)));
    if(expected.includes(current)){
      assert.equal(manual[0],current);
      assert.equal(auto.length,1);
      assert.equal(auto[0],current);
      if(expected.length>1)multiple++;
    }else{
      assert.equal(auto.length,expected.length);
      if(expected.length>1)outside++;
    }
    assert.equal(!!occurrence(current,id)||current.target===id,expected.includes(current));
  }
}
for(const v of views)assert.equal(locations(views,v,v.target)[0],v);
assert.equal(locations(views,views[0],'missing').length,0);
console.log('Multiple views: current included / not included',multiple,outside);
console.log('Mapped across views',views.length,seen.size,views.info.size);
if(process.argv[3]){
  const request=globalThis.fetch;
  globalThis.fetch=(path,opts)=>request(new URL(path,'http://127.0.0.1:8080'),opts);
  const get=fieldSource(process.argv[3]);
  for(const m of types.values()){
    const data=await get(m.elementId);
    assert.equal(data.declaredName,m.name);
    assert.equal(data['@type'],m.type);
    assert.equal(await get(m.elementId),data);
    console.log(m.type,Object.keys(data).length);
  }
}
