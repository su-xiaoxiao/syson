// SPDX-License-Identifier: EPL-2.0
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import rules from '../frontend/syson/public/reader/model-rules.js';
import {treeIcon} from '../frontend/syson/public/reader/tree-icons.js';

const icons=new Map();
const dir=new URL('../backend/metamodel/syson-sysml-metamodel-edit/src/main/resources/icons/full/obj16/',import.meta.url);
let native=0;
for(const type of Object.keys(rules.bases)){
 const html=treeIcon(type);
 assert.match(html,/aria-hidden="true"/);
 const url=html.match(/src="\/api\/images\/icons\/full\/obj16\/(\w+\.svg)"/)?.[1];
 let result=html;
 if(url){
   native++;
   assert.equal(url,type+'.svg');
   const image=await readFile(new URL(url,dir),'utf8');
   assert.match(image,/<svg\b/);
   result=html.replace(url,image);
 }else assert.match(html,/<svg\b/);
 assert.ok(!icons.has(result),type+' shares an icon with '+icons.get(result));
 icons.set(result,type);
}
assert.match(treeIcon('PortDefinition'),/typeIcon definition/);
assert.doesNotMatch(treeIcon('PortUsage'),/typeIcon definition/);
for(const name of ['CustomType','__proto__','../Package','" onerror="alert(1)']){
 assert.doesNotMatch(treeIcon(name),/<img|onerror/);
}
console.log('PASS',icons.size,'metaclasses,',native,'native icons, distinct variants and safe fallback');
