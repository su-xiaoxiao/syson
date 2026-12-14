// SPDX-License-Identifier: EPL-2.0
import assert from 'node:assert/strict';
import {packageProjection,locations} from '../frontend/syson/public/reader/graph.js';
import {hierarchy,packages,arrangePackages} from '../frontend/syson/public/reader/perspectives.js';
import {isKind,allowsOwner,allowsPair,memberCounts} from '../frontend/syson/public/reader/semantics.js';

const node=(id,type,parents=[])=>({id,type,parents,name:id,doc:[],order:0});
const root=node('root','Package'),pkg=node('pkg','Package',[root]),lib=node('lib','LibraryPackage',[root,pkg]);
const port=node('port','PortUsage',[root,pkg]),nested=node('inner','ItemUsage',[root,pkg,lib]);
const children=new Map([[pkg.id,[lib,port]],[lib.id,[nested]]]);
const view={id:'v',ns:[{id:'a',semantic:'pkg',label:'pkg',kind:'Package',packages:[root],portIds:[]},
 {id:'b',semantic:'other',label:'other',kind:'PartUsage',packages:[root],portIds:[]}],es:[]};
const rel=[[node('link','Dependency'),'inner','other']];
view.packageView=packageProjection(view,children,rel);
const tree=hierarchy(view);
assert.deepEqual(tree.groups.map(g=>g.name),['root','pkg','lib']);
assert.equal(view.ns.length,2);
assert.equal(view.es.length,0);
assert.deepEqual(locations([view],view,'port'),[view]);
for(const open of [[],['root'],['root','pkg'],['root','pkg','lib']]){
 const graph=packages(view,tree,new Set(open));
 arrangePackages(graph,'auto');
 assert.equal(graph.cards.reduce((n,c)=>n+c.inside.length,0)+graph.bundles.flatMap(b=>b.edges).length,1);
 assert.equal(graph.owner.get('member-port').fold===true,!open.includes('pkg'));
 assert.equal(graph.owner.get('member-inner').fold===true,!open.includes('lib'));
}
view.es.push({id:'ab',semantic:'orig',a:'a',b:'b',kind:'Dependency'});
view.packageView=packageProjection(view,children,rel);
const g=packages(view,hierarchy(view),new Set(['root','pkg','lib']));
arrangePackages(g,'right');
assert.deepEqual(g.bundles.flatMap(b=>b.edges.map(e=>e.id)).sort(),['ab','member-edge-link']);
assert.equal(packageProjection(view,new Map()),undefined);
assert.ok(isKind('LibraryPackage','Package'));
assert.ok(isKind('StateDefinition','ActionDefinition'));
assert.ok(!allowsPair('InterfaceUsage',{type:'PartUsage'},{type:'PortUsage'}));
assert.ok(allowsPair('InterfaceUsage',{type:'PortUsage'},{type:'PortUsage'}));
assert.ok(!allowsPair('TransitionUsage',{type:'StateUsage'},{type:'ItemUsage'}));
assert.ok(!allowsPair('SuccessionAsUsage',{type:'MergeNode',outgoing:1},{type:'ActionUsage'}));
const counts=memberCounts([{eClass:'sysml:SubjectMembership'}]);
assert.ok(!allowsOwner({type:'UseCaseUsage',counts},'SubjectMembership'));
console.log('PASS Nested package projection, package endpoints, edge preservation and shared rules');
