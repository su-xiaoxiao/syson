// SPDX-License-Identifier: EPL-2.0
// Load lazily so unmodified SysON editing does not load a project archive.
const editorPath = /^\/projects\/([\da-f-]{36})\/edit(?:\/([\da-f-]{36}))?\/?$/i;
const route = () => location.pathname.match(editorPath);
function studioUrl(project,view){
  const url=new URL('/reader/studio.html',location.origin);
  if(project)url.searchParams.set('project',project);
  if(view)url.searchParams.set('view',view);
  return url.href;
}
// The native project list loads asynchronously and replaces its rows on search or paging.
const homeLink=document.createElement('a');
homeLink.href=studioUrl();
homeLink.textContent='进入 Studio →';
homeLink.title='打开新版 SysON Studio 项目库';
homeLink.style.cssText='margin-left:12px;padding:4px 12px;border-radius:6px;background:#fff;color:#302b5c;font:600 13px/19px system-ui;text-decoration:none;white-space:nowrap';
function syncProjects(){
  const logo=document.querySelector('header[data-testid="navigation-bar"] a[href="/"]');
  if(logo && homeLink.previousElementSibling!==logo)logo.after(homeLink);
  for(const row of document.querySelectorAll('tbody[data-testid="projects"] tr')){
    const match=row.querySelector('a[href^="/projects/"]')?.pathname.match(editorPath);
    const more=row.querySelector('button[data-testid="more"]');
    let link=row.querySelector('a[data-studio-project]');
    if(!match || !more){link?.remove();continue;}
    if(!link){
      link=document.createElement('a');
      link.dataset.studioProject='';
      link.textContent='用 Studio 打开';
      link.style.cssText='margin-right:8px;color:#2455c5;font:500 13px system-ui;white-space:nowrap;text-decoration:none';
      more.before(link);
    }
    const href=studioUrl(match[1],match[2]);
    if(link.href!==href)link.href=href;
  }
}
const projectsObserver=new MutationObserver(syncProjects);
const launch=document.createElement('button');
launch.type='button';
launch.textContent='阅读模式';
launch.title='分层阅读当前视图';
launch.style.cssText='position:fixed;bottom:14px;left:48px;z-index:1100;box-shadow:0 2px 9px #192e6420;border:1px solid #c4d2fa;color:#2455c5;background:#f3f7ff;border-radius:9px;padding:8px 15px;cursor:pointer;font:600 13px system-ui';
const dialog=document.createElement('dialog');
dialog.setAttribute('aria-label','SysON 分层阅读');
dialog.style.cssText='margin:0;padding:0;width:100%;height:100%;max-width:none;max-height:none;border:0;overflow:hidden;background:#fafbfe;color:#25354d';
const shadow=document.createElement('div');
shadow.style.height='100%';dialog.append(shadow);
const root=shadow.attachShadow({mode:'open'});
const studio=launch.cloneNode();
studio.textContent='Studio ↗';studio.title='使用独立建模工作台打开';
studio.style.left='145px';
studio.onclick=()=>{const r=route();if(r)location.href=studioUrl(r[1],r[2]);};
document.body.append(launch,studio,dialog);
let closeReader=()=>{}, current='', pending=false;
function exit(){
  closeReader(); dialog.close();
  const u=new URL(location.href);
  if(u.searchParams.has('reader')){u.searchParams.delete('reader');history.replaceState(history.state,'',u);}
}
dialog.oncancel=e=>{e.preventDefault();exit();};
async function enter(){
  const match=route();
  if(!match?.[2] || dialog.open||pending)return;
  dialog.showModal();
  pending=true;
  root.innerHTML='<div style="margin:15vh auto;text-align:center;font:16px system-ui">正在启动阅读模式…</div>';
  try{
    const reader=await import('./reader.js');
    if(dialog.open)closeReader=reader.mount(root,match[1],match[2],exit);
  }catch(err){
    console.error(err);
    root.innerHTML='<button style="margin:20px">加载失败，返回原生编辑器</button>';
    root.querySelector('button').onclick=exit;
  }finally{pending=false;}
}
launch.onclick=()=>{
  const url=new URL(location.href);url.searchParams.set('reader','1');
  history.replaceState(history.state,'',url);enter();
};
function sync(){
  if(current===location.pathname)return;
  current=location.pathname;
  projectsObserver.disconnect();
  if(/^\/(?:projects\/?)?$/.test(current)){
    syncProjects();
    projectsObserver.observe(document.getElementById('root'),{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
  }else homeLink.remove();
  const match=route();
  launch.hidden=!match?.[2];
  studio.hidden=!match;
  if(dialog.open)exit();
  if(match?.[2]&&new URL(location.href).searchParams.get('reader')==='1')enter();
}
sync();
window.addEventListener('popstate',sync);
setInterval(sync,800);
