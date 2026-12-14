// SPDX-License-Identifier: EPL-2.0
import {loadProject,project,arrange,caption,roles,occurrence} from './graph.js?v=6.12';
import {hierarchy,packages,flow,arrangePackages,arrangeFlow} from './perspectives.js?v=6.10';
import {processPlan,performers,isStep} from './activity.js?v=6.2';
import {controls,isControl,typeLabel} from './native.js?v=6.10';
import {icon} from './icons.js';
import {canvasEditing} from './canvas-edit.js?v=6.12';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const control=(a,i,title,txt='',cls='')=>'<button data-act="'+a+'" title="'+title+'" aria-label="'+title+'" class="'+cls+'">'+(i?icon(i):'')+txt+'</button>';
const badge=r=>'<span class="icon" style="--accent:'+roles[r][1]+'">'+icon(roles[r][2],16)+'</span>';
const nameOf=(v,id)=>v.byId.get(id)?.label||id;
const shortTitle=v=>v.label;
const edgeType=e=>e.visual?'图形连线':typeLabel(e.kind);
const elkReady=()=>new Promise((resolve,reject)=>{
 if(window.ELK)return resolve();
 const js=document.createElement('script');js.src='/reader/elk-api.js';js.onload=resolve;
 js.onerror=()=>reject(Error('布局引擎加载失败'));document.head.append(js);
});

const groupName=c=>c.segment&&c.fold?c.segment.name:c.folder?.name||(c.fold?roles[c.role][0]:c.nodes[0].label);
function packageHTML(c){
 const f=c.folder,title=esc(f.name),id=esc(f.id);
 const style='--accent:'+f.color+';left:'+c.x+'px;top:'+c.y+'px;width:'+c.width+'px;height:'+c.height+'px';
 const heading='<div class="head">'+icon('layers',17)+'<span class="cut">'+title+'</span><span class="push"></span><b>'+c.nodes.length+'</b></div>';
 const focus=control('near:'+id,'focus','聚焦'+title+'及上下游');
 if(!c.fold)return '<div data-frame="'+id+'" class="frame" style="'+style+'"><div class="framebar">'+
    '<button class="frameName" data-act="package:'+id+'">'+icon('layers',16)+'<strong class="cut">'+title+'</strong></button><span class="push"></span>'+focus+
    control('folder:'+id,'less','折叠'+title,'折叠')+'</div></div>';
 const preview=f.children.map(p=>p.name).concat(f.direct.map(n=>n.label));
 return '<div class="card folder pkg" data-card="'+esc(c.id)+'" role="button" tabindex="0" aria-label="'+title+' '+c.nodes.length+' 个元素" style="'+style+'" title="查看'+title+'的成员和关系">'+
   heading+'<div class="preview">'+preview.slice(0,2).map(s=>'<div class="cut">'+esc(s)+'</div>').join('')+
   '</div><div class="tail row">'+(f.children.length?f.children.length+' 个子包 · ':'')+c.inside.length+' 条内部关系<span class="push"></span>'+focus+
   control('folder:'+id,'more','展开'+title,'展开')+'</div></div>';
}
function activityHTML(c){
 const n=c.nodes[0],fold=c.fold,ctrl=!fold&&isControl(n.kind)?controls[n.kind]:null;
 const title=fold?c.segment.name:n.label;
 const symbol=fold?'+':n.external?(n.label==='start'?'●':'◉'):ctrl?['decision','merge'].includes(ctrl[1])?'◇':'━':'';
 const tag=fold?c.nodes.length+' 个动作 · '+c.inside.filter(isStep).length+' 条内部连线':
   n.external?'标准库引用':typeLabel(n.kind)+(c.outCount>1?' · '+c.outCount+' 条出边':'');
 const meta=c.lane?.name||c.domain?.name||'';
 const kind=fold?'subflow':n.external?'terminal':ctrl?ctrl[1]:n.role==='state'?'state':'operation';
 return '<div class="card activity '+kind+'" role="button" tabindex="0" data-card="'+esc(c.id)+'" aria-label="'+
   esc(fold?'动作分组 '+title:n.label)+'" title="'+esc([n.label,tag,meta].join(' · '))+'" style="top:'+c.y+'px;left:'+c.x+'px;width:'+c.width+'px;height:'+c.height+'px">'+
   (symbol?'<div aria-hidden="true" class="glyph"><span>'+symbol+'</span></div>':'')+
   '<div class="activityText"><small class="cut">'+esc(tag||'动作')+'</small><strong class="cut">'+esc(title)+'</strong><span class="cut">'+esc(meta)+'</span></div>'+
   (fold?control('fold:'+esc(c.id),'more','展开动作分组 '+esc(title)):'')+'</div>';
}
function laneHTML(l){
 return '<div class="swim" style="left:'+l.x+'px;top:'+l.y+'px;width:'+l.width+'px;height:'+l.height+'px"><strong title="'+esc(l.name)+'" style="width:'+l.headWidth+'px;height:'+l.headHeight+'px">'+icon('layers',16)+'<span>'+esc(l.name)+'</span></strong></div>';
}
function cardHTML(c){
 if(c.step)return activityHTML(c);
 if(c.folder)return packageHTML(c);
 const [title,color,symbol]=roles[c.role],n=c.nodes[0];
 const hero=c.height>150&&!c.fold;
 const cls=c.fold?'folder':hero?'goal':'unit';
 const chip='<div class="chip">'+icon(n.kind==='LibraryPackage'||n.kind==='Package'?'layers':symbol,16)+esc(typeLabel(n.kind))+(n.packageOnly?' · 包内投影':'')+'</div>';
 let body=chip+'<strong class="cut">'+esc(n.label)+'</strong>';
 if(hero)body=chip+'<h2>'+esc(n.label)+'</h2><p>'+esc(n.doc.split('｜')[0])+'</p>';
 if(c.fold)body='<div class="head">'+badge(c.role)+title+'<span class="push"></span><b>'+c.nodes.length+'</b></div>'+
   '<div class="preview">'+c.nodes.slice(0,3).map(i=>'<div class="cut">'+esc(i.label)+'</div>').join('')+'</div>'+
   '<div class="tail row">'+(c.inside.length?c.inside.length+' 条组内关系':'共 '+c.nodes.length+' 个元素')+
   '<span class="push"></span>'+control('expand:'+c.role,'more','展开'+title,'展开')+'</div>';
 return '<div data-card="'+esc(c.id)+'" tabindex="0" role="button" aria-label="'+esc(c.fold?title+' '+c.nodes.length+' 个元素':n.label)+
  '" class="card '+cls+'" style="--accent:'+color+';left:'+c.x+'px;top:'+c.y+'px;width:'+c.width+'px;height:'+c.height+'px" title="'+esc(c.fold?'查看'+title+'的成员和关系':n.label)+'">'+body+'</div>';
}
function rounded(points){
 let p=points[0], d='M'+p.x+' '+p.y;
 for(let j=1;j<points.length-1;j++){
   const m=points[j],n=points[j+1];
   const towards=x=>{const k=Math.min(.45,9/(Math.hypot(x.x-m.x,x.y-m.y)||1));return (m.x+(x.x-m.x)*k)+' '+(m.y+(x.y-m.y)*k);};
   d+=' L'+towards(p)+' Q'+m.x+' '+m.y+' '+towards(n);p=m;
 }
 return d+' L'+points.at(-1).x+' '+points.at(-1).y;
}
function wireHTML(l,i,routing){
 const a=l.points[0],b=l.points.at(-1),direct=routing==="straight";
 const d=direct?"M"+a.x+" "+a.y+" L"+b.x+" "+b.y:routing==="square"?"M"+l.points.map(p=>p.x+" "+p.y).join(" L"):rounded(l.points);
 const label=caption(l), m=direct?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:l.center;
 const {lines,w,h}=l.tagBox||{lines:[label],h:22,w:Math.max(46,[...label].reduce((w,c)=>w+(c.charCodeAt(0)>255?12:7),16))};
 const title=l.edges.length>1?l.edges.length+' 条关系':l.edges[0].label;
 return '<g class="link'+(l.both?' both':'')+(l.step?' stepwire':l.context?' contextwire':'')+'" data-wire="'+i+'" role="button" tabindex="0" aria-label="'+esc(title)+'"><title>'+esc(title)+'</title>'+
  '<path class="route" d="'+d+'"/><path d="'+d+'" fill="none" stroke="transparent" stroke-width="15"/>'+
  (m&&label?'<g transform="translate('+m.x+' '+m.y+')"><rect x="'+(-w/2)+'" y="'+(-h/2)+'" width="'+w+'" height="'+h+'" rx="10"/>'+lines.map((line,j)=>'<text text-anchor="middle" y="'+(15-h/2+j*15)+'">'+esc(line)+'</text>').join('')+'</g>':'')+'</g>';
}
const markers='<defs>'+['arrow','blue'].map((k,i)=>'<marker id="'+k+'" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 8 4 0 8Z" fill="'+(i?'#285ed7':'#8196ba')+'"/></marker>').join('')+'</defs>';
function shell(){
 return '<link rel="stylesheet" href="/reader/reader.css?v=6.12"><main>'+
 '<header><div class="logo">'+icon('cube')+'SysON</div><span class="mode">阅读模式</span><div class="sep"></div><strong class="cut" id="project">模型工作区</strong><span class="push"></span>'+
 control('reload','reset','重新读取模型')+control('exit','pen','返回编辑器','返回编辑器','primary')+'</header>'+
 '<div class="workspace"><aside id="side"><div class="search">'+icon('zoom')+'<input aria-label="查找当前图元素" placeholder="查找元素、编号或代码"></div><div id="results"></div><div id="outline"></div></aside>'+
 '<section><nav>'+control('side','menu','切换导航')+'<strong id="title" class="cut"></strong><span class="push"></span>'+
 '<div class="controls">'+control('depth:1','','第 1 层 · 分组总览','总览')+control('depth:2','','第 2 层 · 展开一组','分层')+control('depth:3','','第 3 层 · 展开所有元素','全部')+'</div>'+
 '<div class="sep"></div><select id="layout" aria-label="布局方向"><option value="auto">智能布局</option><option value="right">从左到右</option><option value="down">从上到下</option></select><select id="routing" aria-label="连线样式"><option value="round">圆角折线</option><option value="square">直角折线</option><option value="straight">直线</option></select>'+control('layout','grid','重新自动布局')+'</nav>'+
 '<div id="stage"><div id="plane"></div></div><div class="tools">'+control('minus','less','缩小')+'<span id="scale">100%</span>'+control('plus','more','放大')+'<div class="sep"></div>'+control('fit','fit','适应画布')+control('reset','focus','实际大小')+'</div>'+
 '<div class="hint">'+icon('info',15)+'<span id="hint">点卡片查看内容 · 点连线查看关系</span></div><div class="notice">正在从本机 SysON 读取模型…</div>'+
 '</section><aside id="panel" hidden></aside></div>'+
 '<footer><span class="dot"></span><span id="status">加载中</span><div class="push"></div><span class="wide" id="extra"></span><div class="sep"></div>只读快照</footer></main>';
}

export function mount(root,pid,initial,exit,studio){
 const displayed=()=>perspective==='package'&&v.packageView||v;
 root.innerHTML=shell();
 const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)],stage=$('#stage'),plane=$('#plane'),panel=$('#panel');
 const abort=new AbortController(), signal=abort.signal;
 let perspective=studio?(['flow','type'].includes(studio.initialMode)?studio.initialMode:'package'):'type',tree,context,near='',lastAnchor=null;
 const resume=studio?.resume;
 const folded=resume?.folded||new Map();
 let actors=performers(studio?.views||[]);
 let swim=resume?.swim||'none',overlay=false;
 const folds=()=>{
   const k=v.id+'/'+swim;
   if(!folded.has(k))folded.set(k,new Set());
   return folded.get(k);
 };
 const activityOptions=()=>({plan:context,closed:folds(),overlay});
 const snapshots=resume?.snapshots||new Map();
 const stateKey=()=>v.id+'/'+perspective;
 if(studio){
   $('nav').insertAdjacentHTML('beforebegin','<div id="perspectives"><div class="modes" role="group" aria-label="画布组织方式">'+
    control('mode:package','layers','包层级','包层级')+control('mode:type','grid','元素类型','元素类型')+control('mode:flow','flow','业务流程','业务流程')+
    '</div><span class="push"></span><span class="cut" id="scope"></span>'+control('unfocus','reset','退出聚焦','退出聚焦')+'</div>');
   $('.controls').insertAdjacentHTML('afterend','<div id="flowTools" hidden>'+
      '<select id="swim" aria-label="流程泳道"><option value="none">无泳道</option><option value="package">按包泳道</option><option value="part">按部件泳道</option></select>'+
      control('allfold','','收起动作分组','收起动作分组')+control('overlay','layers','叠加关联','叠加关联')+
      control('legend','info','流程图例')+'</div>');
 }
 let views=[],v,g,size,elk,opened,seq=0,sel='',zoom=1,x=0,y=0,drag,busy=false,restore=null,skipClick=false;
 const positionKey=()=>['syson-studio',pid,v.id,perspective,$('#layout').value,...[...opened].sort()].join('/');
 function moved(c,px,py){
   c.x=px;c.y=py;c.placed=true;
   size.width=Math.max(size.width,px+c.width);size.height=Math.max(size.height,py+c.height);
   for(const l of g.bundles){
     if((l.a!==c&&l.b!==c)||l.a===l.b)continue;
     const a=l.a,b=l.b;
     const ax=a.x+a.width/2,ay=a.y+a.height/2,bx=b.x+b.width/2,by=b.y+b.height/2;
     const horizontal=Math.abs(ax-bx)/(a.width+b.width)>Math.abs(ay-by)/(a.height+b.height);
     const cx=(ax+bx)/2,cy=(ay+by)/2;
     const p=horizontal?{x:ax+Math.sign(bx-ax)*a.width/2,y:ay}:{x:ax,y:ay+Math.sign(by-ay)*a.height/2};
     const q=horizontal?{x:bx-Math.sign(bx-ax)*b.width/2,y:by}:{x:bx,y:by-Math.sign(by-ay)*b.height/2};
     l.points=horizontal?[p,{x:cx,y:ay},{x:cx,y:by},q]:[p,{x:ax,y:cy},{x:bx,y:cy},q];
     l.center={x:cx,y:cy};
   }
 }
 function restorePositions(){
   if(!studio||g.steps||g.frames?.length)return;
   try{
     const save=JSON.parse(localStorage.getItem(positionKey())||'{}');
     for(const c of g.cards){
       const coord=save[c.id];if(!Array.isArray(coord)||coord.length!==2||!coord.every(a=>Number.isFinite(a)&&a>=0&&a<100000))continue;
       moved(c,...coord);
     }
   }catch{}
 }
 $('#side').hidden=innerWidth<980;
 if(studio){
   $('main').classList.add('integrated');
   $('[data-act="side"]').hidden=true;
   $('#side').hidden=true;
   studio.action=action;
   studio.inFlow=()=>perspective==='flow';
   studio.saveState=()=>{
     if(!v||!opened)return;
     snapshots.set(stateKey(),opened);
     return {id:v.id,perspective,snapshots,folded,swim,overlay,layout:$('#layout').value,routing:$('#routing').value};
   };
   $('header').hidden=true;$('main').style.gridTemplateRows='1fr 34px';$('footer').lastChild.textContent='Studio';}
 function watch(el,event,fn,options={}){el.addEventListener(event,fn,{...options,signal});}
 const editing=studio&&canvasEditing({root,stage,studio,watch,graph:()=>g,action,inspectCard,inspectEdge});
 function notify(msg){$('.notice').hidden=!msg;$('.notice').textContent=msg;}
 function paint(){
   plane.style.transform='translate('+x+'px,'+y+'px) scale('+zoom+')';
   $('#scale').textContent=Math.round(zoom*100)+'%';
 }
 function fit(full=true){
   if(!size)return;
   const w=stage.clientWidth,h=stage.clientHeight;
   const s=Math.min((w-54)/size.width,(h-98)/size.height,1.2);
   zoom=Math.max(.025,s);
   if(!full&&zoom<.76&&g.cards.length>12&&!g.frames){
     zoom=g.steps?.length?Math.min(.98,Math.max(.74,(w-40)/Math.min(size.width,1050))):.9;
     const start=g.cards.find(c=>c.step&&c.layoutSource&&c.spine)||g.cards.find(c=>c.step&&c.layoutSource)||g.cards.find(c=>c.role==='action'&&!c.fold)||g.cards[0];
     if(start){
       x=w/2-(start.x+start.width/2)*zoom;y=(g.steps?.length&&$('#layout').value==='right'?(h-60-start.height*zoom)/2:42)-start.y*zoom;
       if(g.steps?.length){
         if($('#layout').value==='right')x=28;
         else if(start.y<180)y=6;
       }
       if(size.width*zoom<w-40)x=(w-size.width*zoom)/2;
       if(size.height*zoom<h-80)y=(h-size.height*zoom)/2;
       paint();return;
     }
   }
   x=(w-size.width*zoom)/2;y=(h-36-size.height*zoom)/2;paint();
 }
 function center(c){
   zoom=Math.max(zoom,.91);x=stage.clientWidth/2-(c.x+c.width/2)*zoom;
   y=(stage.clientHeight-36)/2-(c.y+c.height/2)*zoom;paint();
 }
 function change(z,cx=stage.clientWidth/2,cy=stage.clientHeight/2){
   const next=Math.max(.025,Math.min(2.6,z));
   x=cx-(cx-x)*next/zoom;y=cy-(cy-y)*next/zoom;zoom=next;paint();
 }
 function outline(){
   $('#title').textContent=shortTitle(v);$('#title').title=v.label;
   if(studio){
     for(const b of all('.modes button'))b.setAttribute('aria-pressed',String(b.dataset.act==='mode:'+perspective));
     const pack=perspective==='package',steps=perspective==='flow';
     $('#flowTools').hidden=!steps;
     $('.controls').hidden=steps;
     $('#scope').textContent=near?'聚焦 · '+tree.index.get(near).name:pack?(tree.root.name||'当前视图')+' · '+tree.groups.length+' 个包':steps?
       (context.steps.length?context.items.size+' 个流程节点 · '+context.steps.length+' 条接续或转移':'本图无接续或转移'):'按模型元素类型分组';
     if(steps){
       const opt=$('[data-act="overlay"]'),collapse=$('[data-act="allfold"]');
       opt.setAttribute('aria-pressed',String(overlay));
       opt.disabled=v.es.length===context.steps.length&&v.ns.length===context.items.size;
       const all=context.segments.length&&context.segments.every(s=>folds().has(s.id));
       collapse.disabled=!context.segments.length;
       collapse.title=collapse.textContent=all?'展开动作分组':'收起动作分组';
       collapse.setAttribute('aria-label',collapse.title);
       $('#swim').disabled=!context.items.size;
     }
     $('[data-act="unfocus"]').hidden=!near;
     const mid=$('[data-act="depth:2"]');
     mid.textContent=pack?'下一层':'分层';
     mid.title=pack?'逐层展开当前可见的包':'展开一组';
     mid.setAttribute('aria-label',mid.title);
     $('[data-act="depth:1"]').title=pack?'收起所有包':'分组总览';
     if(pack){
       const visible=tree.groups.filter(f=>f.path.every(a=>!tree.index.has(a.id)||opened.has(a.id)));
       const buttons=visible.map(f=>{
         const on=opened.has(f.id);
         return '<button class="group" data-act="folder:'+esc(f.id)+'" style="padding-left:'+(8+f.depth*15)+'px;--accent:'+f.color+'" aria-expanded="'+on+'" title="'+(on?'折叠':'展开')+esc(f.name)+'"><span class="icon">'+icon('layers',15)+'</span><span class="cut">'+esc(f.name)+'</span><span class="push"></span><small>'+f.nodes.length+'</small>'+icon(on?'less':'more',14)+'</button>';
       }).join('');
       studio.groups(v,buttons||'<small>没有可分组的包</small>','包层级');
       const done=tree.groups.every(f=>opened.has(f.id));
       for(const b of all('.controls button'))b.classList.toggle('active',b.dataset.act==='depth:'+(done?3:opened.size?2:1));
       mid.disabled=done;
       return;
     }
   }
   const grouping=perspective==='flow'?context.contexts:v.groups;
   const groups=Object.keys(roles).filter(r=>grouping.has(r));
   const buttons=groups.map(r=>{
       const count=grouping.get(r).length;
       return '<button data-act="group:'+r+'" class="group" title="'+(count===1?'定位':opened.has(r)?'折叠':'展开')+roles[r][0]+'">'+badge(r)+roles[r][0]+'<span class="push"></span><small>'+count+'</small>'+(count===1?icon('arrow',14):icon(opened.has(r)?'less':'more',14))+'</button>';
     }).join('');
   if(studio&&perspective==='flow'){
     const subs=context.segments.map(s=>{
       const fold=folds().has(s.id);
       return '<button class="group" data-act="fold:'+esc(s.id)+'" title="'+(fold?'展开':'收起')+esc(s.name)+'" aria-expanded="'+!fold+'">'+icon('flow',15)+'<span class="cut">'+esc(s.name)+'</span><span class="push"></span><small>'+s.members.length+'</small>'+icon(fold?'more':'less',14)+'</button>';
     }).join('');
     studio.groups(v,(subs||'<small>当前视图无可折叠动作分组</small>')+(overlay&&buttons?'<div class="sub">关联元素</div>'+buttons:''),'动作分组');
   }else if(studio)studio.groups(v,buttons,'元素分组');
   else $('#outline').innerHTML='<h4>项目视图<span>'+views.length+'</span></h4><div class="views">'+views.map((a,i)=>
     '<button class="'+(a===v?'active':'')+'" data-act="view:'+i+'" title="'+esc(a.label)+'"><small>'+String(i).padStart(2,'0')+'</small><span class="cut">'+esc(shortTitle(a))+'</span></button>').join('')+
     '</div><hr><h4>元素分组<span>数量</span></h4>'+buttons;
   const multi=groups.filter(r=>grouping.get(r).length>1);
   const depth=!multi.length||multi.every(r=>opened.has(r))?3:multi.some(r=>opened.has(r))?2:1;
   for(const b of all('.controls button'))b.classList.toggle('active',b.dataset.act==='depth:'+depth);
   $('[data-act="depth:2"]').disabled=multi.length<2;
 }
 function highlight(id='',wire=-1,pack=''){
   for(const el of all('[data-frame]')){
     const hit=el.dataset.frame===pack;
     el.classList.toggle('selected',hit);
     el.querySelector('.frameName').setAttribute('aria-pressed',String(hit));
   }
   const neighbors=new Set(),related=new Set();
   if(id)neighbors.add(id);
   g.bundles.forEach((l,i)=>{
     if((id&&(l.a.id===id||l.b.id===id))||i===wire){
       neighbors.add(l.a.id);neighbors.add(l.b.id);related.add(i);
     }
   });
   for(const el of all('[data-card]')){
     const k=el.dataset.card;el.classList.toggle('dim',neighbors.size>0&&!neighbors.has(k));
     el.classList.toggle('lit',neighbors.has(k));el.classList.toggle('selected',k===id);
   }
   for(const el of all('[data-wire]')){
     const hit=related.has(+el.dataset.wire);
     el.classList.toggle('dim',neighbors.size>0&&!hit);el.classList.toggle('lit',hit);
   }
 }
 function highlightPackage(id){
   const box=g.boxes?.get(id);
   highlight(box?.fold?box.id:'',-1,id);
   return box;
 }
 function closePanel(){
   studio?.clear();
   sel='';panel.hidden=true;panel.innerHTML='';
   if(restore){[x,y,zoom]=restore;restore=null;paint();}
   if(g)highlight();
 }
 function renderPlane(){
   const routing=$('#routing').value;
   if(g.steps&&!g.cards.length){
     plane.innerHTML='';
     return;
   }
   plane.innerHTML=(g.lanes||[]).map(laneHTML).join('')+(g.frames||[]).map(packageHTML).join('')+'<svg class="wires" width="'+size.width+'" height="'+size.height+'">'+markers+g.bundles.map((l,i)=>wireHTML(l,i,routing)).join('')+'</svg>'+g.cards.map(cardHTML).join('');
   editing?.handles();
   if(studio&&g.boxes?.has(studio.selection()))highlightPackage(studio.selection());
 }
 function around(f,centerView=true){
   const group=new Set(f.nodes.map(n=>g.owner.get(n.id)));
   const nearby=new Set(group);
   g.bundles.forEach((l,i)=>{
     const hit=group.has(l.a)||group.has(l.b);
     if(hit){nearby.add(l.a);nearby.add(l.b);}
     const item=$('[data-wire="'+i+'"]');
     item.classList.toggle('dim',!hit);item.classList.toggle('lit',hit);
   });
   const byCard=new Map(g.cards.map(c=>[c.id,c]));
   for(const el of all('[data-card]')){
     const c=byCard.get(el.dataset.card);
     el.classList.toggle('dim',!nearby.has(c));
     el.classList.toggle('selected',group.has(c));
   }
   if(centerView)frame([...nearby]);
 }
 function frame(items){
   const l=Math.min(...items.map(c=>c.x)),t=Math.min(...items.map(c=>c.y));
   const w=Math.max(...items.map(c=>c.x+c.width))-l,h=Math.max(...items.map(c=>c.y+c.height))-t;
   zoom=Math.max(.025,Math.min(1.1,(stage.clientWidth-70)/w,(stage.clientHeight-118)/h));
   x=stage.clientWidth/2-(l+w/2)*zoom;y=(stage.clientHeight-36)/2-(t+h/2)*zoom;paint();
 }
 function reposition(){
   if(!lastAnchor)return;
   const prev=lastAnchor;lastAnchor=null;
   const box=g.boxes?.get(prev.id);if(!box)return;
   const w=stage.clientWidth,h=stage.clientHeight-50;
   const z=Math.min(Math.max(prev.zoom,.88),(w-54)/box.width,(h-54)/box.height);
   if(zoom<.7&&z>zoom){
     zoom=Math.min(1.05,Math.max(.025,z));
     const bound=(p,r,total)=>Math.max(24+r,Math.min(total-24-r,p));
     x=bound(prev.x,box.width*zoom/2,w)-(box.x+box.width/2)*zoom;
     y=bound(prev.y,box.height*zoom/2,h)-(box.y+box.height/2)*zoom;
     paint();
   }
 }
 async function prepare(target,hierarchy,plan){
   const mode=$('#layout').value;
   const next=perspective==='package'?packages(target,hierarchy,opened):
     perspective==='flow'?flow(target,opened,{...activityOptions(),plan}):project(target,opened);
   const dimensions=next.frames?arrangePackages(next,mode):next.steps?await arrangeFlow(next,elk,mode):await arrange(next,elk,mode);
   return {next,dimensions};
 }
 function display(next,dimensions){
   size=dimensions;g=next;restorePositions();
   renderPlane();
   const internal=g.cards.reduce((n,c)=>n+c.inside.length,0),total=displayed().es.length;
   $('#status').textContent=displayed().ns.length+' 个元素　'+total+' 条关系'+(v.unresolved?'　另有 '+v.unresolved+' 条端点未解析':'');
   $('#extra').textContent=internal?'组内 '+internal+' 条　组间 '+(total-internal)+' 条':'画布上 '+g.bundles.length+' 条连线';
   $('#hint').textContent=g.steps?.length?'实线看流程 · 虚线看关联':g.frames?'点加号展开 · 点数字看关系':g.cards.some(c=>c.fold)?'点卡片看成员 · 点数字看关系':'滚轮缩放 · 拖动平移 · 点元素看上下游';
   if(g.steps){
     $('#status').textContent='图内 '+g.steps.length+' 条接续或转移 · '+(overlay?'已叠加 ':'未叠加 ')+(total-g.steps.length)+' 条关联'+(v.unresolved?' · '+v.unresolved+' 条未解析':'');
     $('#extra').textContent=(v.virtual?'投影 ':'原图 ')+v.ns.length+' 个元素 · '+total+' 条关系';
     $('#hint').textContent=overlay?'虚线为叠加关联':'方括号为守卫 · 点元素查看类型';
   }
   if(studio)$('#hint').textContent+=' · 双击编辑 · 右键操作';
   notify(g.steps&&!g.cards.length?'当前视图没有可显示的接续或转移。可点「叠加关联」查看其余元素，或切换视图。':'');
 }
 let arranging;
 function draw(focus='',full=false,keep=false){
   const job=layoutGraph(focus,full,keep);
   arranging=job;
   return job.finally(()=>{if(arranging===job)arranging=null;});
 }
 async function layoutGraph(focus,full,keep){
   const ticket=++seq;
   if(!keep)closePanel();notify('正在排列元素与连线…');
   try{
     outline();
     const {next,dimensions}=await prepare(v,tree,context);
     if(ticket!==seq||signal.aborted)return;
     display(next,dimensions);
     fit(full);reposition();
     if(near)around(tree.index.get(near));
     if(focus&&g.owner.has(focus))inspectNode(focus,true);
     return true;
   }catch(err){if(ticket===seq)notify('排版失败，请重试或返回编辑器。'+err.message);}
 }
 function choose(view,keep=false){
   editing?.cancel();
   const restoreState=!v&&resume?.id===view.id;
   if(v)snapshots.set(stateKey(),opened);
   v=view;tree=hierarchy(v);near='';lastAnchor=null;
   context=processPlan(v,actors,swim);
   overlay=false;
   opened=snapshots.get(stateKey())||new Set();
   if(perspective==='type'&&!snapshots.has(stateKey())&&(v.groups.size===1||v.ns.length<=10))opened=new Set(v.groups.keys());
   $('input').value='';search();$('#layout').value='auto';studio?.view(v);
   if(restoreState){
     overlay=resume.overlay;
     $('#layout').value=resume.layout;$('#routing').value=resume.routing;$('#swim').value=swim;
   }
   if(!studio&&innerWidth<980)$('#side').hidden=true;
   return draw('',false,keep);
 }
 async function load(){
   if(busy)return;
   busy=true;notify('正在读取 SysON 项目和模型说明…');
   try{
     const id=v?.id||initial;
     const [received]=await Promise.all([studio?.views||loadProject(pid,signal),elkReady()]);
     if(signal.aborted)return;
     elk??=new window.ELK({workerUrl:'/reader/elk-worker.min.js'});
     views=received.filter(a=>a.ns.length>0);
     if(!views.length)throw Error('此项目没有可阅读的非空图');
     const target=views.find(a=>a.id===id)||views[0];
     $('#project').textContent=target.ns.find(n=>n.path.length)?.path[0]||'系统模型';
     await choose(target,!!studio);if(!signal.aborted)await studio?.ready?.();
   }catch(err){if(!signal.aborted)notify(err.message+' · 请刷新或返回编辑器');}
   finally{busy=false;}
 }

 function nodeButton(n){
   return '<button data-act="node:'+esc(n.id)+'">'+badge(n.role)+'<span class="cut">'+esc(n.label)+'</span></button>';
 }
 function edgeButton(e){
   const label=e.guard||e.label;
   return '<button class="rel" data-act="edge:'+esc(e.id)+'"><small>'+esc(label)+'</small>'+esc(nameOf(displayed(),e.a))+' → '+esc(nameOf(displayed(),e.b))+'</button>';
 }
 const listEdges=es=>es.map(edgeButton).join('');
 function show(title,html){
   if(studio)return studio.summary(title,html);
   const was=panel.hidden;if(was)restore=[x,y,zoom];panel.hidden=false;
   panel.innerHTML='<div class="row"><strong>'+title+'</strong><span class="push"></span>'+control('close','close','收起详情')+'</div>'+html;
   panel.scrollTop=0;
   if(innerWidth<980)$('#side').hidden=true;
   if(was&&innerWidth>=980){if(g.cards.length<=12)fit();else{x-=panel.offsetWidth/2;paint();}}
 }
 const meta=(item)=>'<details><summary>模型标识</summary>'+esc(item.kind)+'<br>'+esc(item.semantic)+'</details>';
 const doc=s=>s.split('｜').filter(Boolean).map((p,i)=>'<p class="'+(i?'source':'')+'">'+esc(p.trim())+'</p>').join('');

 function inspectNode(id,move=false){
   const n=displayed().byId.get(id);if(!n)return;
   const c=g.owner.get(id);sel=id;
   if(n.external){show('标准库引用','<h3>'+esc(n.label)+'</h3><p>'+esc(n.kind)+'</p>'+meta(n));highlight(c.id);return;}
   if(studio&&studio.views.info.has(n.semantic))return studio.pick(n.semantic,move&&studio.follows());
   const input=displayed().es.filter(e=>e.b===id),output=displayed().es.filter(e=>e.a===id);
   show(roles[n.role][0],'<h3>'+esc(n.label)+'</h3><div class="path">'+esc(n.path.join(' / '))+'</div>'+
     (c.fold?control('reveal','focus','在图中展开此元素','展开所在组并定位','jump'):'')+
     (n.ports.length?'<p>端口　'+esc(n.ports.join('、'))+'</p>':'')+
     doc(n.doc)+meta(n)+'<h4>传入关系 · '+input.length+'</h4>'+listEdges(input)+'<h4>传出关系 · '+output.length+'</h4>'+listEdges(output));
   highlight(c.id);
   if(move||c.x*zoom+x<0||(c.x+c.width)*zoom+x>stage.clientWidth||c.y*zoom+y<0||(c.y+c.height)*zoom+y>stage.clientHeight)center(c);
 }
 function inspectCard(c){
   if(!c.fold)return inspectNode(c.nodes[0].id);
   if(c.folder&&v.packageView?.containers.has(c.folder.id)&&studio)return studio.pick(c.folder.id,false);
   if(c.step){
     show('动作分组 · '+c.segment.name,'<h3>'+c.nodes.length+' 个动作</h3>'+control('fold:'+esc(c.id),'more','展开到画布','展开到画布','jump')+
       '<p>按包内连通性折叠。组内各入口和出口不一定互通。</p>'+c.nodes.map(nodeButton).join('')+
       '<h4>内部关系 · '+c.inside.length+'</h4>'+listEdges(c.inside));
     highlight(c.id);return;
   }
   sel='';
   const f=c.folder;
   show(f?'包 · '+f.name:roles[c.role][0],'<h3>'+c.nodes.length+' 个元素</h3>'+
     control(f?'folder:'+esc(f.id):'expand:'+c.role,'more','展开组','展开到画布','jump')+
     (f?control('package:'+esc(f.id),'layers','查看包属性','包属性','jump'):'')+
     c.nodes.map(nodeButton).join('')+'<h4>组内关系 · '+c.inside.length+'</h4>'+listEdges(c.inside));
   if(f)studio.reveal(f.id);
   highlight(c.id);if(!studio&&(c.x*zoom+x<0||(c.x+c.width)*zoom+x>stage.clientWidth))center(c);
 }
 function inspectEdge(e,move=false){
   if(!e)return;
   if(studio&&!e.visual&&studio.views.info.has(e.semantic))return studio.pick(e.semantic,move&&studio.follows());
   const i=g.bundles.findIndex(l=>l.edges.includes(e));
   const active=i<0?g.owner.get(e.a).id:'';sel='';
   show('关系详情','<h3>'+esc(e.label)+'</h3><div class="path">'+esc(edgeType(e))+' · '+esc(e.kind)+'</div>'+
    (e.guard?'<p>条件　'+esc(e.guard)+'</p>':'')+'<h4>源端 '+esc(e.pa)+'</h4>'+nodeButton(displayed().byId.get(e.a))+
    '<h4>目标端 '+esc(e.pb)+'</h4>'+nodeButton(displayed().byId.get(e.b))+doc(e.doc)+meta(e));
   highlight(active,i);
 }
 function search(){
   const q=$('input').value.toLocaleLowerCase().trim();
   $('#outline').hidden=!!q;
   const matches=q?displayed().ns.filter(n=>(n.label+' '+n.doc).toLocaleLowerCase().includes(q)):[];
   $('#results').innerHTML=q?'<h4>当前视图 · '+matches.length+' 项</h4>'+matches.map(nodeButton).join(''):'';
 }
 function action(key){
   const sep=key.indexOf(':'),a=sep<0?key:key.slice(0,sep),id=key.slice(sep+1);
   if(a==='exit')return exit();
   if(a==='reload')return load();

   if(busy)return;
   if(!v)return;
   if(a==='view')return choose(views[+id]);
   if(a==='side'){$('#side').hidden=!$('#side').hidden;fit();return;}
   if(a==='mode'){
     if(perspective===id)return;
     snapshots.set(stateKey(),opened);perspective=id;near='';lastAnchor=null;
     opened=snapshots.get(stateKey())||new Set();
     return draw();
   }
   if(a==='legend')return show('业务流程图例',
     '<h3>按原生元素读图</h3><p>决策和合并分别对应 DecisionNode、MergeNode。分叉和汇合分别对应 ForkNode、JoinNode。只有这些控制节点使用专用符号。</p>'+
     '<p>普通动作的出边数只说明当前视图中显示了几条关系。标准库 start、done 只在解析到对应引用时显示。终止动作保留自身类型。</p>'+
     '<p>实线表示接续或转移。方括号内显示守卫表达式，斜线后为效果。虚线表示叠加的关联。颜色和排列位置不表示成功、失败或优先级。</p>'+
     '<p>分组、泳道和折叠区段只改变阅读方式。包泳道按包路径分列，部件泳道按动作到部件的显式分配分列，分配本身不证明实际执行。</p>');
   if(a==='overlay'){overlay=!overlay;return draw();}
   if(a==='allfold'){
     const ids=context.segments.map(s=>s.id),set=folds();
     if(ids.every(k=>set.has(k)))set.clear();else ids.forEach(k=>set.add(k));
     return draw();
   }
   if(a==='fold'){
     const set=folds(),seg=context.segments.find(s=>s.id===id);
     if(!seg)return;
     const ref=seg.members[0].node.id,old=g.owner.get(ref);
     const prev=old&&{x:x+(old.x+old.width/2)*zoom,y:y+(old.y+old.height/2)*zoom,z:zoom};
     if(set.has(id))set.delete(id);else set.add(id);
     return draw().then(ok=>{
       if(!ok||!prev||!g.owner.has(ref)||prev.z<.6)return;
       const card=g.owner.get(ref),w=stage.clientWidth,h=stage.clientHeight;
       if(prev.x<0||prev.x>w||prev.y<0||prev.y>h){center(card);return;}
       zoom=prev.z;x=prev.x-(card.x+card.width/2)*zoom;y=prev.y-(card.y+card.height/2)*zoom;paint();
     });
   }
   if(a==='package')return studio?studio.pick(id,false):action('near:'+id);
   if(a==='unfocus'){near='';highlight();outline();fit();return;}
   if(a==='near'){
     closePanel();near=id;outline();around(tree.index.get(id));return;
   }
   if(a==='folder'){
     near='';
     const f=tree.index.get(id),box=g?.boxes?.get(id);
     if(!f)return;
     if(box)lastAnchor={id,x:x+(box.x+box.width/2)*zoom,y:y+(box.y+box.height/2)*zoom,zoom};
     if(opened.has(id)){
       opened.delete(id);
       for(const k of tree.groups)if(k.path.includes(f))opened.delete(k.id);
     }else opened.add(id);
     return draw('',false,!!g?.boxes?.has(studio?.selection()));
   }
   if(a==='depth'){
     near='';
     if(perspective==='package'){
       const before=opened;
       opened=new Set(tree.groups.filter(f=>id==='3'||id==='2'&&f.path.every(a=>!tree.index.has(a.id)||before.has(a.id))).map(f=>f.id));
       return draw('',true,!!g?.boxes?.has(studio?.selection()));
     }
     const grouping=perspective==='flow'?context.contexts:v.groups;
     const candidates=Object.keys(roles).filter(k=>grouping.get(k)?.length>1);
     opened=new Set(id==='1'?[]:id==='2'?candidates.slice(0,1):candidates);
     $('#layout').value='auto';return draw('',id==='3');
   }
   if(a==='layout'){if(studio)try{localStorage.removeItem(positionKey());}catch{}return draw('',true);}
   if(a==='expand'||a==='group'){
     const members=(perspective==='flow'?context.contexts:v.groups).get(id);
     if(!members)return;
     if(members.length===1){
       const item=members[0];
       if(studio&&studio.views.info.has(item.semantic))return studio.pick(item.semantic,true);
       return inspectNode(item.id,true);
     }
     if(a==='group'&&opened.has(id))opened.delete(id);else opened.add(id);
     if(!studio&&innerWidth<980)$('#side').hidden=true;
     return draw();
   }
   if(!g)return;
   if(a==='reveal'){opened.add(displayed().byId.get(sel).role);return draw(sel);}
   if(a==='node'&&studio&&!displayed().byId.get(id)?.external)return studio.pick(displayed().byId.get(id).semantic,true);
   if(a==='node')return inspectNode(id,true);
   if(a==='edge'&&studio&&!displayed().es.find(e=>e.id===id)?.visual)return studio.pick(displayed().es.find(e=>e.id===id).semantic,true);
   if(a==='edge')return inspectEdge(displayed().es.find(e=>e.id===id),true);
   if(a==='close'){if(near){near='';outline();}closePanel();return;}
   if(a==='fit')fit();
   if(a==='reset')change(1);
   if(a==='plus'||a==='minus')change(zoom*(a==='plus'?1.25:.8));
 }
 // Opening the inspector can move the card away from the second click.
 // Delay only selections that can resize the canvas, never toolbar actions.
 let pendingPick;
 const stopPick=()=>clearTimeout(pendingPick);
 if(studio){
   watch(document,'pointerdown',stopPick,{capture:true});
   watch(document,'keydown',stopPick,{capture:true});
   signal.addEventListener('abort',stopPick,{once:true});
 }
 function clickTarget(target){
   if(!stage.isConnected||!root.contains(target))return;
   if(near&&target.closest('[data-card],[data-wire]')){near='';outline();}
   const button=target.closest('[data-act]');
   if(button)return action(button.dataset.act);
   const card=target.closest('[data-card]'),wire=target.closest('[data-wire]');
   if(card)return inspectCard(g.cards.find(c=>c.id===card.dataset.card));
   if(wire){
     const i=+wire.dataset.wire,l=g.bundles[i];
     if(l.edges.length===1&&!l.a.fold&&!l.b.fold)return inspectEdge(l.edges[0]);
     sel='';highlight('',i);
     show('组间关系','<h3>'+esc(groupName(l.a))+(l.both?' ↔ ':' → ')+esc(groupName(l.b))+'</h3><div class="path">共 '+l.edges.length+' 条，按原图方向</div>'+listEdges(l.edges));
   }
 }
 watch(root,'click',e=>{
   if(skipClick){skipClick=false;return;}
   const target=e.target;
   if(studio&&e.detail&&target.closest('[data-card],[data-wire],.frameName')&&!target.closest('button:not(.frameName)')){
     if(e.detail===2){stopPick();return;}
     if(studio.mayResize()){
       pendingPick=setTimeout(()=>clickTarget(target),290);return;
     }
   }
   clickTarget(target);
 });
 watch(root,'keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'&&(studio||!panel.hidden)){e.preventDefault();action('close');}
   if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-card],[data-wire]')){
     e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
   }
 });
 watch($('input'),'input',search);
 watch($('#layout'),'change',()=>draw('',true));
 if(studio)watch($('#swim'),'change',()=>{
   swim=$('#swim').value;
   context=processPlan(v,actors,swim);
   draw();
 });
 watch($('#routing'),'change',()=>{if(g){closePanel();renderPlane();$('#hint').textContent=$('#routing').value==='straight'?'直线可能穿过节点 · 可切换为折线':'点卡片看成员 · 点数字看关系';}});
 watch(stage,'wheel',e=>{
   e.preventDefault();const rect=stage.getBoundingClientRect();
   change(zoom*Math.exp(-Math.max(-240,Math.min(240,e.deltaY))*.0018),e.clientX-rect.left,e.clientY-rect.top);
 },{passive:false});
 watch(stage,'pointerdown',e=>{
   if(e.button!==0||stage.classList.contains('connecting')||e.target.closest('button,[data-wire]'))return;
   const card=e.target.closest('[data-card]');
   if(card){
     if(!studio||g.steps||g.frames?.length)return;
     const c=g.cards.find(i=>i.id===card.dataset.card);
     drag={x:e.clientX,y:e.clientY,c,card,ox:c.x,oy:c.y};
     card.setPointerCapture(e.pointerId);return;
   }
   drag={x:e.clientX,y:e.clientY,ox:x,oy:y,pack:e.target.closest('[data-frame]')?.dataset.frame};
   stage.setPointerCapture(e.pointerId);stage.classList.add('grab');
 });
 watch(stage,'pointermove',e=>{
   if(!drag)return;
   if(drag.c){
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
     if(Math.hypot(dx,dy)<5&&!drag.changed)return;
     drag.changed=true;
     moved(drag.c,Math.max(0,Math.round(drag.ox+dx/zoom)),Math.max(0,Math.round(drag.oy+dy/zoom)));
     drag.card.style.left=drag.c.x+'px';drag.card.style.top=drag.c.y+'px';
     $('.wires').innerHTML=markers+g.bundles.map((l,i)=>wireHTML(l,i,$('#routing').value)).join('');
     return;
   }
   if(!drag.panned&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
   drag.panned=true;
   x=drag.ox+e.clientX-drag.x;y=drag.oy+e.clientY-drag.y;paint();
 });
 watch(stage,'pointerup',e=>{
   if(drag?.changed){
     skipClick=true;setTimeout(()=>skipClick=false,0);
     try{
       localStorage.setItem(positionKey(),JSON.stringify(Object.fromEntries(g.cards.filter(c=>c.placed).map(c=>[c.id,[c.x,c.y]]))));
       $('#hint').textContent='位置已保存在本机 · 重新自动布局可复位';
     }catch{$('#hint').textContent='当前浏览器无法保存位置';}
   }else if(drag&&!drag.c&&!drag.panned&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3){
     if(studio&&drag.pack)action('package:'+drag.pack);
     else if(studio||!panel.hidden)action('close');
   }
   drag=null;stage.classList.remove('grab');
 });
 watch(stage,'pointercancel',()=>{drag=null;stage.classList.remove('grab');});
 watch(window,'resize',()=>{if(size)fit();});
 let resize;
 if(studio){
   let request=0,currentWidth=stage.clientWidth;
   function keepVisible(){
     const item=occurrence(displayed(),studio.selection());
     if(!item)return;
     const cards=(item.a?[item.a,item.b]:[item.id]).map(id=>g.owner.get(id));
     if(cards.some(c=>!c||c.fold))return;
     // Opening the inspector should not clip the selection or reset the zoom.
     function shift(min,max,limit){
       if(max-min>limit-32)return 0;
       return Math.min(0,limit-16-max)+Math.max(0,16-min);
     }
     x+=shift(Math.min(...cards.map(c=>x+c.x*zoom)),Math.max(...cards.map(c=>x+(c.x+c.width)*zoom)),currentWidth);
     y+=shift(Math.min(...cards.map(c=>y+c.y*zoom)),Math.max(...cards.map(c=>y+(c.y+c.height)*zoom)),stage.clientHeight-48);
   }
   resize=new ResizeObserver(()=>{
     const delta=stage.clientWidth-currentWidth;
     currentWidth=stage.clientWidth;
     if(size&&delta<0&&studio.follows()&&studio.selection()){
       keepVisible();paint();
     }
   });
   resize.observe(stage);
   // Build the next layout before touching the visible diagram. A failed request
   // leaves the workspace intact. An edit is not a navigation or a fit command.
   studio.refresh=async (received,target,commit)=>{
     const ticket=++seq;
     const nextTree=hierarchy(target),nextActors=performers(received);
     const plan=processPlan(target,nextActors,swim);
     const {next,dimensions}=await prepare(target,nextTree,plan);
     if(ticket!==seq||signal.aborted)throw Error('视图已切换，请重新读取模型。');
     request++;
     editing?.cancel();
     studio.views=received;views=received.filter(a=>a.ns.length);
     v=target;tree=nextTree;actors=nextActors;context=plan;
     if(!tree.index.has(near))near='';
     lastAnchor=null;sel='';
     commit();
     outline();display(next,dimensions);
     if(near)around(tree.index.get(near),false);
     else if(studio.selection())await studio.focus(studio.selection(),false);
   };
   studio.open=target=>{
     request++;
     return choose(target,true);
   };
   studio.focus=async (semantic,move=true)=>{
     const run=++request;
     if(arranging&&(!await arranging||run!==request||signal.aborted))return false;
     if(near&&semantic){near='';outline();}
     if((tree.index.has(semantic)||occurrence(v.packageView,semantic)?.packageOnly)&&move&&perspective!=='package'){
       snapshots.set(stateKey(),opened);perspective='package';
       opened=snapshots.get(stateKey())||new Set();
       if(!await draw('',false,true)||run!==request)return false;
     }
     if(semantic&&tree.root.id===semantic&&move){
       if(perspective!=='package'){snapshots.set(stateKey(),opened);perspective='package';}
       opened=new Set();return draw('',true,true);
     }
     if(perspective==='package'&&tree.index.has(semantic)){
       const f=tree.index.get(semantic);
       if(move&&!g.boxes.has(semantic)){
         f.path.filter(a=>tree.index.has(a.id)).forEach(a=>opened.add(a.id));
         if(!await draw('',false,true)||run!==request)return false;
       }
       const box=highlightPackage(semantic);
       if(box&&move)frame([box]);
       return !!box;
     }
     const item=occurrence(displayed(),semantic);
     if(!item||!g){if(g)highlight();return false;}
     const nodes=item.a?[displayed().byId.get(item.a),displayed().byId.get(item.b)]:[item];
      if(perspective==='flow'&&move&&(!overlay&&((item.a&&!isStep(item))||nodes.some(n=>!g.owner.has(n.id))))){
        overlay=true;
        if(!await draw('',false,true)||run!==request)return false;
      }
      if(nodes.some(n=>!g.owner.has(n.id))){highlight();return false;}
      if(nodes.some(n=>g.owner.get(n.id).fold)){
        if(!move){highlight();return false;}
        for(const n of nodes){
          if(perspective==='package')tree.paths.get(n.id).forEach(f=>opened.add(f.id));
          else if(perspective==='flow'&&g.owner.get(n.id).segment)folds().delete(g.owner.get(n.id).segment.id);
          else opened.add(n.role);
       }
       if(!await draw('',false,true)||run!==request)return false;
     }
     if(signal.aborted||run!==request)return false;
     if(move)currentWidth=stage.clientWidth;
     const cards=nodes.map(n=>g.owner.get(n.id));
     if(item.a){
       const i=g.bundles.findIndex(l=>l.edges.includes(item));
       highlight('',i);
       if(!move)return true;
       const [a,b]=cards;
       const pts=g.bundles[i]?.points||[];
       const left=Math.min(a.x,b.x,...pts.map(p=>p.x)),top=Math.min(a.y,b.y,...pts.map(p=>p.y));
       const width=Math.max(a.x+a.width,b.x+b.width,...pts.map(p=>p.x))-left;
       const height=Math.max(a.y+a.height,b.y+b.height,...pts.map(p=>p.y))-top;
       zoom=Math.max(.025,Math.min(1,(currentWidth-64)/width,(stage.clientHeight-98)/height));
       x=currentWidth/2-(left+width/2)*zoom;
       y=(stage.clientHeight-36)/2-(top+height/2)*zoom;paint();
     }else{
       highlight(cards[0].id);if(move)center(cards[0]);
     }
     return true;
   };
 }
 load();
 return ()=>{resize?.disconnect();abort.abort();seq++;elk?.terminateWorker();root.replaceChildren();};
}
