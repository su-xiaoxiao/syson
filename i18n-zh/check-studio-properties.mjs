// SPDX-License-Identifier: EPL-2.0
// Offline contracts for Studio's dynamic SysON tools. No project writes.
import assert from 'node:assert/strict';
import {widgetEdit,submitProperty} from '../frontend/syson/public/reader/details.js';
import {connectorTools,invokeConnector,projectedTools} from '../frontend/syson/public/reader/connectors.js';

const field={id:'field',__typename:'Textarea'};
assert.deepEqual(widgetEdit(field,'文档'),['editTextfield',{textfieldId:'field',newValue:'文档'}]);
assert.deepEqual(widgetEdit({...field,__typename:'Checkbox'},false),['editCheckbox',{checkboxId:'field',newValue:false}]);
assert.deepEqual(widgetEdit({...field,__typename:'Radio'},'choice'),['editRadio',{radioId:'field',newValue:'choice'}]);
const ref={__typename:'ReferenceWidget',id:'r',selectable:true,reference:{manyValued:false}};
assert.deepEqual(widgetEdit(ref,{id:'end'}),['setReferenceValue',{referenceWidgetId:'r',newValueId:'end'}]);
assert.equal(widgetEdit({...ref,reference:{manyValued:true}},{id:'type'})[0],'addReferenceValues');
assert.throws(()=>widgetEdit(ref,{clear:true}));
assert.throws(()=>widgetEdit(ref,{remove:'value'}));
const api={edit:async(key,args)=>({key,args}),query:async()=>{}};
await assert.rejects(submitProperty(api,{id:'f'},{...field,readOnly:true},'bad','id'));
assert.deepEqual((await submitProperty(api,{id:'f'},field,'正文','op')).args,
 {representationId:'f',textfieldId:'field',newValue:'正文',id:'op'});

const pkg={type:'Package'},state={type:'StateUsage'};
const source={id:'a',parents:[pkg,state],type:'PerformActionUsage'},target={id:'b',parents:[pkg,state],type:'StateUsage'};
assert.ok(projectedTools(source,target).some(t=>t.id==='transition'));
assert.ok(!projectedTools(target,source).some(t=>t.id==='transition'));
assert.ok(!projectedTools(source,{...target,parents:[pkg,{...state}]}).some(t=>t.id==='transition'));
assert.deepEqual(projectedTools(source,{...target,docId:'external'}),[]);

const view={id:'v',ns:[{id:'a1',semantic:'a'},{id:'b1',semantic:'b'}]};
const diagram={nodes:view.ns.map(n=>({id:n.id,targetObjectId:n.semantic}))};
diagram.nodes.push({id:'compartment',targetObjectId:'a'});
const tool={id:'link',label:'New relationship',iconURL:[]};
api.query=async q=>({representation:{description:{
 connectorPalette:q.includes('sourceDiagramElementId:"a1"')?
   {quickAccessTools:[tool],paletteEntries:[{tools:[tool,{...tool,id:'move',iconURL:['/Membership.svg']}]}]}:
   {quickAccessTools:[],paletteEntries:[]}
}}});
assert.deepEqual(await connectorTools(api,view,diagram,source,target),[{...tool,a:'a1',b:'b1'}]);
assert.deepEqual(await connectorTools(api,view,diagram,target,source),[]);
await assert.rejects(connectorTools(api,{...view,ns:[]},diagram,source,target));
await assert.rejects(invokeConnector(api,view,{dialogDescriptionId:'wizard'},'op'));
console.log('PASS Native fields, references, read-only protection, directed palettes and projected transitions');
