// SPDX-License-Identifier: EPL-2.0
import {diagramInfo} from './session.js';

// Sirius indexes changes by mutation input ID for the lifetime of the editing context.
export function changeHistory(api,update){
 const undo=[],redo=[];
 let session;
 function reset(){
   undo.length=redo.length=0;
   update();
 }
 function disconnect(){
   const old=session;session=null;
   old?.socket.close();reset();
 }
 function connect(){
   if(session)return session.ready;
   const url=new URL('/subscriptions',api.origin||location.href);
   url.protocol=url.protocol==='https:'?'wss:':'ws:';
   const socket=new WebSocket(url,'graphql-ws'),id=crypto.randomUUID();
   const send=data=>socket.send(JSON.stringify(data));
   const ready=new Promise((resolve,reject)=>{
     const timer=setTimeout(fail,12000);
     function fail(){
       clearTimeout(timer);
       if(session?.socket===socket)disconnect();
       reject(Error('撤销会话已断开，请刷新后重试'));
     }
     socket.onclose=fail;
     socket.onopen=()=>send({type:'connection_init',payload:{}});
     socket.onmessage=e=>{
       const m=JSON.parse(e.data);
       if(m.type==='connection_ack'){
         const query='subscription($input:EditingContextEventInput!){editingContextEvent(input:$input){__typename}}';
         send({type:'start',id,payload:{query,variables:{input:{id,editingContextId:api.context}}}});
         clearTimeout(timer);resolve(socket);
       }else if(m.type==='error'||m.type==='complete'||m.payload?.errors)fail();
     };
   });
   session={socket,ready};
   return ready;
 }
 const peek=action=>(action==='undo'?undo:redo).at(-1);
 async function record(label,view,apply){
   const socket=await connect(),id=crypto.randomUUID();
   await apply(id);
   if(session?.socket!==socket)return;
   undo.push({id,label,viewId:view?.id});redo.length=0;
   update();
 }
 async function replay(action){
   const [from,to]=action==='undo'?[undo,redo]:[redo,undo];
   const entry=from.at(-1);
   if(!entry)return;
   await api.edit(action,{inputId:entry.id},'... on SuccessPayload{messages{level body}}');
   if(from.at(-1)===entry)to.push(from.pop());
   update();
 }
 return {record,replay,peek,disconnect,reset,prepare:connect};
}

// Resolve tools from the live selection. Never substitute a semantic delete for a missing graphical one.
export async function removeElement(api,view,live,semantic,model,id){
 const items=[...live.nodes,...live.edges].filter(n=>n.targetObjectId===semantic);
 if(items.length!==1)throw Error('无法唯一定位原生图元，请刷新或在原版 SysON 中操作。');
 const element=items[0].id;
 const query='palette(diagramElementIds:['+JSON.stringify(element)+']){quickAccessTools{id iconURL} paletteEntries{... on ToolSection{tools{id iconURL}} ... on Tool{id iconURL}}}';
 const {palette}=await diagramInfo(api,view,query);
 const tools=[...palette.quickAccessTools,...palette.paletteEntries.flatMap(t=>t.tools||[t])];
 const tool=tools.find(t=>model?t.id==='semantic-delete':
   t.id!=='semantic-delete'&&t.iconURL?.some(path=>path.endsWith('/graphicalDelete.svg')));
 if(!tool)throw Error(model?'此元素不支持原生模型删除。':'此图元没有独立的移除工具，已保留模型和视图。');
 await api.edit('invokeSingleClickOnDiagramElementTool',{id,representationId:view.id,diagramElementIds:[element],
   variables:[],startingPositionX:0,startingPositionY:0,toolId:tool.id},'... on InvokeSingleClickOnDiagramElementToolSuccessPayload{messages{level body}}');
}
