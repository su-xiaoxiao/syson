// SPDX-License-Identifier: EPL-2.0
// Keep presentation IDs local to the canvas. Only semantic IDs cross into the editor.
import {filterChoices} from './creation.js?v=6.10';
import {icon} from './icons.js';

export function canvasEditing({root,stage,studio,watch,graph,action,inspectCard,inspectEdge}){
 let menu,origin,source,sub,trigger,drag,closeGroup;
 function hideTypes(){
   sub?.remove();sub=null;closeGroup=null;
   trigger?.setAttribute('aria-expanded','false');trigger=null;
 }
 function dismiss(restore=false){
   hideTypes();menu?.remove();menu=null;
   if(restore)origin?.focus({preventScroll:true});
   origin=null;
 }
 const prompt=document.createElement('button');
 prompt.className='connectPrompt';prompt.hidden=true;
 if(action)stage.after(prompt);
 function cancel(){
   drag?.line.remove();drag?.over?.classList.remove('connectTo');drag=null;
   dismiss();source=null;prompt.hidden=true;
   stage.classList.remove('connecting');
   stage.querySelector('.connectFrom')?.classList.remove('connectFrom');
 }
 function start(item,el){
   cancel();source=item;
   prompt.textContent='从「'+item.name+'」连出 · 点击目标元素，Esc 取消';
   prompt.title='取消建立关系';
   prompt.hidden=false;stage.classList.add('connecting');el.classList.add('connectFrom');
 }
 watch(prompt,'click',cancel);
 const cardOf=el=>graph()?.cards.find(c=>c.id===el?.dataset.card);
 const member=c=>!c?.fold&&c?.nodes.length===1&&!c.nodes[0].external?studio.views.info.get(c.nodes[0].semantic):null;
 const endpoint=m=>m&&studio.linkable(m.id);
 const element='[data-card],[data-frame]';
 function modelItem(el,c=cardOf(el)){
   const folder=el?.dataset.frame||c?.folder?.id;
   return folder?studio.views.info.get(folder):member(c);
 }
 function handles(){
   const cards=new Map(graph().cards.map(c=>[c.id,c]));
   for(const el of stage.querySelectorAll(element)){
     const item=modelItem(el,cards.get(el.dataset.card));
     if(!endpoint(item))continue;
     const handle=document.createElement('button');
     handle.className='linkHandle';handle.type='button';handle.innerHTML=icon('arrow',14);
     handle.title='拖到目标元素建立关系，也可点击后选择目标';
     handle.setAttribute('aria-label','从 '+item.name+' 连线');
     if(el.dataset.frame)el.querySelector('.framebar .push').after(handle);
     else el.append(handle);
   }
 }
 watch(stage,'pointerdown',e=>{
   const handle=e.target.closest('.linkHandle');
   if(!handle||e.button!==0||!studio.editable())return;
   e.preventDefault();e.stopImmediatePropagation();
   const card=handle.closest(element),item=modelItem(card);
   start(item,card);
   const r=handle.getBoundingClientRect(),box=stage.getBoundingClientRect();
   const line=document.createElement('div');
   line.className='dragLine';stage.append(line);
   const x=r.left+r.width/2,y=r.top+r.height/2;
   line.style.left=x-box.left+'px';line.style.top=y-box.top+'px';
   drag={id:e.pointerId,x,y,line,handle};
   handle.setPointerCapture(e.pointerId);
 },{capture:true});
 function hit(e){
   const under=root.elementFromPoint(e.clientX,e.clientY);
   if(under?.closest('button:not(.frameName):not(.linkHandle),[data-wire]'))return;
   const card=under?.closest(element);
   const item=modelItem(card);
   if(endpoint(item)&&item.id!==source.id)return {card,item};
 }
 watch(stage,'pointermove',e=>{
   if(drag?.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   drag.line.style.width=Math.hypot(dx,dy)+'px';
   drag.line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
   drag.over?.classList.remove('connectTo');
   drag.over=hit(e)?.card;
   drag.over?.classList.add('connectTo');
 });
 watch(stage,'pointerup',e=>{
   if(drag?.id!==e.pointerId)return;
   e.stopImmediatePropagation();
   const from=source,to=hit(e)?.item;
   const click=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<13;
   drag.line.remove();drag.over?.classList.remove('connectTo');drag=null;
   if(click&&!to)return;
   cancel();
   if(to)studio.connect(from,to);
 },{capture:true});
 watch(stage,'pointercancel',cancel);
 function begin(title,el){
   dismiss();origin=el;
   menu=document.createElement('div');menu.className='canvasMenu';
   menu.setAttribute('role','menu');menu.setAttribute('aria-label',title);
   const heading=document.createElement('strong');heading.textContent=title;heading.title=title;
   menu.append(heading);
   menu.oncontextmenu=e=>e.preventDefault();
   menu.onkeydown=e=>{
     e.stopPropagation();
     if(e.key==='Escape'||e.key==='Tab'){dismiss(true);return;}
     if(e.key==='ArrowLeft'&&sub){trigger.focus();hideTypes();return;}
     const scope=e.target.closest('[role=menu]');
     const buttons=[...scope.querySelectorAll('button')].filter(b=>b.closest('[role=menu]')===scope),i=buttons.indexOf(e.target);
     const next={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:buttons.length-1}[e.key];
     if(buttons.length&&typeof next==='number'){e.preventDefault();buttons[(next+buttons.length)%buttons.length].focus();}
   };
 }
 function add(name,symbol,fn,shortcut='',host=menu){
   const button=document.createElement('button');
   button.type='button';button.setAttribute('role','menuitem');button.innerHTML=icon(symbol,16);
   const label=document.createElement('span');label.textContent=name;button.append(label);
   if(shortcut){const k=document.createElement('kbd');k.textContent=shortcut;button.append(k);}
   button.onclick=e=>{e.stopPropagation();dismiss();fn();};
   if(host===menu)button.onmouseenter=hideTypes;
   host.append(button);return button;
 }
 function typeButtons(host,items,data){
   for(const x of items){
     const b=add(x.label,'cube',()=>studio.create(data,x.key),x.external?'原版 ↗':'',host);
     b.title=x.type+(x.external?' · 需要原版对话框':'');
     if(x.icon){
       const img=document.createElement('img');img.src=x.icon;img.alt='';img.width=img.height=16;img.loading='lazy';
       img.onerror=()=>img.remove();b.firstChild.replaceWith(img);
     }
   }
 }
 function newTypes(name,parent,node){
   const btn=add(name,'more',null,'›');
   btn.setAttribute('aria-haspopup','menu');btn.setAttribute('aria-expanded','false');
   function expand(focus){
     if(trigger!==btn){
       hideTypes();trigger=btn;btn.setAttribute('aria-expanded','true');
       const box=sub=document.createElement('div');box.className='canvasMenu typeMenu';
       box.setAttribute('role','menu');box.setAttribute('aria-label','元素分类');
       box.innerHTML='<strong>元素分类</strong><input type="search" placeholder="搜索所有类型" aria-label="搜索元素类型"><div class="typeList"></div>';
       const title=box.querySelector('strong'),input=box.querySelector('input'),list=box.querySelector('.typeList');
       let active,flyout;
       function back(restore){
         if(!active)return false;
         flyout.remove();flyout=null;
         active.setAttribute('aria-expanded','false');
         if(restore)active.focus({preventScroll:true});
         active=null;return true;
       }
       closeGroup=back;
       box.onkeydown=e=>{
         e.stopPropagation();
         if(e.target!==input&&e.key==='ArrowLeft'&&back(true)){e.preventDefault();return;}
         if(e.target===input){
           if(e.key==='Enter'){if(!e.isComposing)list.querySelector('button')?.click();return;}
           if(!['Tab','ArrowDown'].includes(e.key))return;
         }
         menu.onkeydown(e);
       };
       box.oncontextmenu=e=>e.preventDefault();
       root.append(box);
       const r=menu.getBoundingClientRect(),y=btn.getBoundingClientRect().top-6;
       const right=innerWidth-r.right-8,left=r.left-8;
       const toRight=right>=box.offsetWidth+330||(left<box.offsetWidth+330&&right>=left);
       box.style.left=Math.max(6,Math.min(innerWidth-box.offsetWidth-8,toRight?r.right-2:r.left-box.offsetWidth+2))+'px';
       const align=()=>{box.style.top=Math.max(6,Math.min(y,innerHeight-box.offsetHeight-8))+'px';};
       list.textContent='正在获取可创建的类型…';align();
       studio.types(parent,node).then(data=>{
         if(sub!==box||!box.isConnected)return;
         const {owner,groups,warning}=data;
         if(!owner){
           list.replaceChildren();add('先新建 SysML 文档','layers',()=>studio.command('newDoc'),'',list);return;
         }
         const symbols={'结构':'cube','行为':'flow','需求与用例':'flag','分析与验证':'check','关系':'branch','视图与扩展':'layers'};
         const rect=box.getBoundingClientRect();
         const compact=(toRight?innerWidth-rect.right:rect.left)<338;
         function category(g){
           const b=add(g.label,symbols[g.label]||'more',null,'›',list);
           const count=document.createElement('small');count.textContent=g.list.length;b.lastChild.before(count);
           b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false');
           function openGroup(move){
             if(active!==b){
               back(false);active=b;b.setAttribute('aria-expanded','true');
               flyout=document.createElement('div');flyout.className='canvasMenu typeMenu typeFlyout';
               flyout.setAttribute('role','menu');flyout.setAttribute('aria-label',g.label+'类型');
               const heading=document.createElement('strong');heading.textContent=g.label+' · '+g.list.length+' 项';
               const types=document.createElement('div');types.className='typeList';
               if(compact){
                 const ret=add('返回分类','arrow',null,'',flyout);
                 ret.className='typeBack';ret.onclick=e=>{e.stopPropagation();back(true);};
               }
               flyout.append(heading,types);typeButtons(types,g.list,data);box.append(flyout);
               const x=compact?rect.left:toRight?rect.right-2:rect.left-flyout.offsetWidth+2;
               const top=compact?box.getBoundingClientRect().top:b.getBoundingClientRect().top-6;
               flyout.style.left=Math.max(6,Math.min(x,innerWidth-flyout.offsetWidth-8))+'px';
               flyout.style.top=Math.max(6,Math.min(top,innerHeight-flyout.offsetHeight-8))+'px';
             }
             if(move)flyout.querySelector('.typeList button').focus({preventScroll:true});
           }
           if(!compact)b.onmouseenter=()=>openGroup(false);
           b.onfocus=()=>{if(active&&active!==b)back(false);};
           b.onclick=e=>{e.stopPropagation();openGroup(true);};
           b.onkeydown=e=>{if(e.key==='ArrowRight'){e.stopPropagation();e.preventDefault();openGroup(true);}};
         }
         function render(){
           back(false);list.replaceChildren();
           const query=input.value.trim(),visible=query?filterChoices(groups,query):groups;
           const count=visible.reduce((n,g)=>n+g.list.length,0);
           title.textContent=owner.name+' · '+count+' 项';title.title=title.textContent;
           if(warning){const note=document.createElement('p');note.textContent=warning;list.append(note);}
           if(!count)list.append(groups.length?'未找到匹配的类型':'此元素没有可创建的子元素');
           for(const g of visible){
             if(!query){category(g);continue;}
             const heading=document.createElement('div');heading.className='typeGroup';heading.textContent=g.label;list.append(heading);
             typeButtons(list,g.list,data);
           }
           list.scrollTop=0;if(!query||box.getBoundingClientRect().bottom>innerHeight-8)align();
         }
         input.onfocus=input.onmouseenter=()=>back(false);input.oninput=render;render();
       }).catch(err=>{if(sub===box)list.textContent=err.message;});
     }
     if(focus)sub.querySelector('input').focus({preventScroll:true});
   }
   btn.onmouseenter=()=>expand(false);
   btn.onclick=e=>{e.stopPropagation();expand(true);};
   btn.onkeydown=e=>{if(e.key==='ArrowRight'){e.stopPropagation();e.preventDefault();expand(true);}};
 }
 studio.showNew=el=>{
   cancel();begin('新建',el);
   newTypes('新建元素',studio.parent());
   add('建立关系','flow',()=>studio.connect());
   add('SysML 文档','layers',()=>studio.command('newDoc'));
   add('视图','grid',()=>studio.command('newView'));
   const rect=el.getBoundingClientRect();show({x:rect.left,y:rect.bottom+5});
 };
 function show(point){
   root.append(menu);
   menu.style.left=Math.max(6,Math.min(point.x,innerWidth-menu.offsetWidth-8))+'px';
   menu.style.top=Math.max(6,Math.min(point.y,innerHeight-menu.offsetHeight-8))+'px';
   menu.querySelector('button')?.focus({preventScroll:true});
 }
 function open(e,direct=false,keyboard=false){
   if(!graph()||!studio.editable())return;
   const el=e.target.closest('[data-card],[data-frame],[data-wire]')||stage;
   if(direct&&(el===stage||e.target.closest('button:not(.frameName)')))return;
   e.preventDefault();e.stopPropagation();cancel();
   const c=cardOf(el),frame=el.dataset.frame,wire=graph().bundles[el.dataset.wire];
   const folder=frame||c?.folder?.id;
   const item=folder?studio.views.info.get(folder):member(c);
   const rect=el.getBoundingClientRect();
   const point=keyboard?{x:rect.left+12,y:rect.top+12}:{x:e.clientX,y:e.clientY};
   const cmd=key=>()=>studio.command(key);
   function model(m,label){
     if(label)add('编辑标签','pen',()=>studio.quick(m.id,rect),'F2');
     add('编辑属性','pen',cmd('prop:'+m.id));
     if(endpoint(m))add('从此处连线','flow',()=>start(m,el));
     newTypes('添加子元素',m.id,c?.nodes?.find(n=>n.semantic===m.id)?.id);
     add('在模型树中定位','focus',()=>studio.treeAt(m.id));
     add('查看 SysML 原文','code',cmd('source:'+m.id));
   }
   function deletion(m){
     if(!studio.native(m.id))return;
     add('从当前视图移除','less',cmd('remove:'+m.id));
     add('从模型中删除…','close',cmd('delete:'+m.id)).className='danger';
   }
   function edgeMenu(edge){
     const m=!edge.visual&&!edge.projected&&studio.views.info.get(edge.semantic);
     if(direct&&m){studio.command('prop:'+m.id);return;}
     begin(m?.name||edge.label||'图形连线',el);
     if(m){
       add('编辑关系','pen',cmd('prop:'+m.id));
       add('在模型树中定位','focus',()=>studio.treeAt(m.id));
       add('查看 SysML 原文','code',cmd('source:'+m.id));
     }
     add('查看关系详情','info',()=>inspectEdge(edge));
     add('定位源端','branch',()=>action('node:'+edge.a));
     add('定位目标端','arrow',()=>action('node:'+edge.b));
     if(m)deletion(m);
     show(point);
   }
   if(wire){
     if(wire.edges.length===1)return edgeMenu(wire.edges[0]);
     begin('选择关系 · '+wire.edges.length+' 条',el);
     for(const edge of wire.edges){
       const name=id=>(studio.current().packageView||studio.current()).byId.get(id)?.label||'未命名';
       add((edge.label||edge.kind)+' · '+name(edge.a)+' → '+name(edge.b),'flow',()=>edgeMenu(edge));
     }
   }else if(folder||c?.fold){
     const toggle=folder?'folder:'+folder:c.step?'fold:'+c.id:'expand:'+c.role;
     if(direct)return action(toggle);
     begin(item?.name||c?.segment?.name||'元素分组',el);
     add(frame?'折叠包':'展开分组',frame?'less':'more',()=>action(toggle));
     if(c)add('查看成员和关系','layers',()=>inspectCard(c));
     if(folder)add('聚焦上下游','focus',()=>action('near:'+folder));
     if(item){model(item,false);deletion(item);}
   }else if(c){
     if(direct&&item)return c.nodes[0]?.packageOnly?studio.command('prop:'+item.id):studio.quick(item.id,rect);
     begin(item?.name||c.nodes[0]?.label||'图形元素',el);
     if(item)model(item,studio.hasLabel(item.id));
     add('查看详情','info',()=>inspectCard(c));
     if(item)deletion(item);
   }else{
     begin('当前画布',stage);
     newTypes('新建元素');
     add('建立关系','flow',()=>studio.connect());
     if(action){
       add('适应画布','fit',()=>action('fit'));
       add('重新自动布局','grid',()=>action('layout'));
     }
     add('重新读取项目','reset',cmd('refresh'));
   }
   show(point);
 }
 watch(stage,'contextmenu',e=>open(e,false,!e.clientX&&!e.clientY));
 watch(stage,'dblclick',e=>open(e,true));
 watch(stage,'keydown',e=>{
   if(e.key==='F2'||e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))open(e,e.key==='F2',true);
 });
 watch(stage,'click',e=>{
   const handle=e.target.closest('.linkHandle');
   if(handle){
     e.preventDefault();e.stopImmediatePropagation();
     if(!e.detail&&studio.editable()){
       const card=handle.closest(element);start(modelItem(card),card);
     }
     return;
   }
   if(!source)return;
   const target=modelItem(e.target.closest(element));
   if(e.target.closest('button:not(.frameName)')||!target&&e.target.closest('.folder,.subflow'))return;
   e.stopPropagation();e.preventDefault();
   if(!target){cancel();return;}
   if(!endpoint(target)||source.id===target.id){prompt.textContent='请选择另一个可用的图元 · Esc 取消';return;}
   const from=source;cancel();studio.connect(from,target);
 },{capture:true});
 watch(document,'pointerdown',e=>{
   if(menu&&!e.composedPath().some(n=>n===menu||n===sub))dismiss();
   if(source&&!e.composedPath().includes(stage))cancel();
 },{capture:true});
 watch(document,'keydown',e=>{
   if(e.key==='Escape'&&(menu||source)){
     e.preventDefault();e.stopPropagation();
     if(closeGroup?.(true))return;
     if(sub){trigger.focus();hideTypes();return;}
     dismiss(true);cancel();
   }
 },{capture:true});
 watch(window,'blur',cancel);
 watch(window,'resize',()=>dismiss());
 watch(stage,'wheel',e=>{if(!e.target.closest('.canvasMenu'))dismiss();},{passive:true});
 return {cancel,handles};
}
