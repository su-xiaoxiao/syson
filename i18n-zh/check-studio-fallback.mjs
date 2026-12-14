// SPDX-License-Identifier: EPL-2.0
// Offline check using the public open.zip and sem.json fixtures from check-native.mjs.
import {loadProject} from '../frontend/syson/public/reader/graph.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
if(!process.argv[2])throw Error('Pass the directory with open.zip and sem.json');
const zip=fs.readFileSync(process.argv[2]+'/open.zip');
const elements=JSON.parse(fs.readFileSync(process.argv[2]+'/sem.json','utf8'));
const id='sample';
for(const code of [401,403,404,422,200]){
 let paths=[];
 globalThis.fetch=async path=>{
   paths.push(path);
   if(path.endsWith('/snapshot')) return new Response(code===200?zip:null,{status:code,headers:{'content-type':'application/zip'}});
   if(path.endsWith('/behavior'))return new Response(null,{status:503});
   if(path==='/api/projects/sample')return new Response(zip);
   if(path.endsWith('/branches'))return Response.json([{'@id':'b',head:{'@id':'c'}}]);
   if(path.includes('/elements/'))return Response.json(elements.find(x=>x['@id']===path.split('/').pop()));
   return Response.json({defaultBranch:{'@id':'b'}});
 };
 if(code===401||code===403){
   await assert.rejects(loadProject(id,null,true),new RegExp(String(code)));
   assert.equal(paths.length,1);
 }else{
   const views=await loadProject(id,null,true);
   assert.equal(views.filter(x=>x.behavior).reduce((n,v)=>n+v.es.length,0),30);
   assert.equal(paths.includes('/api/projects/sample'),code!==200);
 }
 console.log('PASS',code,paths.length);
}
