// SPDX-License-Identifier: EPL-2.0
// Offline regression checks. No running SysON instance or project is needed.
import assert from 'node:assert/strict';
import {SysON} from '../frontend/syson/public/reader/api.js';
import {changeHistory, removeElement} from '../frontend/syson/public/reader/changes.js';

const api=new SysON('http://localhost');
api.context='context';
const writes=[];
api.request=async(query,{input})=>{
  const key=query.match(/\{(\w+)\(input:/)[1];
  writes.push({key,input});
  return {[key]:{__typename:'SuccessPayload'}};
};
const view={id:'diagram'};
const node={id:'graphic',targetObjectId:'semantic'};
const live={nodes:[node],edges:[]};
const tools=[{id:'semantic-delete',iconURL:['/semanticDelete.svg']}];
api.query=async()=>({representation:{description:{palette:{quickAccessTools:tools,paletteEntries:[]}}}});
const remove=(model,id)=>removeElement(api,view,live,'semantic',model,id);

await assert.rejects(remove(false,'missing'),/没有独立/);
await assert.rejects(removeElement(api,view,{...live,nodes:[node,node]},'semantic',true,'ambiguous'),/唯一/);
assert.equal(writes.length,0);
tools.push({id:'graphical',iconURL:['/images/graphicalDelete.svg']});

const original=globalThis.WebSocket;
let socket;
globalThis.WebSocket=class {
  constructor(){socket=this;queueMicrotask(()=>this.onopen());}
  send(message){
    if(JSON.parse(message).type==='connection_init')this.onmessage({data:'{"type":"connection_ack"}'});
  }
  close(){}
};
try{
  const history=changeHistory(api,()=>{});
  await history.record('remove',view,id=>remove(false,id));
  assert.equal(writes[0].input.toolId,'graphical');
  const id=writes[0].input.id;
  assert.equal(history.peek('undo').id,id);
  await history.replay('undo');
  await history.replay('redo');
  await history.replay('undo');
  assert.deepEqual(writes.slice(1).map(w=>[w.key,w.input.inputId]),[['undo',id],['redo',id],['undo',id]]);
  await assert.rejects(history.record('failed',view,async()=>{throw Error('rejected');}));
  assert.equal(history.peek('redo').id,id);
  // SysON can report validation errors as messages on a typed success payload.
  // A failed edit must not trigger a refresh, enter history or invalidate redo.
  const request=api.request;
  api.request=async()=>({editTextfield:{__typename:'SuccessPayload',messages:[{level:'ERROR',body:'invalid value'}]}});
  await assert.rejects(history.record('property',view,op=>api.edit('editTextfield',{id:op})),/invalid value/);
  assert.equal(history.peek('undo'),undefined);
  assert.equal(history.peek('redo').id,id);
  api.request=request;
  await history.record('delete',view,key=>remove(true,key));
  assert.equal(writes.at(-1).input.toolId,'semantic-delete');
  assert.equal(history.peek('redo'),undefined);
  assert.notEqual(history.peek('undo').id,id);
  socket.onclose();
  assert.equal(history.peek('undo'),undefined);
}finally{
  globalThis.WebSocket=original;
}
console.log('PASS Studio deletion scope, native input IDs and session history');
