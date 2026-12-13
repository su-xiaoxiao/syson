// SPDX-License-Identifier: EPL-2.0
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {parseProject,project,arrange} from '../frontend/syson/public/reader/graph.js';
const elk = new (createRequire(import.meta.url)(resolve(process.argv[3])))();
const bytes=readFileSync(process.argv[2]);
const views=await parseProject(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
assert.ok(views.length);
let states=0,layouts=0;
for(const v of views){
  const ids=v.es.map(e=>e.id).sort();
  assert.equal(v.unresolved,0);
  const groups=[...v.groups.keys()].filter(k=>v.groups.get(k).length>1);
  for(let mask=0;mask<(1<<groups.length);mask++){
    const open=new Set(groups.filter((_,i)=>mask&(1<<i)));
    const g=project(v,open);
    const actual=[...g.cards.flatMap(c=>c.inside),...g.bundles.flatMap(l=>l.edges)];
    assert.deepEqual(actual.map(e=>e.id).sort(),ids);
    assert.equal(g.owner.size,v.ns.length);
    for(const l of g.bundles)for(const e of l.edges){
      assert.equal(g.owner.get(e.a),l.a);
      assert.equal(g.owner.get(e.b),l.b);
    }
    states++;
    if(mask && mask!==1 && open.size!==groups.length)continue;
    for(const mode of ['auto','right','down']){
      const size=await arrange(g,elk,mode);
      assert.ok(size.width>0&&size.height>0);
      for(const l of g.bundles)assert.ok(l.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
      for(const a of g.cards)for(const b of g.cards)if(a!==b){
        assert.ok(a.x+a.width<=b.x||a.y+a.height<=b.y||b.x+b.width<=a.x||b.y+b.height<=a.y);
      }
      layouts++;
    }
  }
  console.log(v.label,v.ns.length,v.es.length,v.es.filter(e=>e.guard).length,v.ns.filter(n=>n.doc).length);
}
console.log({states,layouts});
// elk.bundled.js uses a synchronous worker shim in Node. There is no thread to close.
