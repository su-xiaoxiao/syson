// SPDX-License-Identifier: EPL-2.0
// A diagram must be live before Sirius can supply tools or accept edits.
export function openDiagram(api,view,onUpdate=()=>{}){
  const url=new URL('/subscriptions',api.origin||location.href);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const socket=new WebSocket(url,'graphql-ws');
  const id=crypto.randomUUID();
  const send=data=>socket.send(JSON.stringify(data));
  let resolve,reject,current,connected=false,closed=false;
  const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const timer=setTimeout(()=>fail('图形会话超时，请重新选择视图'),60000);
  function fail(message){clearTimeout(timer);reject(Error(message));close();}
  function close(){
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    if(socket.readyState===1)send({id,type:'stop'});
    socket.close();
    reject(Error('图形会话已关闭'));
  }
  socket.onopen=()=>send({type:'connection_init',payload:{}});
  socket.onclose=()=>{if(!closed)fail('图形会话已断开');};
  socket.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.type==='connection_ack'){
      const node='id targetObjectId targetObjectLabel insideLabel{id text}';
      const nested=depth=>depth?node+' borderNodes{'+node+'} childNodes{'+nested(depth-1)+'}':node;
      const query='subscription($input:DiagramEventInput!){diagramEvent(input:$input){__typename ... on ErrorPayload{messages{body}} ... on DiagramRefreshedEventPayload{diagram{id nodes{'+nested(5)+'} edges{id targetObjectId sourceId targetId}}}}}';
      send({type:'start',id,payload:{query,variables:{input:{id:crypto.randomUUID(),editingContextId:api.context,diagramId:view.id}}}});
    }else if(m.type==='error'||m.payload?.errors){
      fail(JSON.stringify(m.payload).slice(0,500));
    }else if(m.type==='data'){
      const data=m.payload?.data?.diagramEvent;
      if(data?.messages)fail(data.messages.map(i=>i.body).join('\n'));
      if(data?.diagram){
        const flatten=nodes=>nodes.flatMap(n=>[n,...(n.borderNodes||[]),...flatten(n.childNodes||[])]);
        data.diagram.occurrences=flatten(data.diagram.nodes);
        clearTimeout(timer);
        current=data.diagram;
        if(!connected){connected=true;resolve(data.diagram);}
        else onUpdate(data.diagram);
      }
    }
  };
  return {ready,close,viewId:view.id,get current(){return closed?null:current;},get active(){return connected&&!closed;}};
}

export async function diagramInfo(api,v,fields){
  const x=await api.query('representation(representationId:'+JSON.stringify(v.id)+'){description{... on DiagramDescription{'+fields+'}}}');
  return x.representation.description;
}
