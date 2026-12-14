// SPDX-License-Identifier: EPL-2.0
import assert from 'node:assert/strict';
import {childDescriptions,diagramCreations,groupChoices,filterChoices,declaration,createChild,createOnDiagram,allowsOwner} from '../frontend/syson/public/reader/creation.js';

const iconURL=type=>['/api/images/icons/full/obj16/'+type+'.svg'];
const child=(type,label)=>({id:'SysMLv2EditService-'+type,label,iconURL:iconURL(type)});
const children=[child('PortUsage','端口 (Port)'),child('DecisionNode','分支/决策节点 (Decision Node)'),
 child('StateDefinition','状态定义 (State Definition)'),child('NewPluginType','扩展对象')];
const tool=(id,type,label,dialogDescriptionId='')=>({id,iconURL:iconURL(type),label,dialogDescriptionId});
const tools=[tool('a','PortUsage','新建 端口 (Port)'),tool('b','PortUsageOut','新建 端口 (Port) Out'),
 tool('c','StateUsage','New Parallel State'),tool('d','PerformActionUsage','新建 执行动作 (Perform Action)','choose'),
 tool('e','Comment','Delete from model')];
const view={id:'diagram'},live={id:'diagram',occurrences:[{id:'node'}]};
const parent={id:'action',type:'ActionDefinition'};
let writes=[];
const api={
 async query(q){
   if(q.includes('childCreationDescriptions'))return {childCreationDescriptions:q.includes('"action"')?children:[]};
   assert.ok(q.includes('diagramElementIds:["node"]'));
   return {representation:{description:{palette:{quickAccessTools:tools.slice(0,1),paletteEntries:[{label:'结构',tools}]}}}};
 },
 async edit(action,fields){
   writes.push([action,fields]);
   return {object:{id:'child'},newSelection:{entries:[{id:'port'}]}};
 }
};
const palette=await diagramCreations(api,view,live,'node');
assert.deepEqual(palette.map(x=>x.id),['a','b','c','d']);
await assert.rejects(diagramCreations(api,view,live,'missing'));
const groups=groupChoices(parent,await childDescriptions(api,'action'),palette);
for(const type of ['DecisionNode','MergeNode','ForkNode','JoinNode']){
 for(const name of ['Package','PartDefinition','RequirementDefinition','PortDefinition'])assert.equal(allowsOwner({type:name},type),false);
 for(const name of ['ActionDefinition','ActionUsage','ForLoopActionUsage','StateDefinition'])assert.equal(allowsOwner({type:name},type),true);
}
assert.equal(allowsOwner({type:'RequirementDefinition'},'SubjectMembership'),true);
assert.equal(allowsOwner({type:'RequirementUsage',counts:{SubjectMembership:1}},'Subject'),false);
assert.equal(allowsOwner({type:'CaseUsage'},'StakeholderMembership'),false);
assert.equal(allowsOwner({type:'Package'},'ConjugatedPortDefinition'),false);
assert.equal(allowsOwner({type:'PortDefinition',counts:{ConjugatedPortDefinition:1}},'ConjugatedPortDefinition'),false);
const pkg=groupChoices({type:'Package'},children,[...palette,tool('fork','ForkNode','Fork'),tool('actor','Actor','Actor')]).flatMap(g=>g.list);
assert.equal(pkg.some(x=>['Actor','DecisionNode','ForkNode'].includes(x.type)),false);
assert.ok(pkg.some(x=>x.type==='StateDefinition'));
const all=groups.flatMap(g=>g.list);
const search=q=>filterChoices(groups,q).flatMap(g=>g.list);
assert.equal(all.length,7);
assert.equal(search('扩展对象').length,1);
assert.equal(search('STATE def')[0].type,'StateDefinition');
assert.equal(search('端口 输出')[0].tool.id,'b');
assert.equal(search('并行状态')[0].tool.id,'c');
assert.equal(search('Perform Action')[0].external,true);
assert.equal(search('DecisionNode')[0].type,'DecisionNode');
assert.equal(declaration(parent,search('决策')[0]),undefined);
assert.equal(declaration(parent,search('状态定义')[0]),'state def');
assert.equal(declaration({...parent,unnamed:true},search('状态定义')[0]),undefined);
assert.equal(all.find(t=>t.child?.id===children[0].id).tool.id,'a');
assert.deepEqual(groupChoices(parent,await childDescriptions(api,'empty')),[]);
assert.deepEqual(search('absent'),[]);
assert.equal(await createChild(api,parent,search('决策')[0],'undo1'),'child');
assert.equal(await createOnDiagram(api,view,search('输出')[0].tool,'undo2'),'port');
await assert.rejects(createOnDiagram(api,view,search('Perform Action')[0].tool,'bad'));
assert.equal(writes.length,2);
assert.deepEqual(writes[0],['createChild',{id:'undo1',objectId:'action',childCreationDescriptionId:children[1].id}]);
assert.equal(writes[1][0],'invokeSingleClickOnDiagramElementTool');
assert.equal(writes[1][1].id,'undo2');
assert.deepEqual(writes[1][1].diagramElementIds,['node']);
assert.equal(writes[1][1].toolId,'b');
console.log('PASS Contextual creation, search, palette merging, dialog restrictions and mutation targets');
