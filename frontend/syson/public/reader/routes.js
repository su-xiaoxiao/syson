// SPDX-License-Identifier: EPL-2.0
import {caption} from './graph.js?v=6.2';

// Orthogonal routing on a shared grid. Package borders are permeable, headers and nodes are not.
export function route(graph,size,links){
 if(!links.length)return;
 const step=12,cols=Math.ceil(size.width/step)+1,rows=Math.ceil(size.height/step)+1;
 const count=cols*rows,block=new Uint8Array(count),traffic=new Uint16Array(count);
 const price=new Float64Array(count),from=new Int32Array(count);
 const point=i=>({x:i%cols*step,y:Math.floor(i/cols)*step});
 const rect=(x,y,w,h)=>({x,y,w,h});
 const obstacles=[],labels=[];
 function occupy(c,h=c.height){
   obstacles.push(rect(c.x,c.y,c.width,h));
   for(let j=Math.ceil((c.y-6)/step);j<=(c.y+h+6)/step;j++)
    for(let i=Math.ceil((c.x-6)/step);i<=(c.x+c.width+6)/step;i++)block[i+j*cols]=1;
 }
 graph.cards.forEach(c=>occupy(c));
 for(const f of graph.frames||[])occupy(f,f.headerHeight||40);
 function ports(c){
   const out=new Map();
   function place(x,y,dx,dy){
     const i=Math.round(x/step)+Math.round(y/step)*cols;
     const k=i+dx+dy*cols;
     if(!block[k])out.set(k,{x:dx?x:Math.round(x/step)*step,y:dy?y:Math.round(y/step)*step});
     else if(!block[k+dx+dy*cols])out.set(k+dx+dy*cols,{x:dx?x:Math.round(x/step)*step,y:dy?y:Math.round(y/step)*step});
   }
   for(const f of [.5,.25,.75,.375,.625,.125,.875]){
     const x=c.x+c.width*f,y=c.y+c.height*f;
     place(x,c.y,0,-1);place(x,c.y+c.height,0,1);
     place(c.x,y,-1,0);place(c.x+c.width,y,1,0);
   }
   return out;
 }
 function path(a,b){
   const start=ports(a),ends=ports(b);
   // Prefer center ports for the forward sequence. Leave room for side branches.
   if(a.step&&b.step&&((a.x===b.x&&b.y-a.y===192)||(a.y===b.y&&b.x-a.x===396))){
     const vertical=a.x===b.x;
     const p=vertical?{x:a.x+a.width/2,y:a.y+a.height}:{x:a.x+a.width,y:a.y+a.height/2};
     const q=vertical?{x:p.x,y:b.y}:{x:b.x,y:p.y};
     for(let i=0;i<=Math.abs(q.x-p.x)+Math.abs(q.y-p.y);i+=step)
       traffic[Math.round((p.x+(vertical?0:i))/step)+cols*Math.round((p.y+(vertical?i:0))/step)]++;
     return [p,q];
   }
   if(a===b)return [{x:a.x+a.width,y:a.y+24},{x:a.x+a.width+24,y:a.y+24},{x:a.x+a.width+24,y:a.y+60},{x:a.x+a.width,y:a.y+60}];
   const heap=[];
   price.fill(Infinity);
   function put(i,cost,parent){
     if(cost>=price[i])return;
     price[i]=cost;from[i]=parent;
     const {x,y}=point(i);
     const score=cost+(Math.max(b.x-x,x-b.x-b.width,0)+Math.max(b.y-y,y-b.y-b.height,0))/step;
     let j=heap.length;
     while(j&&heap[(j-1)>>1].score>score){heap[j]=heap[(j-1)>>1];j=(j-1)>>1;}
     heap[j]={i,cost,score};
   }
   function take(){
     const top=heap[0],last=heap.pop();
     if(heap.length){
       let j=0;
       while(2*j+1<heap.length){
         let k=2*j+1;
         if(k+1<heap.length&&heap[k+1].score<heap[k].score)k++;
         if(heap[k].score>=last.score)break;
         heap[j]=heap[k];j=k;
       }
       heap[j]=last;
     }
     return top;
   }
   for(const i of start.keys())put(i,traffic[i]*7,-1);
   while(heap.length){
     const {i,cost}=take();
     if(cost>price[i])continue;
     if(ends.has(i)){
       let k=i;
       const result=[ends.get(i)];
       while(k>=0){
         result.push(point(k));traffic[k]++;
         if(from[k]<0)result.push(start.get(k));
         k=from[k];
       }
       const pts=[];
       for(const p of result.reverse()){
         const u=pts.at(-2),v=pts.at(-1);
         if(u&&((u.x===v.x&&p.x===v.x)||(u.y===v.y&&p.y===v.y)))pts.pop();
         pts.push(p);
       }
       return pts;
     }
     for(const delta of [-1,1,-cols,cols]){
       const j=i+delta;
       if(j<0||j>=count||block[j]||(Math.abs(delta)===1&&Math.floor(i/cols)!==Math.floor(j/cols)))continue;
       const turn=from[i]>=0&&i-from[i]!==delta;
       put(j,cost+1+(turn?4:0)+traffic[j]*6,i);
     }
   }
   throw Error('没有可用的连线路径');
 }
 function labelBox(l,title){
   const width=text=>Math.max(46,[...text].reduce((w,c)=>w+(c.charCodeAt(0)>255?12:7),16));
   const lines=[];
   const horizontal=l.points.length===2&&l.points[0].y===l.points[1].y;
   const max=horizontal?Math.min(296,Math.max(96,Math.abs(l.points[0].x-l.points[1].x)-12)):296;
   let line='';
   for(const token of title.split(/(\s+|(?<=\.))/)){
     if(l.step&&line&&width(line+token)>max){lines.push(line.trimEnd());line='';}
     if(line||token.trim())line+=token;
   }
   if(line)lines.push(line);
   return {lines,w:Math.max(46,...lines.map(width)),h:22+Math.max(0,lines.length-1)*15};
 }
 function locate(points,{w,h}){
   let best;
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i],len=Math.hypot(a.x-b.x,a.y-b.y);
     const samples=Math.max(2,Math.min(48,2*Math.ceil(len/16)));
     for(let j=1;j<samples;j++)for(const offset of (a.y===b.y?[0,h/2-2,2-h/2]:[0])){
       const t=j/samples,rawX=a.x+(b.x-a.x)*t;
       const x=Math.max(w/2+4,Math.min(rawX,size.width-w/2-4)),y=a.y+(b.y-a.y)*t+offset;
       const hit=r=>x+w/2+3>r.x&&x-w/2-3<r.x+r.w&&y+h/2+3>r.y&&y-h/2-3<r.y+r.h;
       const score=-Math.abs(offset)-Math.abs(x-rawX)*.1+len*Math.min(t,1-t)-(obstacles.some(hit)?10000:0)-(labels.some(hit)?5000:0)-(y<h/2||y>size.height-h/2?2000:0);
       if(!best||score>best.score)best={x,y,score};
     }
   }
   labels.push(rect(best.x-w/2,best.y-h/2,w,h));
   return best;
 }
 for(const l of graph.bundles)if(l.step&&l.center)labels.push(rect(l.center.x-48,l.center.y-12,96,24));
 for(const l of links){
   l.points=path(l.a,l.b);
   const title=caption(l);
   if(title){l.tagBox=labelBox(l,title);l.center=locate(l.points,l.tagBox);}
 }
}
