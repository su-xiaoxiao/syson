// SPDX-License-Identifier: EPL-2.0
// Load lazily so unmodified SysON editing does not load a project archive.
const route = () => location.pathname.match(/^\/projects\/([\da-f-]{36})\/edit\/([\da-f-]{36})\/?$/i);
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
studio.onclick=()=>{const r=route();if(r)location.href='/reader/studio.html?'+new URLSearchParams({project:r[1],view:r[2]});};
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
  if(!match || dialog.open||pending)return;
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
  launch.hidden=studio.hidden=!route();
  if(dialog.open)exit();
  if(route()&&new URL(location.href).searchParams.get('reader')==='1')enter();
}
sync();
window.addEventListener('popstate',sync);
setInterval(sync,800);
