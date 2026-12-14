// SPDX-License-Identifier: EPL-2.0
// Same-origin SysON GraphQL service. All writes are explicit user actions.
export class SysON {
  constructor(origin=''){this.origin=origin;}
  async request(query,variables={},file){
    let body=JSON.stringify({query,variables}),headers={'Content-Type':'application/json'};
    if(file){
      const data=new FormData();
      data.append('operations',body);data.append('map',JSON.stringify({0:'variables.file'}));data.append('0',file);
      headers={};body=data;
    }
    const res=await fetch(this.origin+'/api/graphql'+(file?'/upload':''),{method:'POST',body,headers});
    if(!res.ok)throw Error('SysON 请求失败 · HTTP '+res.status);
    const r=await res.json();
    if(r.errors?.length)throw Error(r.errors.map(e=>e.message).join('\n'));
    return r.data;
  }
  async write(key,fields,extra='',file){
    const type=key[0].toUpperCase()+key.slice(1);
    const q='mutation($input:'+type+'Input!){'+key+'(input:$input){__typename ... on ErrorPayload{messages{level body}} '+extra+'}}';
    const out=(await this.request(q,{input:{id:crypto.randomUUID(),...fields}},file))[key];
    const errors=out?.messages?.filter(m=>m.level==='ERROR');
    if(!out||out.__typename==='ErrorPayload'||errors?.length)
      throw Error((errors?.length?errors:out?.messages)?.map(m=>m.body).join('\n')||'操作未完成');
    return out;
  }
  async projects(){
    const items=[];let after=null;
    do{
      const p=(await this.request('query($after:String){viewer{projects(first:100,after:$after){pageInfo{hasNextPage endCursor} edges{node{id name}}}}}',{after})).viewer.projects;
      items.push(...p.edges.map(e=>e.node));after=p.pageInfo.hasNextPage?p.pageInfo.endCursor:null;
    }while(after);
    return items;
  }
  async open(id){
    const p=(await this.request('query($id:ID!){viewer{project(projectId:$id){id name currentEditingContext{id}}}}',{id})).viewer.project;
    if(!p?.currentEditingContext)throw Error('找不到项目或编辑上下文');
    this.context=p.currentEditingContext.id;
    return p;
  }
  async project(key,args,file){
    const t=key[0].toUpperCase()+key.slice(1);
    return (await this.write(key,args,'... on '+t+'SuccessPayload{project{id name}}',file)).project;
  }
  async query(body){
    const data=(await this.request('query($id:ID!){viewer{editingContext(editingContextId:$id){'+body+'}}}',{id:this.context})).viewer.editingContext;
    if(!data)throw Error('项目已关闭或不存在');
    return data;
  }
  edit(action,params,extra='',file){return this.write(action,{...params,editingContextId:this.context},extra,file);}
  async text(objectId){
    const created=await this.edit('createRepresentation',{objectId,representationDescriptionId:'syson-textual-view',representationName:'SysML v2'},'... on CreateRepresentationSuccessPayload{representation{id}}');
    return this.readText(created.representation.id);
  }
  async readText(representationId){
    const data=(await this.query('textualViewContent(representationId:'+JSON.stringify(representationId)+'){documentId snapshotId revision readOnly text elementRanges{elementId start end} syntaxErrors}')).textualViewContent;
    if(!data)throw Error('此文档未提供可编辑的 SysML 文本');
    return data;
  }
  async validate({documentId,snapshotId},text){
    const q='query($id:ID!,$document:ID!,$snapshot:ID,$text:String!){viewer{editingContext(editingContextId:$id){textualDraftDiagnostics(documentId:$document,snapshotId:$snapshot,text:$text)}}}';
    const result=await this.request(q,{id:this.context,document:documentId,snapshot:snapshotId,text});
    return result.viewer.editingContext.textualDraftDiagnostics;
  }
  async save(draft,text,id=crypto.randomUUID()){
    if(!draft.snapshotId||draft.readOnly)throw Error('文档只读或缺少版本快照');
    // TextualDraftValidationHandler.saveNewDraft runs the same prepare +
    // blockingMessages checks as textualDraftDiagnostics, inside the write.
    return this.edit('saveTextualDraft',{id,documentId:draft.documentId,snapshotId:draft.snapshotId,text},'... on SuccessPayload{messages{level body}}');
  }
}

// One form, one snapshot. Preparing a form must never create a representation.
// A document label is only a lookup hint. Check the returned document ID too.
export function formDraft(api){
  let pending,docId;
  function prepare(doc){
    if(!doc||docId===doc.id)return;
    docId=doc.id;
    pending=api.query('representations{edges{node{id label description{id}}}}').then(async data=>{
      const matches=data.representations.edges.map(e=>e.node)
        .filter(n=>n.description?.id==='syson-textual-view'&&n.label===doc.name);
      if(matches.length!==1)return;
      const d=await api.readText(matches[0].id);
      if(d.documentId===doc.id&&d.snapshotId&&!d.readOnly)return d;
    }).catch(()=>undefined);
  }
  // Warm the server merge once per draft, only after typing pauses. No result
  // authorizes a write. The save handler always checks the final text again.
  let timer,checked;
  function preview(build){
    clearTimeout(timer);
    const source=pending;
    if(!source||source===checked)return;
    timer=setTimeout(async()=>{
      const d=await source;
      if(!d||source!==pending||source===checked)return;
      try{
        const next=build(d);
        if(!next||next===d.text)return;
        checked=source;
        await api.validate(d,next);
      }catch{ /* An incomplete or cancelled form needs no diagnostic here. */ }
    },500);
  }
  async function take(item){
    clearTimeout(timer);
    const result=docId===item.docId?pending:null;
    pending=docId=undefined;
    return (await result)||api.text(item.id);
  }
  return {prepare,take,preview};
}
