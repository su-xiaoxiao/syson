// SPDX-License-Identifier: EPL-2.0
import {connect} from './graph.js?v=6.10';
import {route} from './routes.js?v=6.2';

export {isStep,flow,arrangeFlow} from './activity.js?v=6.2';
const hues=['#3164ce','#008170','#8753ba','#ad6411','#096d98','#5163a4'];
// Use semantic identity. A diagram may expose only a subset of a package's members.
export function hierarchy(view){
 view=view.packageView||view;
 const top={children:[],direct:[],nodes:view.ns}, index=new Map(), paths=new Map();
 for(const n of view.ns){
   let parent=top;
   const path=[];
   for(const meta of n.packages||[]){
     if(!index.has(meta.id)){
       const group={id:meta.id,name:meta.name,meta,nodes:[],direct:[],children:[],path:[...path]};
       parent.children.push(group);index.set(meta.id,group);
     }
     parent=index.get(meta.id);parent.nodes.push(n);path.push(parent);
   }
   parent.direct.push(n);paths.set(n.id,path);
 }
 const root=!view.containers&&!top.direct.length&&top.children.length===1&&top.children[0].children.length?top.children[0]:top;
 const groups=[];
 function visit(group,depth,color){
   group.children.sort((a,b)=>(a.meta.order-b.meta.order)||a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
   group.children.forEach((child,i)=>{
     child.depth=depth;child.color=color||hues[i%hues.length];groups.push(child);
     visit(child,depth+1,child.color);
   });
 }
 visit(root,0);
 if(root!==top)index.delete(root.id);
 for(const [id,path] of paths)paths.set(id,path.filter(f=>f!==root));
 return {root,groups,index,paths};
}

export function packages(view,tree,open){
 const cards=[],owner=new Map(),frames=[],boxes=new Map();
 function add(c){
   cards.push(c);
   for(const n of c.nodes)owner.set(n.id,c);
   return c;
 }
 function build(f){
   const box={id:'pkg-'+f.id,folder:f,nodes:f.nodes,inside:[],role:'other'};
   boxes.set(f.id,box);
   if(!open.has(f.id))return add(Object.assign(box,{fold:true,width:240,height:156}));
   frames.push(box);
   box.children=contents(f);
   return box;
 }
 function contents(f){
   return [...f.children.map(build),...f.direct.map(n=>add({id:n.id,nodes:[n],role:n.role,inside:[],width:216,height:84}))];
 }
 const children=contents(tree.root);
 return {...connect(view.packageView||view,cards,owner,true),frames,boxes,children};
}

// Fixed sibling order keeps unrelated groups in their slots when the user opens a branch.
function layoutGrid(children,mode,level){
 const length=children.length;
 for(const c of children)if(c.children){
   const s=layoutGrid(c.children,mode,level+1);
   c.width=s.width+72;c.height=s.height+108;
 }
 const hub=!level&&mode==='auto'&&length===5&&children.every(c=>c.folder);
 const cols=mode==='right'? Math.min(5,length):mode==='down'?Math.min(2,Math.ceil(length/6)):
    Math.max(1,Math.ceil(Math.sqrt(length*.79)));
 const dx=144,dy=level?84:96;
 const slots=children.map((_,i)=>hub?[[0,0],[1,0],[1,2],[0,2],[0,1]][i]:[i%cols,Math.floor(i/cols)]);
 const widths=[],heights=[];
 children.forEach((c,i)=>{
   const [x,y]=slots[i];
   widths[x]=Math.max(widths[x]||0,hub&&i===4?Math.max(0,(c.width-dx)/2):c.width);
   if(hub&&i===4)widths[1]=Math.max(widths[1],widths[0]);
   heights[y]=Math.max(heights[y]||0,c.height);
 });
 const sum=(a,d)=>a.reduce((x,y)=>x+y+d,0);
 const width=sum(widths,dx)-dx,height=sum(heights,dy)-dy;
 children.forEach((c,i)=>{
   const [x,y]=slots[i];
   c.x=hub&&i===4?(width-c.width)/2:sum(widths.slice(0,x),dx)+(widths[x]-c.width)/2;
   c.y=sum(heights.slice(0,y),dy)+(heights[y]-c.height)/2;
 });
 return {width,height};
}
function offset(children,x,y){
 for(const c of children){
   c.x+=x;c.y+=y;
   if(c.children)offset(c.children,c.x+36,c.y+72);
 }
}
export function arrangePackages(g,mode){
 const extent=layoutGrid(g.children,mode,0);
 offset(g.children,60,48);
 const size={width:extent.width+120,height:extent.height+96};
 route(g,size,g.bundles);
 return size;
}
