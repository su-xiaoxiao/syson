// SPDX-License-Identifier: EPL-2.0
// The same live details representation, permissions and widgets as the SysON workbench.
const widget=`__typename id label readOnly diagnostics{message kind}
 ... on Textfield{value}
 ... on Textarea{value}
 ... on Checkbox{checked:value}
 ... on Radio{options{id label selected}}
 ... on Select{choice:value choices:options{id label}}
 ... on MultiSelect{values choices:options{id label}}
 ... on LabelWidget{value}
 ... on Button{buttonLabel}
 ... on ReferenceWidget{descriptionId ownerId selectable removable reference{manyValued referenceKind containment} referenceValues{id label kind} clearButton{id} createButton{id}}`;
const query=`subscription($input:DetailsEventInput!){detailsEvent(input:$input){
 __typename ... on ErrorPayload{messages{body}}
 ... on FormCapabilitiesRefreshedEventPayload{capabilities{canEdit}}
 ... on FormRefreshedEventPayload{form{id targetObjectId pages{label groups{label widgets{${widget} ... on FlexboxContainer{children{${widget}}}}}}}}
}}`;

export function openDetails(api,objectId,update,failed){
 const url=new URL('/subscriptions',api.origin||location.href);
 url.protocol=url.protocol==='https:'?'wss:':'ws:';
 const socket=new WebSocket(url,'graphql-ws'),id=crypto.randomUUID();
 const representationId='details://?objectIds=['+encodeURIComponent(objectId)+']';
 const send=data=>socket.send(JSON.stringify(data));
 let active=true,form,allowed;
 const timer=setTimeout(()=>fail('读取属性超时'),30000);
 function close(){
   if(!active)return;
   active=false;clearTimeout(timer);
   if(socket.readyState===1)send({id,type:'stop'});
   socket.close();
 }
 function fail(message){
   if(!active)return;
   close();failed(message);
 }
 socket.onopen=()=>send({type:'connection_init',payload:{}});
 socket.onclose=()=>fail('属性连接已断开');
 socket.onmessage=e=>{
   if(!active)return;
   const m=JSON.parse(e.data);
   if(m.type==='connection_ack'){
     send({type:'start',id,payload:{query,variables:{input:{id,editingContextId:api.context,representationId}}}});
     return;
   }
   if(m.type==='ka')return;
   const event=m.payload?.data?.detailsEvent;
   if(!event||event.messages)return fail(event?.messages?.map(m=>m.body).join(' ')||m.payload?.errors?.[0]?.message||'无法读取原生属性');
   if(event.capabilities)allowed=event.capabilities.canEdit;
   if(event.form)form=event.form;
   if(!form)return;
   if(form.targetObjectId!==objectId)return fail('属性主体与当前选择不一致');
   clearTimeout(timer);update(form,allowed===true);
 };
 return {close,get current(){return active&&allowed?form:null;},
   listen(next,error){update=next;failed=error;update(form,allowed===true);}
 };
}

export async function referenceOptions(api,form,w){
 const data=await api.query('representation(representationId:'+JSON.stringify(form.id)+'){description{... on FormDescription{referenceValueOptions(referenceWidgetId:'+JSON.stringify(w.id)+'){id label kind}}}}');
 return data.representation.description.referenceValueOptions;
}

const expression=w=>['syson:expression-value-widget','syson:missing-expression-value-widget'].includes(w.label);
const title=w=>expression(w)?'表达式':w.label.replace(/\s+\([^()]+\)$/,'');
const allWidgets=page=>page.groups.flatMap(g=>g.widgets.flatMap(w=>w.children||[w]));

// Only transmit widget IDs belonging to this form. Display labels and REST properties are never used as setters.
export function widgetEdit(w,value){
 switch(w.__typename){
   case 'Textfield': case 'Textarea':return ['editTextfield',{textfieldId:w.id,newValue:value}];
   case 'Checkbox':return ['editCheckbox',{checkboxId:w.id,newValue:value}];
   case 'Radio':return ['editRadio',{radioId:w.id,newValue:value}];
   case 'Select':return ['editSelect',{selectId:w.id,newValue:value}];
   case 'MultiSelect':return ['editMultiSelect',{selectId:w.id,newValues:value}];
   case 'ReferenceWidget':{
     const args={referenceWidgetId:w.id};
     if(value.clear&&w.clearButton)return ['clearReference',args];
     if(value.remove&&w.removable)return ['removeReferenceValue',{...args,referenceValueId:value.remove}];
     if(!w.selectable||!value.id)break;
     return w.reference.manyValued?['addReferenceValues',{...args,newValueIds:[value.id]}]:['setReferenceValue',{...args,newValueId:value.id}];
   }
 }
 throw Error('当前字段不允许此修改');
}

export async function submitProperty(api,form,w,value,id){
 let key,args,extra='';
 if(expression(w)){
   const {text,properties}=value;
   if(!text.trim())throw Error('请填写表达式');
   const elementId=form.targetObjectId;
   const create=w.label.includes('missing');
   key=create?'createExpression':'editExpression';
   args=create?{parentElementId:elementId,expressionText:text,properties}:{elementId,newExpressionText:text,properties};
   extra='... on '+(create?'Create':'Edit')+'ExpressionSuccessPayload{messages{level body} newExpressionId}';
 }else{
   if(w.readOnly)throw Error('字段只读');
   [key,args]=widgetEdit(w,value);
   args.representationId=form.id;
   extra='... on SuccessPayload{messages{level body}}';
 }
 const result=await api.edit(key,{...args,id},extra);
 if(result.messages?.some(m=>m.level==='ERROR'))throw Error(result.messages.map(m=>m.body).join(' '));
 return result;
}

// Keep the raw SysML and diagnostic fields separate from this editable form.
export function renderProperties(host,form,allowed,ui){
 const {api,changed,save,resolve,activePage,onPage}=ui;
 const pages=form.pages.filter(p=>allWidgets(p).length);
 const page=pages.find(p=>p.label===activePage)||pages[0];
 host.replaceChildren();
 if(!page){host.textContent='SysON 未提供此元素的属性表单。';return;}
 function add(parent,tag,cls,text){
   const el=document.createElement(tag);el.className=cls;
   if(text!=null)el.textContent=text;
   parent.append(el);return el;
 }
 const button=(parent,name,fn)=>{
   const b=add(parent,'button','',name);b.type='button';b.onclick=fn;return b;
 };
 const tabs=add(host,'div','propertyTabs');
 for(const p of pages){
   const b=button(tabs,p.label,()=>onPage(p.label));b.setAttribute('aria-pressed',p===page);
 }
 if(!allowed)add(host,'small','sub','只读');
 const widgets=allWidgets(page);
 // Put source and target next to each other above long descriptions.
 widgets.sort((a,b)=>Number(b.__typename==='ReferenceWidget')-Number(a.__typename==='ReferenceWidget'));
 for(const w of widgets){
   const row=add(host,'div','propertyRow');
   const name=title(w),caption=add(row,'label','',name);
   caption.title=w.label;
   const id='widget-'+w.id;
   caption.htmlFor=id;
   const writable=allowed&&(!w.readOnly||expression(w));
   const error=add(row,'div','error');error.setAttribute('role','alert');
   const controls=add(row,'div','editControls');
   let pending;
   function problem(e){error.textContent=e.message;}
   function stage(read){
     if(!controls.childNodes.length){
       changed(true);
       for(const el of host.querySelectorAll('button,input,select,textarea'))if(!row.contains(el))el.disabled=true;
       button(controls,'取消',()=>{changed(false);onPage(page.label);});
       button(controls,'保存',async()=>{
         try{await save(w,pending(),page.label);}catch(e){problem(e);}
       }).className='primary';
     }
     pending=read;
   }
   function field(tag,cls='field'){
     const el=document.createElement(tag);el.className=cls;el.id=id;
     row.insertBefore(el,error);el.disabled=!writable;return el;
   }
   function textField(value,multi){
     const el=field(multi?'textarea':'input');el.value=value??'';
     el.oninput=()=>stage(()=>el.value);
     el.onkeydown=e=>{
       if(e.isComposing)return;
       if(e.key==='Enter'&&!multi){e.preventDefault();controls.querySelector('.primary')?.click();}
     };
     return el;
   }
   async function populateReference(box,picker){
     picker.disabled=true;
     try{
       const choices=await referenceOptions(api,form,w);
       // A reference can have hundreds of same-named candidates in different namespaces.
       const local=ui.localChoices(w);
       const localIds=new Set(local.map(m=>m.id));
       const rows=choices.length?choices:local.map(m=>({id:m.id,label:m.name,kind:m.type}));
       if(!host.isConnected||!box.isConnected)return;
       picker.remove();
       if(!choices.length&&local.length)add(box,'small','sub','当前状态容器内的候选项');
       if(!rows.length){add(box,'small','sub','SysON 未返回可用候选项');return;}
       const options=rows.sort((a,b)=>Number(localIds.has(b.id))-Number(localIds.has(a.id))).map(o=>{
         const m=resolve(o.id);
         const path=m?.parents.map(p=>p.name).join(' / ');
         return {id:o.id,text:o.label+' · '+(m?.type||o.kind.split('entity=').pop())+(localIds.has(o.id)?' · 当前容器':path?' · '+path:'')};
       });
       const filter=add(box,'input','field');filter.type='search';filter.placeholder='筛选名称、类型、路径';
       filter.setAttribute('aria-label','筛选'+name);
       const select=add(box,'select','field');select.setAttribute('aria-label','选择'+name);select.id=id;
       function draw(){
         const q=filter.value.trim().toLowerCase();
         const rows=options.filter(o=>o.text.toLowerCase().includes(q));
         select.replaceChildren(new Option(rows.length?'选择候选项 · '+rows.length:'无匹配候选',''));
         for(const o of rows)select.add(new Option(o.text,o.id));
       }
       filter.oninput=draw;draw();filter.focus();
       select.onchange=()=>{
         if(!select.value)return;
         const value=select.value;
         select.options[0].disabled=true;filter.disabled=true;stage(()=>({id:value}));
       };
     }catch(e){picker.disabled=false;problem(e);}
   }
   if(expression(w)){
     const present=w.label==='syson:expression-value-widget';
     const box=field('div','referenceBox');
     add(box,'span','sub',w.value||'未设置');
     if(writable){
       const edit=button(box,present?'修改':'添加',async()=>{
         edit.disabled=true;
         try{
           const state=(await api.query('expressionTextualRepresentation(elementId:'+JSON.stringify(form.targetObjectId)+'){textualRepresentation featureValueProperties{isDefault isInitial}}')).expressionTextualRepresentation;
           if(present&&!state)throw Error('无法读取表达式');
           box.remove();
           const txt=textField(state?.textualRepresentation??'',true);
           const flags=state?.featureValueProperties;
           const change=()=>stage(()=>({text:txt.value,properties:flags?{featureValue:flags}:null}));
           txt.oninput=change;
           if(flags)for(const [k,label] of [['isDefault','默认值'],['isInitial','初始值']]){
             const group=field('label','flag');
             group.removeAttribute('id');
             const cb=add(group,'input','');cb.type='checkbox';cb.checked=flags[k];
             group.append(label);cb.onchange=()=>{flags[k]=cb.checked;change();};
           }
           txt.focus();
         }catch(e){problem(e);edit.disabled=false;}
       });
     }
   }else if(w.__typename==='ReferenceWidget'){
     const box=field('div','referenceBox');box.removeAttribute('id');
     for(const ref of w.referenceValues){
       const chip=add(box,'span','referenceValue',ref.label);
       chip.title=ref.kind;
       if(writable&&w.removable)button(chip,'移除',()=>{
         stage(()=>({remove:ref.id}));
         box.replaceChildren();add(box,'span','sub','保存后将移除「'+ref.label+'」');
       });
     }
     if(!w.referenceValues.length)add(box,'span','sub','未设置');
     if(writable&&w.selectable){
       const picker=button(box,w.reference.manyValued?'添加':'更改',()=>populateReference(box,picker));
       picker.setAttribute('aria-label',picker.textContent+name);
     }
     if(writable&&w.clearButton&&w.referenceValues.length)button(box,'清空',()=>{
       stage(()=>({clear:true}));
       box.replaceChildren();add(box,'span','sub','保存后将清空此引用');
     });
   }else if(w.__typename==='Checkbox'){
     row.classList.add('booleanRow');
     const el=field('input','');el.type='checkbox';el.checked=w.checked;
     el.onchange=()=>stage(()=>el.checked);
   }else if(w.__typename==='Textfield'||w.__typename==='Textarea'){
     textField(w.value,w.__typename==='Textarea');
   }else if(['Radio','Select','MultiSelect'].includes(w.__typename)){
     const el=field('select');el.multiple=w.__typename==='MultiSelect';
     const choices=w.options||w.choices;
     for(const o of choices)el.add(new Option(o.label,o.id,false,!!o.selected||w.choice===o.id||!!w.values?.includes(o.id)));
     if(!el.multiple&&!choices.some(o=>o.selected||w.choice===o.id))el.selectedIndex=-1;
     el.onchange=()=>stage(()=>el.multiple?[...el.selectedOptions].map(o=>o.value):el.value);
   }else{
     const el=field('div','propertyValue');el.textContent=w.value||'—';
   }
   if(!writable)caption.classList.add('immutable');
   if(w.diagnostics?.length)error.textContent=w.diagnostics.map(d=>d.message).join(' ');
 }
}
