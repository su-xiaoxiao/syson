// SPDX-License-Identifier: EPL-2.0
import {SysON,formDraft} from './api.js?v=6.11';
import {changeHistory,removeElement} from './changes.js?v=6.8.2';
import {openDiagram,diagramInfo} from './session.js?v=6.11';
import {loadProject,locations} from './graph.js?v=6.12';
import {typeLabel,isAction} from './native.js?v=6.10';
import {icon} from './icons.js';
import {treeIcon,fallbackIcon} from './tree-icons.js?v=6.13';
import {connectorTools,invokeConnector,projectedTools,linkTargets} from './connectors.js?v=6.12';
import {openDetails,renderProperties,submitProperty} from './details.js?v=6.11';
import {fieldSource,renderFields} from './fields.js';
import {childDescriptions,diagramCreations,groupChoices,allowsOwner,declaration,createChild,createOnDiagram} from './creation.js?v=6.10';
import {isPackage} from './semantics.js?v=6.10';
import {mount} from './reader.js?v=6.12';
import {canvasEditing} from './canvas-edit.js?v=6.12';

const $=s=>document.querySelector(s), app=$('#studio'), dialog=$('#editor'),toast=$('#toast');
const api=new SysON(),params=new URLSearchParams(location.search),pid=params.get('project');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(id,view='')=>'./studio.html?'+new URLSearchParams({project:id,view});
const button=(a,name,i='',cls='')=>'<button type="button" class="'+cls+'" data-cmd="'+esc(a)+'">'+(i?icon(i):'')+esc(name)+'</button>';
const opt=(k,v,s=false)=>'<option value="'+esc(k)+'"'+(s?' selected':'')+'>'+esc(v)+'</option>';
const input=(id,value='',hint='')=>'<input class="field" id="'+id+'" autocomplete="off" placeholder="'+esc(hint)+'" value="'+esc(value)+'">';
const logo='<a href="./studio.html" class="logo" title="返回项目库">'+icon('cube')+'SysON Studio</a>';
function nativeUrl(current){
 if(!pid)return '/projects';
 const edit='/projects/'+encodeURIComponent(pid)+'/edit';
 return current?.id&&!current.virtual?edit+'/'+encodeURIComponent(current.id):edit;
}
const nativeLink='<div class="sep"></div><a class="btn" id="nativeSysON" href="'+nativeUrl()+'" title="'+
 (pid?'用原版 SysON 打开当前项目':'打开原版 SysON 项目列表')+'">原版 SysON'+icon('arrow',15)+'</a>';
const typeName=type=>({Package:'包',RequirementUsage:'需求',PartUsage:'部件',ActionUsage:'动作',ItemDefinition:'数据定义',VerificationCaseUsage:'验证用例',ViewUsage:'视图',Dependency:'依赖',TransitionUsage:'转移',AllocationUsage:'分配',InterfaceUsage:'接口',PortUsage:'端口',AttributeUsage:'属性',PartDefinition:'部件定义',InterfaceDefinition:'接口定义',ItemUsage:'数据项',PortDefinition:'端口定义'}[type]||typeLabel(type));
let project,views,view,mode,unmount,draft,dirty=false,editorTimer,submitter,operation=false,selected='',modalDirty=false;
const notify=(text,ms=5000)=>{clearTimeout(editorTimer);toast.textContent=text;toast.hidden=false;editorTimer=setTimeout(()=>toast.hidden=true,ms);};
const cmdError=err=>{if(dialog.open){$('#problem').textContent=err.message;$('#problem').scrollIntoView({block:'nearest'});}else notify(err.message,12000);};
function modal(title,body,action,submit){
  dialog.classList.remove('danger');
  submitter=submit;modalDirty=false;
  dialog.innerHTML='<div class="form"><div class="row"><span class="panel-title">'+esc(title)+'</span><span class="push"></span>'+button('cancel','关闭','close')+'</div>'+body+
    '<div id="problem" class="error" role="alert"></div>'+(action?'<div class="buttons">'+button('cancel','取消')+button('submit',action,'','primary')+'</div>':'')+'</div>';
  if(!dialog.open)dialog.showModal();
  dialog.querySelector('input:not([type=file])')?.focus();
}
dialog.oninput=()=>{modalDirty=true;};
function close(){dialog.close();dialog.replaceChildren();modalDirty=false;submitter=null;}
dialog.oncancel=e=>{e.preventDefault();if(!operation&&(!modalDirty||confirm('放弃未提交的改动？')))close();};
function waiting(message){
  let box=$('#busy');
  if(!message){box?.remove();app.removeAttribute('aria-busy');return;}
  if(!box){
    app.setAttribute('aria-busy','true');
    box=document.createElement('div');box.id='busy';box.setAttribute('role','status');
    if($('#desk'))box.className='progressNote';
    app.append(box);
  }
  box.textContent=message;
}
async function task(message,fn){
  if(operation)return;
  operation=true;syncHistory();waiting(message);
  const go=$('[data-cmd="submit"]')||$('#sideForm [type="submit"]'),wasDisabled=go?.disabled;
  if(go)go.disabled=true;
  try{return await fn();}
  finally{operation=false;syncHistory();waiting('');if(go)go.disabled=wasDisabled;}
}
const required=(id='value')=>{const text=$('#'+id).value.trim();if(!text)throw Error('请先填写内容');return text;};
const download=(href,name)=>{const a=document.createElement('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();};
function downloadText(name,text){
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  download(url,name);setTimeout(()=>URL.revokeObjectURL(url),5000);
}
async function home(){
 document.title='项目库 · SysON Studio';
 app.innerHTML='<header>'+logo+'<span class="push"></span>'+button('importZip','导入项目','layers')+button('create','新建项目','more','primary')+nativeLink+'</header>'+
 '<main class="home"><h1>项目库</h1><div class="row">'+input('findProject','','按名称查找项目')+'<span class="sub cut" id="count"></span></div><div class="projects">正在读取项目…</div></main>';
 const items=await api.projects();
 const render=()=>{
   const q=$('#findProject').value.toLowerCase(),filtered=items.filter(i=>i.name.toLowerCase().includes(q));
   $('#count').textContent=filtered.length+' 个项目';
   $('.projects').innerHTML=filtered.map(p=>'<div class="project"><a href="'+esc(link(p.id))+'"><div class="chip">'+icon('cube')+' 系统模型</div>'+esc(p.name)+'</a>'+
     '<div class="row">'+button('renameProject:'+p.id,'改名')+button('copy:'+p.id,'副本')+button('export:'+p.id,'导出')+'<span class="push"></span><a class="btn" href="'+esc(link(p.id))+'">打开 '+icon('arrow')+'</a></div></div>').join('')||'<div class="sub">没有匹配的项目</div>';
 };
 $('#findProject').oninput=render;render();
}
function projectForm(action,id){
 if(action==='importZip'||action==='importDoc'){
   const zip=action==='importZip';
   modal(zip?'导入 SysON 项目包':'添加 SysML 文档','<p class="sub">'+(zip?'导入会创建独立项目。':'导入将向当前项目添加文档，请先确认文件版本。')+'</p><input id="file" type="file" accept="'+(zip?'.zip':'.sysml,.sysmlx')+'">','开始导入',async()=>{
     const file=$('#file').files[0];if(!file)throw Error('请先选择文件');
     if(zip){const p=await api.project('uploadProject',{file:null},file);close();location.href=link(p.id);return;}
     const res=await api.edit('uploadDocument',{file:null,readOnly:false},'... on UploadDocumentSuccessPayload{report}',file);
     close();await reload('tree');notify(res.report||'已导入模型文件',8000);
   });return;
 }
 if(action==='copy'){
   modal('复制项目','<p>SysON 会生成一份独立副本。大型项目复制可能需要几分钟，请勿重复提交。</p>','创建副本',async()=>{
     location.href=link((await api.project('duplicateProject',{projectId:id})).id);
   });return;
 }
 const create=action==='create', item=id?document.querySelector('[data-cmd="renameProject:'+CSS.escape(id)+'"]')?.closest('.project'):null;
 modal(create?'新建 SysML v2 项目':'修改项目名称','<label>项目名称</label>'+input('value',item?.querySelector('a')?.lastChild?.textContent||project?.name||''),'确认',async()=>{
   const name=required();
   if(create){const p=await api.project('createProject',{name,templateId:'sysmlv2-template',libraryIds:[]});close();location.href=link(p.id);}
   else {await api.write('renameProject',{projectId:id,newName:name});close();if(pid){project.name=name;$('#titleName').textContent=name;}else await home();}
 });
}
let canvas,fields,dock='tree',collapsed=null;
function workspace(){
 document.title=project.name+' · SysON Studio';
 app.innerHTML='<header>'+logo+'<div class="sep"></div><span id="titleName" class="cut" title="'+esc(project.name)+'">'+esc(project.name)+'</span><span class="push"></span>'+
 '<div class="history"><button data-cmd="undo" aria-label="撤销" disabled>'+icon('reset')+'</button><button data-cmd="redo" aria-label="重做" disabled>'+icon('reset')+'</button></div>'+
 button('auto','自动定位','focus')+button('new','新建','more','primary')+button('menu','项目','layers')+'<div class="sep"></div>'+button('toggle','属性','panel')+nativeLink+'</header>'+
 '<div id="desk"><nav aria-label="工作区" id="rail">'+[['tree','模型树','branch'],['links','关系','flow'],['text','SysML','code']].map(([k,n,i])=>button('mode:'+k,n,i)).join('')+
 '</nav><div id="place"></div></div>';
}
function syncRail(){
 syncFollow();
 for(const el of document.querySelectorAll('#rail button')){
   const active=el.dataset.cmd==='mode:'+(mode==='graph'?dock:mode);
   el.classList.toggle('active',active);el.setAttribute('aria-pressed',active);
 }
 const toggle=$('[data-cmd="toggle"]');
 toggle.hidden=mode!=='graph';
 if(mode!=='graph')return;
 $('.tree').hidden=dock!=='tree';
 const panel=$('#right');
 if(collapsed===null&&selected&&views.info.get(selected)?.type!=='ViewUsage')collapsed=false;
 panel.hidden=collapsed!==false;
 toggle.classList.toggle('active',!panel.hidden);
 toggle.setAttribute('aria-expanded',!panel.hidden);
 toggle.title=panel.hidden?'展开属性栏':'收起属性栏';
}
function revealTree(id,move=auto){
 const branches=$('#branches');
 if(!branches)return;
 let target;
 for(const b of branches.querySelectorAll('button')){
   const match=b.dataset.cmd==='select:'+id;
   b.classList.toggle('active',match);
   if(match){target=b;b.setAttribute('aria-current','true');}
   else b.removeAttribute('aria-current');
 }
 if(!id||!move||dock!=='tree')return;
 if(!target&&$('#find').value){
   $('#find').value='';$('#find').oninput();return revealTree(id,true);
 }
 if(target){
   for(let p=target.parentElement;p&&p!==branches;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
   target.scrollIntoView({block:'nearest',inline:'nearest'});
 }
}
const members=()=>[...views.info.values()];
const relationRows=()=>{const map=new Map();for(const v of views)for(const e of (v.packageView||v).es){
  if(e.visual||e.projected)continue;
  const nodes=(v.packageView||v).byId;
  if(!map.has(e.semantic))map.set(e.semantic,{...e,source:nodes.get(e.a),target:nodes.get(e.b),inViews:[]});
  map.get(e.semantic).inViews.push(v);
}return [...map.values()];};
function setView(next){
 view=next;
 const link=$('#nativeSysON');
 link.href=nativeUrl(next);
 link.title=next?.id&&!next.virtual?'用原版 SysON 打开当前视图':'用原版 SysON 打开当前项目';
 const u=new URL(location.href);u.searchParams.set('view',next?.id||'');history.replaceState(null,'',u);
}
// Keep newly created unnamed elements selectable across refresh, undo and redo.
const created=new Set();
async function reload(next=mode,reveal='',initialViews,previous){
 const id=view?.id||params.get('view');
 const received=initialViews||await loadProject(pid,undefined,true,waiting,created,previous);
 // A representation may be cached until opened in a live session.
 for(const v of received)for(const it of [...v.ns,...v.es]){
   const obj=received.info.get(it.semantic);
   if(obj?.name&&!it.visual)it.label=obj.name;
 }
 const target=received.find(v=>v.id===id)||received.find(v=>!v.virtual&&v.ns.length)||received.find(v=>v.ns.length)||received[0];
 const state=canvas?.saveState?.();
 function commit(){
   views=received;fields=fieldSource(pid);setView(target);
   if(!views.info.has(selected))selected='';
   dirty=false;
 }
 if(mode==='graph'&&next==='graph'&&canvas?.loaded&&target?.ns.length&&state?.id===target.id){
   const scroll=$('#branches').scrollTop,groupScroll=$('#groupList').scrollTop;
   const expanded=new Map([...document.querySelectorAll('#branches details[data-key]')].map(d=>[d.dataset.key,d.open]));
   const filter=$('#find').value,groupOpen=$('#groupBox').open;
   await canvas.refresh(received,target,()=>{
     commit();endSide();
     navRequest++;
     tree(filter);
     for(const el of $('#branches').querySelectorAll('details[data-key]')){
       if(expanded.has(el.dataset.key))el.open=expanded.get(el.dataset.key);
     }
     $('#groupBox').open=groupOpen;
     const active=views.info.has(reveal)?reveal:selected;
     if(active)inspect(active,false,true);
     else clearSelection();
   });
   $('#branches').scrollTop=scroll;
   $('#groupList').scrollTop=groupScroll;
   return;
 }
 commit();
 await switchMode(next||'graph',reveal,auto,state?.id===view?.id?state:null);
}
async function switchMode(next,reveal='',jump=auto,resume=null){
 navRequest++;
 if(dirty&&!confirm('SysML 存在未保存修改，放弃这些修改？'))return;
 dirty=false;draft=null;endSide();
 unmount?.();unmount=null;canvas=null;
 if(next==='tree'){dock=next;next='graph';}
 mode=next;
 const place=$('#place');place.innerHTML='';
 if(mode==='links'){syncRail();relations();return;}
 if(mode==='text'){syncRail();await openText(reveal);return;}
 const initial=reveal||selected;
 place.innerHTML='<div id="work"><aside class="tree" aria-label="模型树"></aside><div id="canvas"></div>'+
   '<aside id="right" aria-label="属性"><div class="bar"><strong id="detailTitle">属性</strong><span class="push"></span><button data-cmd="toggle" title="收起属性栏" aria-label="收起属性栏">'+icon('panel')+'</button></div><div class="body" id="inspector"></div></aside></div>';
 tree();clearSelection();
 const editing={views,editable:()=>!operation&&!dialog.open,command:key=>guard(()=>run(key)),
   types:creationMenu,parent:()=>selected,native:nativeItem,linkable:id=>linkOptions().items.has(id),
   create:(data,key)=>guard(()=>canLeave()&&newItem(data.owner.id,{canvas:true,data,key})),
   connect:(from,to)=>guard(()=>canLeave()&&connectElements(from,to))};
 if(!view?.ns.length){
   $('#canvas').innerHTML='<div class="loading"><h2>'+(view?'当前视图为空':'开始建立模型')+'</h2><p>选择模型树中的元素可建立视图。</p>'+
     button('importDoc','导入文档','layers')+button('new','新建','more','primary')+
     views.filter(v=>v.ns.length).map(v=>button('open:'+v.id,v.label,'grid')).join('')+'</div>';
   const stage=$('#canvas'),lifetime=new AbortController();
   stage.tabIndex=0;canvas=editing;
   canvasEditing({root:stage,stage,studio:editing,graph:()=>({cards:[],bundles:[]}),
     watch:(node,event,fn,opts)=>node.addEventListener(event,fn,{...opts,signal:lifetime.signal})});
   unmount=()=>lifetime.abort();
   dock='tree';syncRail();if(initial)inspect(initial);return;
 }
 const options={view:setView,views,resume,initialMode:resume?.perspective||params.get('perspective')||(view.behavior?'flow':null),selection:()=>selected,groups,pick,reveal:id=>{if(auto)revealTree(id,true);},clear:clearSelection,follows:()=>auto,
   ...editing,current:()=>view,hasLabel,
   mayResize:()=>$('#right').hidden||dock!=='tree',
   treeAt:id=>{pick(id);manualTree();},
   quick:id=>guard(()=>canLeave()&&task('读取可编辑标签…',()=>quickLabel(id))),
   summary:(title,html)=>{if(!canLeave())return;endSide();clearSelection();collapsed=false;syncRail();panel(title,html);},
   ready:async()=>{if(canvas===options){options.loaded=true;if(selected)await options.focus(selected,jump);}}};
 canvas=options;
 unmount=mount($('#canvas').attachShadow({mode:'open'}),pid,view.id,()=>{},options);
 syncRail();
 if(initial)inspect(initial);
}
function tree(filter=''){
 const all=members(),kids=new Map(),represented=new Set();
 const extra=views.filter(v=>views.info.get(v.target)?.type!=='ViewUsage');
 for(const v of views){
   represented.add(v.target);
   for(const n of v.ns){represented.add(n.semantic);for(const p of n.packages)represented.add(p.id);for(const port of n.portIds)represented.add(port);}
   for(const e of v.es)if(!e.visual)represented.add(e.semantic);
 }
 for(const m of all){
   const parent=m.parents.at(-1)?.id||m.docId;
   if(!kids.has(parent))kids.set(parent,[]);
   kids.get(parent).push(m);
 }
 $('.tree').innerHTML='<div class="bar"><strong>模型树</strong><span class="sub">'+all.length+'</span><span class="push"></span><button data-cmd="collapse" aria-label="折叠模型树" title="折叠模型树">'+icon('less')+'</button></div>'+
 '<div class="search">'+icon('zoom')+'<input id="find" type="search" aria-label="查找模型" placeholder="名称、类型或说明"></div><div id="branches"></div>'+
 '<details id="groupBox" hidden open><summary>元素分组</summary><div><div class="cut" id="groupTitle"></div><div id="groupList"></div></div></details>';
 $('#groupList').onclick=e=>{
   const b=e.target.closest('[data-act]');
   if(b)guard(()=>canvas?.action(b.dataset.act));
 };
 $('#branches').addEventListener('error',fallbackIcon,true);
 const entry=(n,depth,flat=false)=>{
   const ch=!flat&&kids.get(n.id),k=n.type;
   const label=typeName(k),description=esc(label===k?k:label+' ('+k+')');
   const aim=represented.has(n.id)&&k!=='ViewUsage'?'<button class="aim" data-cmd="aim:'+esc(n.id)+'" aria-label="在画布定位 '+esc(n.name)+'" title="在画布定位，多个视图时可选择">'+icon('focus',15)+'</button>':'';
   const el='<div class="treeRow"><button data-cmd="select:'+esc(n.id)+'" data-metaclass="'+esc(k)+'" class="treeItem'+(selected===n.id?' active':'')+
     '" aria-description="'+description+'" title="'+description+' · '+esc(n.name)+'">'+treeIcon(k)+'<span class="cut">'+esc(n.name)+'</span></button>'+aim+'</div>';
   if(!ch)return '<div class="leaf">'+el+'</div>';
   return '<details data-key="'+esc(n.id)+'" '+(depth<1?'open':'')+'><summary>'+el+'</summary><div>'+ch.map(k=>entry(k,depth+1)).join('')+'</div></details>';
 };
 function draw(){
   const q=$('#find').value.trim().toLowerCase();
   $('#branches').innerHTML=q?all.filter(i=>(i.name+typeName(i.type)+i.type+i.doc.join('')).toLowerCase().includes(q)).map(i=>entry(i,0,true)).join('')||'无匹配元素':
     views.documents.map(d=>'<details data-key="'+esc(d.id)+'" open><summary title="'+esc(d.name)+'"><span class="cut">'+esc(d.name)+'</span></summary><div>'+(kids.get(d.id)||[]).map(k=>entry(k,0)).join('')+'</div></details>').join('')||'<p>暂无文档</p>';
   if(!q&&extra.length){
     const list=extra.filter(v=>v.behavior);
     if(list.length)$('#branches').insertAdjacentHTML('afterbegin','<details data-key="behavior" open><summary>行为投影 · '+list.length+'</summary><div>'+
       list.map(v=>button('open:'+v.id,v.label.slice(5),'flow','extraView')).join('')+'</div></details>');
     $('#branches').insertAdjacentHTML('beforeend',extra.filter(v=>!v.behavior).map(v=>button('open:'+v.id,v.label,'grid','extraView')).join(''));
   }
   markView();
 }
 $('#find').value=filter;
 $('#find').oninput=()=>{draw();if(!$('#find').value)revealTree(selected);};draw();
}
let sideSubmit=null,sideDirty=false;
function endSide(){
 linkSession?.close();linkSession=null;
 sideSubmit=null;sideDirty=false;propertyCommit=null;
}
function restoreInspector(){
 const id=selected;endSide();syncHistory();
 if(id&&views.info.has(id))inspect(id,false);else clearSelection();
}
function sideForm(title,body,action,submit){
 endSide();
 if(dialog.open)close();
 collapsed=false;syncRail();
 panel(title,'<form id="sideForm" class="form">'+body+
   '<div id="sideProblem" class="error" role="alert"></div><div class="buttons">'+button('sideCancel','取消')+
   '<button type="submit" class="primary">'+esc(action)+'</button></div></form>');
 sideSubmit=submit;sideDirty=false;
 const form=$('#sideForm');
 form.oninput=()=>{sideDirty=true;};
 form.onsubmit=e=>{e.preventDefault();guard(()=>run('sideSave'));};
 form.querySelector('input:not([type=checkbox]),textarea')?.focus();
}
function canLeave(){
 if(!sideDirty)return true;
 notify('请先保存或取消右侧正在编辑的内容。');collapsed=false;syncRail();
 return false;
}
let activeDetails,openingDetails,detailsTab,restoreScroll,propertyCommit,pendingInspector;
function showDetails(item){
 const pending=pendingInspector;
 const host=(pending?.content||document).querySelector('#editableProperties');
 if(!host||$('#right').hidden||host.dataset.opened)return;
 host.dataset.opened='true';
 openingDetails?.close();
 let current,editable;
 function present(){
   if(item.id!==selected)return false;
   if(pending&&pending===pendingInspector){
     pendingInspector=null;
     pending.show();
   }
   return host.isConnected&&!pendingInspector;
 }
 function fail(message){
   if(!present())return;
   host.removeAttribute('aria-busy');
   const error=host.querySelector('.propertyWarning')||document.createElement('div');
   error.className='propertyWarning error';error.textContent=message;
   if(!current)host.replaceChildren();
   host.prepend(error);host.insertAdjacentHTML('beforeend',button('retry','重新读取属性','reset'));
 }
 function render(page){
   if(sideDirty||!current||!present())return;
   host.removeAttribute('aria-busy');
   detailsTab={id:item.id,page};
   renderProperties(host,current,editable,{
     api,resolve:id=>views.info.get(id),activePage:page,onPage:render,
     localChoices:w=>{
       // SysON's transition setter takes ActionUsage. Restrict the local fallback to
       // direct siblings in this state container, never a name or a cross-document match.
       const owner=item.parents.at(-1);
       if(item.type!=='TransitionUsage'||!['StateDefinition','StateUsage','ExhibitStateUsage'].includes(owner?.type)||
          w.reference.manyValued||!w.reference.referenceKind.endsWith('entity=ActionUsage'))return [];
       return members().filter(m=>m.parents.at(-1)===owner&&m.docId===item.docId&&
         ['StateUsage','ExhibitStateUsage','PerformActionUsage','ActionUsage'].includes(m.type));
     },
     changed:flag=>{sideDirty=flag;propertyCommit=flag?()=>host.querySelector('.editControls .primary')?.click():null;},
     save:async(w,value,tab)=>{
       if(operation)return;
       if(activeDetails!==session||!session.current||selected!==item.id)throw Error('属性会话已变化，请取消后重新选择元素。');
       const live=session.current;
       const fresh=live.pages.flatMap(p=>p.groups.flatMap(g=>g.widgets.flatMap(x=>x.children||[x]))).find(x=>x.id===w.id);
       if(JSON.stringify(fresh)!==JSON.stringify(w))throw Error('此属性已发生变化，请取消后核对最新值。');
       await task('正在保存属性…',async()=>{
         const controls=[...host.querySelectorAll('input,textarea,select,button')].filter(el=>!el.disabled);
         controls.forEach(el=>el.disabled=true);
         try{
           await changes.record('修改'+(w.label.startsWith('syson:')?'表达式':w.label),view,
             id=>submitProperty(api,live,w,value,id));
         }finally{controls.forEach(el=>el.disabled=false);}
         detailsTab={id:item.id,page:tab};
         restoreScroll={id:item.id,top:$('#inspector').scrollTop};
         endSide();
         notify('属性已保存');
         host.inert=true;
         try{await reload('graph',item.id,undefined,views);}
         catch(e){
           render(tab);
           notify('属性已保存，画布更新失败，请重新读取项目。'+e.message);
         }finally{host.inert=false;}
       });
     }
   });
   if(restoreScroll?.id===item.id){$('#inspector').scrollTop=restoreScroll.top;if(editable)restoreScroll=null;}
 }
 const reuse=activeDetails?.current?.targetObjectId===item.id;
 const session=reuse?activeDetails:openDetails(api,item.id,receive,fail);
 function receive(form,allowed){
   if(openingDetails===session){
     openingDetails=null;
     activeDetails?.close();activeDetails=session;
   }
   current=form;editable=allowed;
   render(detailsTab?.id===item.id?detailsTab.page:null);
 }
 if(reuse)session.listen(receive,fail);
 else openingDetails=session;
}
async function properties(id){
 if(!views.info.has(id))throw Error('无法定位模型元素，请刷新后重试。');
 collapsed=false;
 if(mode!=='graph')await switchMode('graph',id);
 syncRail();inspect(id,false);
 showDetails(views.info.get(id));
 if(!pendingInspector)$('#inspector').scrollTop=0;
}
function panel(title,html,properties=false){
 const host=$('#inspector');
 openingDetails?.close();openingDetails=null;pendingInspector=null;
 const template=document.createElement('template');
 template.innerHTML=html;
 const content=template.content;
 function show(){
   $('#detailTitle').textContent=title;
   host.replaceChildren(content);host.scrollTop=0;
   host.inert=false;host.removeAttribute('aria-busy');
   host.onclick=e=>{const action=e.target.closest('[data-act]');if(action)canvas?.action(action.dataset.act);};
 }
 // Swap the title, fields and related elements together. Until then the
 // previous selection stays visible but cannot receive edits.
 if(properties&&!$('#right').hidden&&host.querySelector('#editableProperties .propertyTabs')){
   host.inert=true;host.setAttribute('aria-busy','true');
   pendingInspector={content,show};
 }else show();
 return pendingInspector?content:host;
}
function clearSelection(){
 if(sideSubmit||sideDirty)return;
 selected='';revealTree('');
 if(collapsed===null)syncRail();
 panel('属性','<div class="emptyState">'+icon('focus',26)+'<p>在模型树或画布中选择元素或关系，查看属性和上下游。</p></div>');
}
let auto=true,navRequest=0;
const preference='syson-studio/auto-locate';
try{auto=localStorage.getItem(preference)!=='off';}catch{}
function syncFollow(){
 const b=$('[data-cmd="auto"]');
 b.hidden=mode!=='graph';
 b.setAttribute('aria-pressed',auto);
 b.classList.toggle('active',auto);
 b.title=auto?'自动定位已开启，点击关闭树与图之间的自动跳转':'自动定位已关闭，点击开启树与图之间的自动跳转';
}
function markView(){
 for(const b of document.querySelectorAll('#branches [data-metaclass="ViewUsage"], #branches .extraView')){
   const current=b.dataset.cmd==='select:'+view?.target||b.dataset.cmd==='open:'+view?.id;
   b.classList.toggle('currentView',current);
   if(current)b.setAttribute('aria-current','true');
   else b.removeAttribute('aria-current');
 }
}
function groups(v,buttons,label){
 const box=$('#groupBox');
 if(!box)return;
 box.hidden=false;
 box.querySelector('summary').textContent=label;
 $('#groupTitle').textContent=v.label;
 $('#groupTitle').title=v.label;
 $('#groupList').innerHTML=buttons;
 markView();
}
function pick(id,move=false){
 if(!canLeave())return;
 // Canvas clicks update the tree without recentering the canvas under the pointer.
 if(auto&&dock!=='tree'){dock='tree';syncRail();}
 inspect(id,auto);
 return canvas?.focus?.(id,move);
}
function manualTree(){
 if(!selected)return;
 dock='tree';syncRail();
 $('#find').value='';$('#find').oninput();revealTree(selected,true);
}
async function openAt(target,id='',jump=true){
 if(!target)return;
 const token=++navRequest;
 if(mode!=='graph'||!canvas?.loaded||!target.ns.length){
   selected=id;setView(target);return switchMode('graph',id,jump);
 }
 const switched=target!==view;
 if(switched){
   if(!await canvas.open(target)||token!==navRequest)return;
   clearSelection();
 }
 if(!id||target.target===id){
   $('#groupBox').open=true;
   if(id)inspect(id,true);else clearSelection();
   return canvas.focus('',false);
 }
 inspect(id,auto);
 return canvas.focus(id,jump);
}
function appearancesOf(id,manual){
 let list=locations(views,view,id,manual);
 if(!list.length&&isPackage(views.info.get(id)?.type)){
   list=views.filter(v=>v.ns.some(n=>n.packages.some(p=>p.id===id)));
   if(list.includes(view))list=manual?[view,...list.filter(v=>v!==view)]:[view];
 }
 return list;
}
async function locate(id,manual=false){
 const list=appearancesOf(id,manual);
 if(!list.length){
   if(manual)notify('此元素没有单独的图形表示，当前视图保持不变。');
   return canvas?.focus?.(id,false);
 }
 if(list.length===1)return openAt(list[0],id);
 // A missing occurrence in the current diagram must never pick the first view by sort order.
 await canvas?.focus?.(id,false);
 if(mode==='graph'&&selected!==id)return;
 modal('选择定位视图','<p class="sub">'+esc(views.info.get(id)?.name)+' · '+list.length+' 个视图</p>'+
   list.map(v=>button('destination:'+v.id+':'+id,v.label+(v===view?'　· 当前视图':''),v===view?'focus':'grid',v===view?'option active':'option')).join(''));
}
async function select(id,manual=false){
 const m=views.info.get(id);
 if(!m)return;
 if(isPackage(m.type)){
   const folder=[...document.querySelectorAll('#branches summary button')].find(b=>b.dataset.cmd==='select:'+id);
   if(folder)folder.closest('details').open=true;
 }
 inspect(id,auto);
 if(m.type==='ViewUsage'||manual||auto)return locate(id,manual);
 return canvas?.focus?.(id,false);
}
// Trace only explicit links. Part-level candidates do not prove action coverage.
function activityTrace(id,es){
 const others=(key,filter)=>es.flatMap(e=>{
   const n=e.source.semantic===key?e.target:e.target.semantic===key?e.source:null;
   return n&&filter(n,e)?[{n,e}]:[];
 });
 const list=(title,rows,open=false)=>{
   if(!rows.length)return '';
   const distinct=[...new Map(rows.map(r=>[r.e.semantic,r])).values()];
   return '<details '+(open?'open':'')+'><summary>'+title+' · '+distinct.length+'</summary>'+
    distinct.map(({n,e,via})=>'<button class="rel" data-cmd="select:'+esc(n.semantic)+'"><small>'+esc(via||e.label)+'</small>'+esc(n.label)+'</button>').join('')+'</details>';
 };
 const parts=others(id,(n,e)=>n.kind==='PartUsage'&&e.kind==='AllocationUsage'&&e.source.semantic===id);
 const data=others(id,n=>n.role==='data');
 const candidate=others(id,n=>n.role==='req');
 const interfaces=others(id,(_,e)=>e.kind==='InterfaceUsage');
 const associated=[];
 for(const {n} of parts){
   for(const r of others(n.semantic,(k,e)=>k.role==='req'||e.kind==='InterfaceUsage')){
     const dest=r.e.kind==='InterfaceUsage'?interfaces:associated;
     dest.push({...r,via:n.label+' · '+r.e.label});
   }
 }
 const checks=[...candidate,...associated].flatMap(({n})=>views.verification.filter(link=>link.requirement===n.semantic)
   .map(link=>({e:{semantic:link.id},n:{semantic:link.caseId,label:views.info.get(link.caseId).name},via:n.label+' · verify'})));
 return '<h4>动作追溯 · 跨视图</h4>'+
   list('显式分配到的部件',parts,true)+list('关联数据',data,true)+list('直接关联要求',candidate,true)+
   list('涉及接口',interfaces)+list('经分配部件关联的需求',associated)+list('上述需求的原生验证用例',checks)+
   (associated.length?'<p class="sub">依赖仅供追溯。验证用例来自原生验证成员，不代表验证已通过。</p>':'')+
   (!parts.length&&!data.length&&!candidate.length&&!interfaces.length?'<p class="sub">未查到显式分配、数据或要求关联。</p>':'');
}
function inspect(id,move=auto,refresh=false){
 navRequest++;
 const m=views.info.get(id);
 if(!m||!$('#inspector'))return;
 if(!canLeave())return;
 endSide();
 const activity=canvas?.inFlow?.()&&isAction(m.type);
 const changed=selected!==id;
 selected=id;revealTree(id,move);
 if(!refresh&&!changed&&$('#fields'))return;
 if(collapsed===null)syncRail();
 const es=relationRows(),edge=es.find(e=>e.semantic===id);
 const pack=isPackage(m.type);
 const within=n=>n?.packages?.some(f=>f.id===id);
 const related=(e,end)=>pack?(within(e[end])&&!within(e[end==='target'?'source':'target'])):
    e[end]?.semantic===id||(end==='source'?e.sourcePort:e.targetPort)===id;
 const diagrams=appearancesOf(id,true);
 const children=members().filter(n=>n.parents.at(-1)?.id===id);
 const jump=(ref,label)=>ref&&views.info.has(ref)?button('select:'+ref,label,'','ref'):esc(label);
 const endpoint=(n,port,name)=>jump(n.semantic,n.label)+(name?' · '+jump(port,name):'');
 const group=(label,list,render,open=false)=>'<details '+(open?'open':'')+'><summary>'+label+' · '+list.length+'</summary>'+list.map(render).join('')+'</details>';
 const rel=e=>'<button data-cmd="select:'+esc(e.semantic)+'" class="rel"><small>'+esc(e.guard||e.label)+'</small>'+esc(e.source.label)+' → '+esc(e.target.label)+'</button>';
 const verification=views.verification.filter(link=>link.requirement===id||link.caseId===id);
 const info=m.doc.flatMap(s=>s.split('｜')).filter(Boolean);
 const appearances=diagrams.flatMap(v=>v.ns.filter(n=>n.semantic===id));
 const ports=new Map(appearances.flatMap(n=>n.portIds.map((key,i)=>[key,n.ports[i]])));
 const derived=[...view?.ns||[],...view?.es||[]].some(n=>n.semantic===id&&n.derived);
 const isPort=diagrams.some(v=>v.ns.some(n=>n.portIds.includes(id)));
 const scope=panel(edge?'关系属性':'元素属性','<div class="sub">'+esc(typeName(m.type))+' · '+esc(m.type)+'</div>'+
   '<h3>'+esc(m.name)+'</h3>'+
   '<div class="path">'+m.parents.map(n=>jump(n.id,n.name)).join(' / ')+'</div>'+
   '<div class="row wrap">'+button('source:'+id,'SysML 原文','code')+button('reveal','定位到树','focus')+'</div>'+
   '<div id="editableProperties" aria-busy="true"></div>'+
   (diagrams.length?(isPort?'<p class="sub">图上定位到端口所在部件</p>':''):'<p class="sub">此元素未在图上单独表示。</p>')+
   (derived?'<div class="sub">按模型引用投影 · 不写入原生图</div>':'')+
   (m.unnamed?'<div class="sub">模型未声明名称，当前为显示标签</div>':'')+
   (ports.size?'<dl><div class="kv"><dt>图上端口</dt><dd>'+[...ports].map(([key,name])=>jump(key,name)).join('、')+'</dd></div></dl>':'')+
   (edge?.trigger?'<p>触发　'+esc(edge.trigger)+'</p>':'')+
   (edge?.effect?'<p>效果　'+esc(edge.effect)+'</p>':'')+
   (edge?'<dl><div class="kv"><dt>源端</dt><dd>'+endpoint(edge.source,edge.sourcePort,edge.pa)+'</dd></div><div class="kv"><dt>目标端</dt><dd>'+endpoint(edge.target,edge.targetPort,edge.pb)+'</dd></div>'+
     (edge.guard?'<div class="kv"><dt>条件</dt><dd>'+esc(edge.guard)+'</dd></div>':'')+'</dl>':'')+
   (info.length?'<p>'+esc(info[0])+'</p>':'')+
   (activity?activityTrace(id,es):'')+
   (verification.length?group('原生验证关联',verification,link=>{
      const other=link.caseId===id?link.requirement:link.caseId;
      return jump(other,views.info.get(other).name);
   },true):'')+
   (children.length?group('直接成员',children,n=>button('select:'+n.id,typeName(n.type)+' · '+n.name,'cube'),children.length<6):'')+
   '<details id="restFields"><summary>查看 SysML 计算属性</summary><div id="fields"></div></details>'+
   (info.length>1?group('说明与来源',info.slice(1),s=>'<p class="source">'+esc(s)+'</p>'):'')+
   (edge?'':group(pack?'跨包传入（所有视图）':'传入关系',es.filter(e=>related(e,'target')),rel,!pack)+group(pack?'跨包传出（所有视图）':'传出关系',es.filter(e=>related(e,'source')),rel,!pack))+
   group('所在视图',diagrams,v=>button('locate:'+v.id,v.label,'grid'))+
   '<details><summary>更多操作</summary>'+button('newItem:'+id,'添加子元素','more')+button('newView:'+id,'新建视图','grid')+
   (view&&!diagrams.includes(view)?button('drop:'+id,'加入当前图','more'):'')+'</details>',true);
 const host=scope.querySelector('#fields'),refs=views.references;
 scope.querySelector('#restFields').ontoggle=e=>{
   if(!e.target.open||host.dataset.loaded)return;
   host.dataset.loaded='true';
   fields(m.elementId).then(data=>{if(host.isConnected)renderFields(host,data,refs,{esc,button,typeName});})
   .catch(e=>{if(host.isConnected)host.innerHTML='<p class="error">属性读取失败 · '+esc(e.message)+'</p>'+button('retry','重试','reset');});
 };
 showDetails(m);
}
function relations(){
 const rows=relationRows();
 $('#place').innerHTML='<div class="tablearea"><div class="strip"><strong>关系清单</strong><span class="sub">跨视图按模型标识去重</span><div class="push"></div><select id="kind">'+opt('','全部类型')+[...new Set(rows.map(e=>e.kind))].map(k=>opt(k,typeName(k))).join('')+'</select>'+
 '<div>'+input('filter','','查找两端、条件或名称')+'</div><strong id="total"></strong></div><div class="tablebox"><table><thead><tr>'+['源端','关系','目标端','条件','类型','所在视图'].map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody></tbody></table></div></div>';
 function render(){
   const q=$('#filter').value.trim().toLowerCase(),k=$('#kind').value;
   const matches=rows.filter(e=>(!k||k===e.kind)&&[e.source.label,e.label,e.target.label,e.guard].join(' ').toLowerCase().includes(q));
   $('#total').textContent=matches.length+' 条';
   $('tbody').innerHTML=matches.map(e=>'<tr><td>'+button('model:'+e.source.semantic,e.source.label+(e.pa?' · '+e.pa:''))+'</td><td>'+button('model:'+e.semantic,e.label)+'</td><td>'+button('model:'+e.target.semantic,e.target.label+(e.pb?' · '+e.pb:''))+'</td><td>'+esc(e.guard||'—')+'</td><td>'+esc(typeName(e.kind))+'</td><td>'+button('focus:'+e.semantic,e.inViews.length+' 个视图','focus')+'</td></tr>').join('');
 }
 $('#filter').oninput=render;$('#kind').onchange=render;render();
}

const rangeOf=(d,id)=>d.elementRanges.find(r=>r.elementId===id);
const getDoc=id=>views.documents.find(d=>d.id===id)||views.documents[0];
const quote=name=>"'"+name.replace(/\\/g,'\\\\').replace(/'/g,"\\'")+"'";
const pathFor=(item,parent)=>[...item.parents,item].slice(parent.parents.length+1).map(i=>quote(i.name)).join('::');
function append(d,id,content){
 const range=rangeOf(d,id);
 if(!range)throw Error('此元素没有可编辑的文本范围，请打开 SysML 核对。');
 const segment=d.text.slice(range.start,range.end);
 const close=segment.lastIndexOf('}'),semi=segment.lastIndexOf(';');
 if(close<0&&semi<0)throw Error('此元素没有可写入的定义体');
 const idx=range.start+Math.max(close,semi);
 return d.text.slice(0,idx)+(semi>close?' {':'')+'\n    '+content+'\n'+(semi>close?'}':'')+d.text.slice(idx+(semi>close?1:0));
}
let retainedDiagram;
const changes=changeHistory(api,syncHistory);
function syncHistory(){
 if(!sideSubmit&&!changes.peek('undo')&&!changes.peek('redo')){
   retainedDiagram?.close();retainedDiagram=null;
 }
 for(const action of ['undo','redo']){
   const btn=$('[data-cmd="'+action+'"]');
   if(!btn)continue;
   const entry=changes.peek(action);
   btn.disabled=!entry||operation;
   btn.title=(action==='undo'?'撤销':'重做')+(entry?' · '+entry.label:'')+(action==='undo'?' (Ctrl+Z)':' (Ctrl+Y)');
 }
}
async function replay(action){
 const entry=changes.peek(action);
 if(!entry)return;
 if(dirty||sideDirty)throw Error('请先保存或取消正在编辑的内容。');
 const target=views.find(v=>v.id===entry.viewId);
 if(target&&!target.virtual)await withDiagram(target,()=>changes.replay(action));
 else await changes.replay(action);
 endSide();
 await reload();
 notify((action==='undo'?'已撤销':'已重做')+' · '+entry.label);
}
window.addEventListener('pagehide',()=>{openingDetails?.close();activeDetails?.close();changes.disconnect();});

function nativeItem(id){
 return view&&!view.virtual&&[...view.ns,...view.es].some(n=>n.semantic===id&&!n.external&&!n.derived&&!n.visual&&!n.projected);
}
async function deletion(id,model){
 const obj=views.info.get(id),target=view;
 if(!obj||!nativeItem(id))throw Error('请在包含该元素的原生视图中操作。');
 const label=(model?'从模型中删除':'从当前视图移除')+'「'+obj.name+'」';
 const apply=async()=>{
   if(target!==view)throw Error('视图已切换，请重新选择。');
   await currentDiagram(live=>changes.record(label,target,key=>removeElement(api,target,live,id,model,key)));
   close();endSide();selected='';
   await reload();
   notify('已'+label+(model?'':'，模型元素已保留'));
 };
 if(!model)return task('正在从当前视图移除…',apply);
 const descendants=members().filter(m=>m.parents.some(p=>p.id===id));
 const ids=new Set([id,...descendants.map(m=>m.id)]);
 const affected=views.filter(v=>!v.virtual&&[...v.ns,...v.es].some(n=>ids.has(n.semantic)));
 const relations=relationRows().filter(e=>[e.source?.semantic,e.target?.semantic,e.sourcePort,e.targetPort].some(x=>ids.has(x)));
 modal('从模型中删除？','<h3>'+esc(obj.name)+'</h3><p class="path">'+esc([...obj.parents.map(p=>p.name),typeName(obj.type)].join(' / '))+
   '</p><p>将删除模型定义及其下级内容，所有引用该元素的视图都会受影响。</p><p>当前索引可见 '+descendants.length+' 个下级元素、'+relations.length+' 条关联关系、'+affected.length+' 个原生视图。</p>'+
   '<p class="sub">'+affected.map(v=>esc(v.label)).join('、')+'</p><p>仅想整理画布时，请取消并选择“从当前视图移除”。</p>','从模型中删除',apply);
 dialog.classList.add('danger');
}
function currentDiagram(cb,hold=false){return withDiagram(view,cb,hold);}
async function withDiagram(target,cb,hold=false){
 if(!target||target.virtual)throw Error('请先选择视图');
 if(retainedDiagram?.viewId===target.id&&retainedDiagram.current)return cb(retainedDiagram.current);
 const session=openDiagram(api,target);
 try{return await cb(await session.ready);}
 finally{
   // Sirius completes editingContextEvent shortly after the last representation closes.
   // Keep one diagram during label editing and while undo/redo is possible.
   if(session.active&&(hold||changes.peek('undo')||changes.peek('redo'))){
     retainedDiagram?.close();retainedDiagram=session;
   }else session.close();
 }
}
async function saved(d,next,focus='',message='SysON 已保存'){
 if(next===d.text){close();return;}
 await changes.record(sideSubmit?$('#detailTitle').textContent:'编辑 SysML',view,id=>api.save(d,next,id));
 dirty=false;endSide();close();
 if(view&&!view.virtual)try{await currentDiagram(()=>{});}catch(error){message+='。视图刷新失败，请重新打开视图。';}
 await reload(mode==='text'?'text':mode,focus);
 notify(message);
}
async function openText(id){
 const doc=getDoc(views.info.get(id)?.docId||id);
 if(!doc){$('#place').innerHTML='<div class="loading">这个项目还没有文档。'+button('newDoc','新建文档','more')+button('importDoc','导入模型','layers')+'</div>';return;}
 const entry=views.info.get(id)||members().find(i=>i.docId===doc.id);
 $('#place').innerHTML='<div class="loading">正在打开 SysML v2 文档…</div>';
 const d=await api.text(entry?.id||doc.id);
 if(mode!=='text')return;
 draft=d;
 $('#place').innerHTML='<div id="code"><div class="strip"><select id="docs" aria-label="文档">'+views.documents.map(i=>opt(i.id,i.name,doc.id===i.id)).join('')+'</select>'+
 '<span class="sub" id="dirty">'+(d.readOnly?'只读':'已同步')+'</span><span class="push"></span>'+button('downloadText','下载')+button('validate','校验','check')+button('save','保存','pen','primary')+
 '</div><textarea aria-label="SysML v2 源文档" spellcheck="false" wrap="off" id="draft"></textarea><div id="diagnostics"></div></div>';
 const edit=$('#draft');edit.value=d.text;edit.readOnly=d.readOnly||!d.snapshotId;
 const status=()=>{dirty=edit.value!==d.text;$('#dirty').textContent=edit.readOnly?'只读':dirty?'未保存':'已同步';$('[data-cmd="save"]').disabled=!dirty||edit.readOnly;$('#diagnostics').textContent=dirty?'修改后请校验，再保存到 SysON。':d.syntaxErrors.join('\n')||'SysML v2　·　'+d.elementRanges.length+' 个可定位范围';};
 edit.oninput=status;status();
 $('#docs').onchange=e=>{const target=e.target.value;e.target.value=doc.id;guard(()=>switchMode('text',target));};
 const range=rangeOf(d,id);
 if(range){
   edit.focus();edit.setSelectionRange(range.start,range.end);
   edit.scrollTop=Math.max(0,(d.text.slice(0,range.start).split('\n').length-4)*23);
 }
}
function hasLabel(id){
 const inView=view?.ns.find(n=>n.semantic===id);
 return !!inView&&!inView.external&&!inView.derived&&!view.virtual;
}
const labelQuery=id=>'initialDirectEditElementLabel(labelId:'+JSON.stringify(id)+')';
async function readLabel(id){
 if(!hasLabel(id))return;
 const diagram=view;
 return currentDiagram(async live=>{
   const labelId=live.nodes.find(n=>n.targetObjectId===id)?.insideLabel?.id;
   if(!labelId)return;
   const value=(await diagramInfo(api,diagram,labelQuery(labelId))).initialDirectEditElementLabel;
   if(value)return {labelId,value,diagram};
 },true);
}
async function saveLabel(id,editLabel,label){
 if(view!==editLabel.diagram)throw Error('当前视图已切换，请重新编辑。');
 await currentDiagram(async live=>{
   const labelId=live.nodes.find(n=>n.targetObjectId===id)?.insideLabel?.id;
   if(labelId!==editLabel.labelId)throw Error('图上元素已变化，请刷新后重试。');
   const fresh=await diagramInfo(api,view,labelQuery(labelId));
   if(fresh.initialDirectEditElementLabel!==editLabel.value)throw Error('标签已在其他窗口变化，请重新打开。');
   await changes.record('编辑标签',view,key=>api.edit('editLabel',{id:key,representationId:view.id,labelId,newText:label},'... on EditLabelSuccessPayload{messages{level body}}'));
 });
 endSide();close();await reload(mode,id,undefined,views);notify('标签已保存并重新读取');
}
async function quickLabel(id){
 const edit=await readLabel(id);
 if(!edit)return properties(id);
 selected=id;revealTree(id,false);
 sideForm('编辑标签',input('labelEdit',edit.value)+'<p class="sub">保留类型和修饰符。按 Enter 保存，Esc 取消。</p>','保存到模型',async()=>{
   const label=required('labelEdit');
   if(label===edit.value){restoreInspector();return;}
   await saveLabel(id,edit,label);
 });
 const field=$('#labelEdit');
 field.setAttribute('aria-label','图上标签');
 field.focus();
 const item=views.info.get(id);
 const index=item.unnamed?-1:edit.value.indexOf(item.name);
 if(index>=0)field.setSelectionRange(index,index+item.name.length);
 else field.select();
}
function newDocument(){
 modal('新建 SysML 文档','<label>文档名</label>'+input('value','','子系统模型')+'<label>顶层包名称</label>'+input('pkg','','系统架构'),'创建',async()=>{
   const name=required().replace(/\.sysml$/i,''),pkg=required('pkg');
   if(/[\\/:*?"<>|]/.test(name))throw Error('文件名含特殊字符');
   const file=new File(['package '+quote(pkg)+' {\n}\n'],name+'.sysml',{type:'application/octet-stream'});
   const res=await api.edit('uploadDocument',{file:null,readOnly:false},'... on UploadDocumentSuccessPayload{report}',file);
   close();await reload('tree');notify(res.report||'文档已创建');
 });
}
function viewOwner(){
 const target=views.info.get(view?.target);
 if(target&&target.type!=='ViewUsage')return target;
 return target?.parents.at(-1)||members().find(n=>isPackage(n.type)&&!n.parents.length);
}
const targetsByView=new WeakMap();
function linkOptions(){
 if(!view)return {items:new Map(),native:new Set()};
 if(!targetsByView.has(view))targetsByView.set(view,linkTargets(view,views.info));
 return targetsByView.get(view);
}
let linkSession;
function connectElements(from,to){
 const target=view;
 const {items,native}=linkOptions();
 const graphical=(a,b)=>native.has(a.id)&&native.has(b.id);
 if(items.size<2)throw Error('请先在当前视图中显示两个可用的模型元素。');
 const initial=from||items.get(selected)||items.values().next().value;
 const other=to||[...items.values()].find(m=>m!==initial);
 if(!items.has(initial.id)||!items.has(other.id))throw Error('请在同一视图选择两个可用的模型元素。');
 const endpoints=(id,label,item)=>'<label for="'+id+'">'+label+'</label><select id="'+id+'">'+[...items.values()].map(m=>
   opt(m.id,m.name+' · '+typeName(m.type)+' / '+(m.parents.at(-1)?.name||''),m===item)).join('')+'</select>';
 let sequence=0,tools=[],session,pair;
 const draftSource=formDraft(api);
 const source=()=>items.get($('#from').value),destination=()=>items.get($('#to').value);
 sideForm('建立关系',endpoints('from','源端',initial)+button('swap','交换方向','reset')+endpoints('to','目标端',other)+
   '<label for="linkType">关系类型</label><select id="linkType"></select><p class="sub" id="linkHint"></p>'+
   '<div id="relationName" hidden><label for="value">关系名称</label>'+input('value')+'</div>',
   '创建关系',async()=>{
     const a=source(),b=destination(),tool=tools.find(t=>t.id===$('#linkType').value);
     if(!tool||view!==target||pair?.[0]!==a||pair?.[1]!==b)throw Error('请重新选择端点和关系类型。');
     if(!graphical(a,b)){
       const parent=tool.parent,name=required();
       if(!projectedTools(a,b).some(t=>t.id===tool.id&&t.parent===parent))throw Error('端点或关系已变化，请重新选择。');
       const path=m=>m===parent?quote(m.name):pathFor(m,parent);
       if(/[\r\n]/.test(name)||members().some(m=>m.parents.at(-1)===parent&&m.name===name))throw Error('请填写未被使用的单行名称');
       const content=[tool.id,quote(name),tool.join,path(a),tool.join==='first'?'then':'to',path(b)].join(' ')+';';
       const d=await draftSource.take(parent);
       return saved(d,append(d,parent.id,content),'','已创建 '+name);
     }
     if(!session.active){session.close();session=linkSession=null;throw Error('图形会话已断开，请重新选择端点。');}
     const latest=await connectorTools(api,target,session.current,a,b);
     const current=latest.find(t=>t.id===tool.id&&t.a===tool.a&&t.b===tool.b);
     if(!current)throw Error('端点或可用关系已改变，请重新选择。');
     let focus;
     await changes.record(tool.label,target,async id=>{focus=await invokeConnector(api,target,current,id);});
     retainedDiagram?.close();retainedDiagram=session;linkSession=null;
     const previous=views.info;
     endSide();
     await reload('graph');
     if(!focus||!views.info.has(focus)||previous.has(focus))focus=view?.es.find(e=>!previous.has(e.semantic)&&views.info.has(e.semantic))?.semantic;
     if(focus&&views.info.has(focus)){collapsed=false;syncRail();inspect(focus,false);}
     notify('已创建关系 · '+tool.label.replace(/^新建\s*/,''));
   });
 const form=$('#sideForm'),type=$('#linkType'),hint=$('#linkHint'),submit=form.querySelector('[type=submit]');
 async function update(){
   const token=++sequence,a=source(),b=destination();
   tools=[];pair=null;type.disabled=submit.disabled=true;hint.textContent='';
   $('#relationName').hidden=true;
   type.replaceChildren(new Option('正在匹配关系…',''));
   try{
     if(a===b)throw Error('请选择不同端点。');
     let list;
     const useDiagram=graphical(a,b);
     if(useDiagram){
       if(!session){session=openDiagram(api,target);linkSession=session;}
       const diagram=session.current||await session.ready;
       list=await connectorTools(api,target,diagram,a,b);
     }else list=projectedTools(a,b);
     if(token!==sequence||!form.isConnected)return;
     tools=list;pair=[a,b];
     $('#relationName').hidden=useDiagram||!list.length;
     type.replaceChildren(new Option(list.length?'请选择关系 · '+list.length:'无可用关系',''));
     for(const t of list){
       const option=new Option(t.label.replace(/^新建\s*/,'')+(t.dialogDescriptionId?' · 需原版向导':''),t.id);
       option.disabled=!!t.dialogDescriptionId;type.add(option);
     }
     type.disabled=!list.length;
     hint.textContent=useDiagram?(list.length?'由 SysON 根据两个端点和方向提供。创建后可在右栏修改名称及属性。':'此方向没有可用的连线工具，请调整端点或交换方向。'):
       list.length?'端点含包层级或生成视图中的投影。关系将通过 SysML 校验后写入模型。':'投影连线需要同一文档内具名、可引用的端点和共同的所属包。';
   }catch(e){
     if(token!==sequence||!form.isConnected)return;
     if(session&&!session.active){session.close();session=linkSession=null;}
     type.replaceChildren(new Option('无可用关系',''));hint.textContent=e.message;
   }
 }
 type.onchange=()=>{
   submit.disabled=!type.value;
   const parent=tools.find(t=>t.id===type.value)?.parent;
   if(parent)draftSource.prepare(getDoc(parent.docId));
 };
 $('#from').onchange=$('#to').onchange=update;
 form.querySelector('[data-cmd=swap]').onclick=e=>{
   e.stopPropagation();
   const a=$('#from'),b=$('#to');[a.value,b.value]=[b.value,a.value];update();
 };
 update();
}
const creationCache=new WeakMap();
async function creationMenu(parentId,nodeId){
 const target=view,root=viewOwner(),owner=parentId?views.info.get(parentId):root;
 if(!owner){
   if(parentId)throw Error('所选元素已变化，请重新选择');
   return {groups:[]};
 }
 const nodes=target?.ns.filter(n=>n.semantic===owner.id&&!n.external&&!n.derived)||[];
 const node=nodes.find(n=>n.id===nodeId)||(nodes.length===1?nodes[0]:null);
 const palette=target&&!target.virtual&&(owner===root||node);
 const key=JSON.stringify([target?.id,owner.id,node?.id]);
 if(!creationCache.has(views))creationCache.set(views,new Map());
 const cache=creationCache.get(views);
 if(cache.has(key))return cache.get(key);
 const fetchMenu=async()=>{
   const [kids,tools]=await Promise.allSettled([
     childDescriptions(api,owner.id),
     palette?withDiagram(target,live=>diagramCreations(api,target,live,node?.id)):[]]);
   if(kids.status==='rejected'&&!tools.value?.length)throw kids.reason;
   const warning=kids.reason?'模型类型暂不可用，仅显示画布工具。':tools.reason?'画布工具暂不可用，仅显示模型类型。':'';
   if(warning)cache.delete(key);
   return {owner,target,node:node?.id,groups:groupChoices(owner,kids.value||[],tools.value||[]),warning};
 };
 const result=fetchMenu().catch(err=>{cache.delete(key);throw err;});
 cache.set(key,result);
 return result;
}
async function newItem(parentId,options={}){
 const data=options.data||await creationMenu(parentId);
 if(!data.owner)return newDocument();
 if(data.target!==view||views.info.get(data.owner.id)!==data.owner||!canLeave())return;
 const parentSelect='<label for="owner">所属包或元素</label><select id="owner">'+members().map(m=>opt(m.id,[...m.parents,m].map(p=>p.name).join(' / '),m.id===data.owner.id)).join('')+'</select>';
 let current,choices,revision=0;
 const draftSource=formDraft(api);
 sideForm('创建模型元素',parentSelect+'<label for="type">类型</label><select id="type"></select>'+
   '<div id="namedFields"><label for="value">名称</label>'+input('value')+'<label for="description">说明（可选）</label><textarea id="description"></textarea></div>'+
   '<label id="alsoLabel"><input type="checkbox" id="also" style="width:auto"> 同时加入当前视图</label><p class="sub" id="createHint"></p>'+
   '<a class="btn" id="originalTool" href="'+nativeUrl(view)+'" target="_blank" rel="noopener">在原版 SysON 中打开当前图 ↗</a>',
   '创建并保存',async()=>{
     const choice=choices.get(select.value),parent=current?.owner;
     if(!choice||choice.external||!parent||owner.value!==parent.id||current.target!==view||views.info.get(parent.id)!==parent)
       throw Error('请重新选择所属元素和类型');
     if(!allowsOwner(parent,choice.type))throw Error('当前所属元素不满足该类型的归属约束');
     const type=declaration(parent,choice);
     const onDiagram=!choice.child||also.checked;
     const target=view,node=current.node;
     owner.disabled=select.disabled=also.disabled=true;
     try{
       if(choice.child&&!(await childDescriptions(api,parent.id)).some(x=>x.id===choice.child.id))throw Error('类型已不可用，请重新打开菜单');
       if(type){
         const name=required(),build=namedChange(parent,type,name,onDiagram);
         const d=await draftSource.take(parent);
         return await saved(d,build(d),'','已创建 '+name);
       }
       let focus;
       const save=async live=>{
         let tool;
         if(onDiagram){
           tool=(await diagramCreations(api,target,live,node)).find(t=>t.id===choice.tool.id&&t.target===choice.tool.target);
           if(!tool||tool.dialogDescriptionId)throw Error('画布工具已变化，请重新打开菜单');
         }
         await changes.record('新建 '+choice.label,target,async id=>{
           focus=tool?await createOnDiagram(api,target,tool,id):await createChild(api,parent,choice,id);
         });
       };
       if(target&&!target.virtual)await withDiagram(target,save);
       else await save();
       if(focus)created.add(focus);
       endSide();await reload('graph',focus);
       if(views.info.has(focus))revealTree(focus,true);
       notify('已创建 '+choice.label);
     }finally{
       owner.disabled=select.disabled=also.disabled=false;
     }
   });
 const form=$('#sideForm'),owner=$('#owner'),select=$('#type'),also=$('#also'),submit=form.querySelector('[type=submit]');
 function update(){
   const choice=choices.get(select.value),parent=current.owner;
   const type=declaration(parent,choice);
   const usage=views.info.get(view?.target),holder=usage?.parents.at(-1);
   const available=choice?.child&&(type?usage?.type==='ViewUsage'&&holder?.type==='Package'&&[...parent.parents,parent].includes(holder):choice.tool&&!choice.tool.dialogDescriptionId);
   $('#namedFields').hidden=!type;
   if(type)draftSource.prepare(getDoc(parent.docId));
   $('#alsoLabel').hidden=!available;
   also.checked=!!(options.canvas&&available);
   $('#originalTool').hidden=!choice?.tool?.dialogDescriptionId;
   submit.disabled=!choice||choice.external;
   $('#createHint').textContent=!choice?'此元素没有可创建的子元素。':
     choice.external?'这个操作需要原版对话框。请在原版中选中相同元素，再选择「'+choice.label+'」。':
     choice.tool?.dialogDescriptionId?'此处按默认值在模型中创建。如需在画布上指定引用，请使用原版对话框。':
     type?'名称和说明将通过 SysON 文本校验后写入模型。':
     !choice.child?'使用当前画布的原生工具创建，随后可在右侧编辑属性。':
     available?'按 SysON 默认值创建，随后可在右侧编辑属性。':'在模型中创建，随后可在右侧编辑属性。';
 }
 function fill(menu,key){
   current=menu;
   choices=new Map(menu.groups.flatMap(g=>g.list.map(x=>[x.key,x])));
   select.innerHTML=menu.groups.map(g=>'<optgroup label="'+esc(g.label)+'">'+g.list.map(x=>opt(x.key,x.label+(x.external?' · 原版 ↗':''),x.key===key)).join('')+'</optgroup>').join('');
   select.disabled=!choices.size;
   $('#sideProblem').textContent=menu.warning;
   update();
 }
 owner.onchange=async()=>{
   const rev=++revision,key=select.value;
   current=null;submit.disabled=select.disabled=true;
   select.replaceChildren();$('#sideProblem').textContent='';
   for(const id of ['namedFields','alsoLabel','originalTool','createHint'])$('#'+id).hidden=true;
   try{
     const menu=await creationMenu(owner.value);
     if(!form.isConnected||rev!==revision)return;
     $('#createHint').hidden=false;fill(menu,key);
   }catch(e){if(form.isConnected&&rev===revision)$('#sideProblem').textContent=e.message;}
 };
 form.addEventListener('input',()=>draftSource.preview(d=>{
   if(!form.isConnected||!current||operation||$('#namedFields').hidden)return;
   const choice=choices.get(select.value),parent=current.owner;
   const type=declaration(parent,choice);
   if(type&&parent.docId===d.documentId)return namedChange(parent,type,required(),also.checked)(d);
 }));
 select.onchange=update;fill(data,options.key);
 if($('#namedFields').hidden)select.focus();
}
function namedChange(parent,type,name,also){
 if(/[\r\n]/.test(name))throw Error('名称不能换行');
 if(members().some(n=>n.parents.at(-1)?.id===parent.id&&n.name===name))throw Error('此位置已有同名元素');
 let content=type+' '+quote(name);
 {
   const desc=$('#description').value.trim();
   if(desc.includes('*/'))throw Error('说明不能包含注释结束符');
   content+=desc?' { doc /* '+desc+' */ }':';';
 }
 return d=>{
   let next=append(d,parent.id,content);
   if(also){
     const target=views.info.get(view.target),holder=target.parents.at(-1);
     if(!holder||holder.docId!==parent.docId||![...parent.parents,parent].includes(holder))throw Error('当前视图不在同一个上级包内，请单独创建元素。');
     const statement='expose '+[pathFor(parent,holder),quote(name)].filter(Boolean).join('::')+';';
     const pr=rangeOf(d,parent.id),vr=rangeOf(d,target.id);
     if(!vr)throw Error('视图文本范围缺失');
     // Insert from right to left to preserve original text offsets.
     if(pr.end>vr.end)next=append({...d,text:next},target.id,statement);
     else next=append({...d,text:append(d,target.id,statement)},parent.id,content);
   }
   return next;
 };
}
async function expose(id){
 const target=views.info.get(view?.target),m=views.info.get(id),holder=target?.parents.at(-1);
 if(target?.type!=='ViewUsage'||!holder||!m?.parents.includes(holder))throw Error('当前图没有同包的视图用法，请在 SysML 中显式添加 expose。');
 const content='expose '+pathFor(m,holder)+';';
 const draftSource=formDraft(api);
 draftSource.prepare(getDoc(m.docId));
 modal('加入当前视图','<h3>'+esc(view.label)+'</h3><p>'+esc(content)+'</p>','写入视图',async()=>{
   const d=await draftSource.take(m);
   await saved(d,append(d,target.id,content),id,'已保存视图引用');
 });
 const form=dialog.firstElementChild;
 draftSource.preview(d=>form.isConnected&&append(d,target.id,content));
}
async function newView(id){
 const choices=(await api.query('representationDescriptions(objectId:'+JSON.stringify(id)+'){edges{node{id label defaultName}}}')).representationDescriptions.edges.map(e=>e.node).filter(n=>n.id!=='syson-textual-view'&&/view|视图/i.test(n.label));
 if(!choices.length)throw Error('此元素不支持新视图，请选择包或视图用法。');
 modal('创建原生视图','<label>视图类型</label><select id="desc">'+choices.map(d=>opt(d.id,d.label,d.label==='General View')).join('')+'</select><label>名称</label>'+input('value',views.info.get(id).name+' 视图'),'创建',async()=>{
   const result=await api.edit('createRepresentation',{representationDescriptionId:required('desc'),objectId:id,representationName:required()},'... on CreateRepresentationSuccessPayload{representation{id label}}');
   close();setView(result.representation);await currentDiagram(()=>{});await reload('graph');
 });
}

async function guard(fn){try{await fn();}catch(e){cmdError(e);}}
async function run(cmd){
 const [a,id,ref]=cmd.split(':');
 if(operation)return;
 if(a==='sideCancel'){restoreInspector();return;}
 if(a==='sideSave'&&sideSubmit)return task('正在提交…',async()=>{
   const problem=$('#sideProblem');problem.textContent='';
   try{await sideSubmit();}
   catch(err){
     if(!problem.isConnected)throw err;
     problem.textContent=err.message;
     const host=$('#inspector');
     const bottom=problem.getBoundingClientRect().bottom;
     const limit=host.getBoundingClientRect().bottom-$('#sideForm .buttons').offsetHeight;
     if(bottom>limit)host.scrollTop+=bottom-limit+6;
   }
 });

 if(!['toggle','auto','cancel','submit'].includes(a)&&!canLeave())return;
 if(a==='undo'||a==='redo')return task(a==='undo'?'正在撤销…':'正在重做…',()=>replay(a));
 if(a==='remove'||a==='delete')return deletion(id,a==='delete');
 if(a==='cancel'){if(!modalDirty||confirm('放弃未提交的改动？'))close();return;}
 if(a==='submit')return task('正在提交…',()=>submitter());
 if(a==='save'||a==='validate'){
   if(!draft)return;
   const d=draft,txt=$('#draft').value;
   const status=$('#diagnostics');
   if(a==='save'&&!confirm('将当前文档的修改保存到 SysON？这会更新引用该文档的模型。'))return;
   return task('正在校验文档…',async()=>{
     try{
       if(a==='save')return await saved(d,txt);
       const errors=await api.validate(d,txt);if(!errors)throw Error('未收到验证结果');
       status.textContent=errors.join('\n')||'校验通过，尚未写入。';
     }catch(e){status.textContent=e.message;throw e;}
   });
 }
 if(a==='downloadText'){downloadText(getDoc(draft.documentId).name,$('#draft').value);return;}
 if(a==='export'){download('/api/projects/'+(id||pid),'SysON-'+(id||pid)+'.zip');close();return;}
 if(a==='mode'){
   if(mode==='graph'&&id==='tree'){
     dock=dock===id?'':id;syncRail();if(dock)revealTree(selected);return;
   }
   if(mode===id)return;
   return task('正在切换…',()=>switchMode(id,selected));
 }
 if(a==='toggle'){
   collapsed=!$('#right').hidden;syncRail();
   if(!collapsed&&selected&&$('#editableProperties'))showDetails(views.info.get(selected));
   return;
 }
 if(a==='auto'){
   auto=!auto;
   try{localStorage.setItem(preference,auto?'on':'off');}catch{}
   syncFollow();notify(auto?'自动定位已开启':'自动定位已关闭，可点树行旁的准星手动定位',2200);return;
 }
 if(a==='reveal')return manualTree();
 if(a==='aim')return select(id,true);
 if(a==='destination'){close();return openAt(views.find(v=>v.id===id),ref);}
 if(a==='open'){
   const target=views.find(v=>v.id===id);
   await openAt(target);
   if(view===target&&target?.behavior&&canvas&&!canvas.inFlow?.())await canvas.action('mode:flow');
   return;
 }
 if(a==='collapse'){for(const d of document.querySelectorAll('#branches details details'))d.open=false;return;}
 if(a==='select')return select(id);
 if(a==='retry'){activeDetails?.close();const target=selected;selected='';inspect(target);return;}
 if(dirty)throw Error('请先保存文档，或切换页面放弃修改。');
 if(a==='menu'){
   modal('项目管理','<h3>'+esc(project.name)+'</h3>'+button('renameProject:'+pid,'修改名称','pen','option')+
    button('copy:'+pid,'创建项目副本','layers','option')+button('export:'+pid,'导出项目 ZIP','cube','option')+
    button('importDoc','导入 SysML 文档','more','option')+button('refresh','重新读取项目','reset','option')+
    '<hr><a class="btn" href="'+nativeUrl(view)+'">打开原生 SysON 编辑器 ↗</a>');return;
 }
 if(a==='new'){
   if(mode!=='graph')await switchMode('graph');
   canvas?.showNew($('[data-cmd=new]'));return;
 }
 if(['copy','create','importZip','importDoc','renameProject'].includes(a))return projectForm(a,id);
 if(a==='newDoc')return newDocument();
 if(a==='newItem'||a==='relation'){
   if(mode!=='graph')await switchMode('graph');
   return a==='relation'?connectElements():newItem(id||selected);
 }
 if(a==='newView'){
   if(!id){
     const targets=members().filter(n=>n.type==='Package'||n.type==='ViewUsage');
     if(!targets.length)throw Error('请先创建包或视图用法');
     modal('选择视图主体',targets.map(n=>button('newView:'+n.id,n.name,'grid','option')).join(''));return;
   }
   close();return task('读取可用视图…',()=>newView(id));
 }
 if(a==='drop')return expose(id);
 if(a==='prop')return properties(id);
 if(a==='locate')return openAt(views.find(v=>v.id===id),selected);
 if(a==='focus')return locate(id,true);
 if(a==='refresh'){close();return task('重新读取模型…',()=>reload());}
 if(a==='source'||a==='model'){
   if(modalDirty&&!confirm('放弃未提交的改动？'))return;
   close();return task('正在定位…',()=>switchMode(a==='source'?'text':'tree',id));
 }
}
document.addEventListener('click',e=>{const key=e.target.closest('[data-cmd]')?.dataset.cmd;if(key)guard(()=>run(key));});
window.addEventListener('beforeunload',e=>{if(dirty||modalDirty||sideDirty){e.preventDefault();e.returnValue=true;}});
document.addEventListener('keydown',e=>{
 if(!pid||dialog.open||e.defaultPrevented||e.isComposing)return;
 if(e.key==='Escape'&&sideSubmit){e.preventDefault();guard(()=>run('sideCancel'));return;}
 if(!e.ctrlKey&&!e.metaKey)return;
 const k=e.key.toLowerCase();
 if(k==='s'&&(sideSubmit||sideDirty)){e.preventDefault();if(sideSubmit)guard(()=>run('sideSave'));else propertyCommit?.();return;}
 if(e.composedPath()[0]?.closest?.('input,textarea,select,[contenteditable]'))return;
 if(k==='z'||k==='y'){
   e.preventDefault();const action=k==='y'||e.shiftKey?'redo':'undo';
   if(changes.peek(action))guard(()=>run(action));
 }
});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&mode==='text'){e.preventDefault();if(dirty&&!dialog.open)guard(()=>run('save'));}});
async function init(){
 if(!pid)return home();
 await task('正在读取项目…',async()=>{
   const [meta,initialViews]=await Promise.all([api.open(pid),loadProject(pid,undefined,true,waiting)]);
   project=meta;
   workspace();
   await reload('graph','',initialViews);
   // Warm the context after first paint. Only editing needs a live server session.
   if(document.visibilityState==='visible')changes.prepare().catch(()=>{});
 });
}
init().catch(e=>{app.innerHTML='<header>'+logo+'<span class="push"></span>'+nativeLink+'</header><div class="loading">'+esc(e.message)+'<p><a class="btn" href="./studio.html">返回项目库</a></p></div>';});
