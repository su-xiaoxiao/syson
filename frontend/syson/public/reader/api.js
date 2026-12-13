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
    const out=(await this.request(q,{input:{...fields,id:crypto.randomUUID()}},file))[key];
    if(!out||out.__typename==='ErrorPayload')throw Error(out?.messages?.map(m=>m.body).join('\n')||'操作未完成');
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
    const data=(await this.query('textualViewContent(representationId:'+JSON.stringify(created.representation.id)+'){documentId snapshotId revision readOnly text elementRanges{elementId start end} syntaxErrors}')).textualViewContent;
    if(!data)throw Error('此文档未提供可编辑的 SysML 文本');
    return data;
  }
  async validate({documentId,snapshotId},text){
    const q='query($id:ID!,$document:ID!,$snapshot:ID,$text:String!){viewer{editingContext(editingContextId:$id){textualDraftDiagnostics(documentId:$document,snapshotId:$snapshot,text:$text)}}}';
    const result=await this.request(q,{id:this.context,document:documentId,snapshot:snapshotId,text});
    return result.viewer.editingContext.textualDraftDiagnostics;
  }
  async save(draft,text){
    if(!draft.snapshotId||draft.readOnly)throw Error('文档只读或缺少版本快照');
    const errors=await this.validate(draft,text);
    if(!Array.isArray(errors)||errors.length)throw Error(errors?.join('\n')||'无法验证，请重新载入');
    return this.edit('saveTextualDraft',{documentId:draft.documentId,snapshotId:draft.snapshotId,text},'... on SuccessPayload{messages{level body}}');
  }
}
