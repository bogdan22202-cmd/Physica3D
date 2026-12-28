// One 256px atlas tile per damage site. Mesh and texture use the same cuts.
export const TILE=256, COLS=8, ROWS=4;
const TAU=2*Math.PI, N=96;
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function contour(k){
  const rand=random(983+k*1753);
  const major=Array.from({length:12},()=>.78+.39*rand());
  return Array.from({length:N},(_,i)=>{
    const j=i>>3,t=(i%8)/8;
    return major[j]*(1-t)+major[(j+1)%12]*t+.106*(rand()-.5);
  });
}
// Ear clipping preserves concave edges on the top and bottom of each slab.
function triangulate(points){
  const indices=points.map((_,i)=>i),faces=[];
  while(indices.length>3){
    const ear=indices.findIndex((j,n)=>{
      const i=indices[(n+indices.length-1)%indices.length],k=indices[(n+1)%indices.length];
      const a=points[i],b=points[j],c=points[k];
      if(turn(a,b,c)<=1e-10)return false;
      if(indices.some(l=>l!==i&&l!==j&&l!==k&&turn(a,b,points[l])>=0&&
        turn(b,c,points[l])>=0&&turn(c,a,points[l])>=0))return false;
      faces.push([i,j,k]);return true;
    });
    if(ear<0)throw Error('Invalid ice fracture');
    indices.splice(ear,1);
  }
  faces.push(indices);
  return faces;
}
function cell(points){
  let twice=0,x=0,z=0;
  points.forEach(([a,b],i)=>{
    const [c,d]=points[(i+1)%points.length],w=a*d-b*c;
    twice+=w;x+=(a+c)*w;z+=(b+d)*w;
  });
  return {points,faces:triangulate(points),x:x/(3*twice),z:z/(3*twice),area:twice/2};
}
const polar=(a,r)=>[r*Math.cos(a),r*Math.sin(a)];
// Split existing faces along wandering paths. Every point on a seam is
// shared by its two faces, including junctions where a later split stops.
const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function validCut(poly,path){
  const a=path[0],b=path.at(-1);
  let inside=false;
  const [x,y]=path[1];
  for(let j=0;j<poly.length;j++){
    const p=poly[j],q=poly[(j+1)%poly.length];
    if((p[1]>y)!==(q[1]>y)&&x<(q[0]-p[0])*(y-p[1])/(q[1]-p[1])+p[0])inside=!inside;
    for(let i=1;i<path.length;i++){
      const u=path[i-1],v=path[i];
      if((u===a&&(p===a||q===a))||(v===b&&(p===b||q===b)))continue;
      if(turn(p,q,u)*turn(p,q,v)<=0&&turn(u,v,p)*turn(u,v,q)<=0)return false;
    }
  }
  return inside;
}
function build(k){
  const radii=contour(k);
  const rand=random(8531+k*983);
  const outside=radii.map((r,i)=>polar(i*TAU/N,r)),rimPoints=new Set(outside);
  const paths=[],pieces=[],origin=[0,0];
  function fault(a,b){
    const dx=b[0]-a[0],dy=b[1]-a[1],steps=Math.max(4,Math.round(Math.hypot(dx,dy)*19));
    const bend=(rand()-.5)*.28;
    const points=[a];
    for(let j=1;j<steps;j++){
      const t=j/steps;
      const offset=bend*Math.sin(t*Math.PI)+(rand()-.5)*.88/steps;
      // Main cracks stay inside disjoint angular wedges, even at the impact.
      const w=a===origin?.23*t*Math.tanh(offset/(.23*t)):offset;
      points.push([a[0]+t*dx-w*dy,a[1]+t*dy+w*dx]);
    }
    points.push(b);
    return points;
  }
  // A few dominant faults start at the impact. Secondary cuts branch
  // between existing cracks without a prescribed radius or angle.
  const starts=[0];
  for(let i=0;i<200&&starts.length<5+k%3;i++){
    const n=Math.floor(rand()*N);
    if(starts.every(i=>Math.min(Math.abs(i-n),N-Math.abs(i-n))>=8))starts.push(n);
  }
  starts.sort((a,b)=>a-b);
  const primary=starts.map(i=>fault(origin,outside[i]));
  paths.push(...primary);
  primary.forEach((path,i)=>{
    const j=(i+1)%primary.length,end=j?starts[j]:N;
    pieces.push(cell([...path.slice(0,-1),...outside.slice(starts[i],end),...[...primary[j]].reverse().slice(0,-1)]));
  });
  for(let attempt=0;pieces.length<18&&attempt<600;attempt++){
    const weights=pieces.map(p=>p.area**1.5);
    let ticket=rand()*weights.reduce((a,b)=>a+b,0);
    const idx=weights.findIndex(w=>(ticket-=w)<=0);
    const {points,area}=pieces[idx],n=points.length;
    const i=Math.floor(rand()*n),j=(i+Math.floor(n*(.19+rand()*.62)))%n;
    const a=points[i],b=points[j];
    if(a===origin||b===origin||rimPoints.has(a)&&rimPoints.has(b))continue;
    const path=fault(a,b);
    if(!validCut(points,path))continue;
    const arc=(u,v)=>points.concat(points).slice(u,u<v?v:v+n);
    const left=cell([...arc(i,j),...[...path].reverse().slice(0,-1)]);
    const right=cell([...arc(j,i),...path.slice(0,-1)]);
    if(Math.min(left.area,right.area)<Math.max(.025,.15*area))continue;
    pieces.splice(idx,1,left,right);
    paths.push(path);
  }
  if(pieces.length!==18||pieces.some(p=>p.points.length>128||p.faces.some(([a,b,c])=>
    turn(p.points[a],p.points[b],p.points[c])<=0)))return null;
  return {pieces,paths,rimPoints,outside,radii};
}
const cache=new WeakMap();
function network(s){
  if(cache.has(s))return cache.get(s);
  let key=s.seed??pattern(s).k,net;
  for(let attempt=0;attempt<8&&!net;attempt++){
    try{net=build(key);}catch(e){if(e.message!=='Invalid ice fracture')throw e;}
    key=(key+2654435769)>>>0;
  }
  net??=build(0);
  cache.set(s,net);
  return net;
}
export const fractureCells=s=>network(s).pieces;
export const MAX_FLOES=54;
// At most 128 points per polygon. The total across a whole network is
// much smaller, but reserve enough even for maximum-sized individual faces.
export const MAX_VERTICES=MAX_FLOES*(18*128-12);
export function pattern(s){
  const rand=random(Math.imul(Math.round(s.x*127),73856093)^Math.imul(Math.round(s.z*127),19349663));
  const a=rand()*TAU,k=Math.floor(rand()*4);
  return {k,c:Math.cos(a),b:Math.sin(a)};
}
function radius(radii,a){
  const f=(a/TAU+1)*N,i=Math.floor(f),u=f-i;
  // Intersection of a radial ray with the straight mesh edge.
  const r=radii[i%N],q=radii[(i+1)%N],da=TAU/N;
  return r*q*Math.sin(da)/(q*Math.sin((1-u)*da)+r*Math.sin(u*da));
}
export function rim(s,x,z){
  const {c,b}=pattern(s);
  return s.r*radius(network(s).radii,Math.atan2(z*c-x*b,x*c+z*b));
}
export function paintFracture(out,slot,s){
  const {paths,rimPoints,outside,radii}=network(s);
  const rand=random(78439+(s.seed??pattern(s).k)*346);
  const stride=TILE*COLS,base=(slot%COLS)*TILE+Math.floor(slot/COLS)*TILE*stride;
  const index=(x,y)=>(base+y*stride+x)*4;
  // R fracture core, G bruised halo, B buried hairlines, A signed rim.
  for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
    const dx=2*x+1-256,dy=2*y+1-256;
    const d=Math.hypot(dx,dy)-100*radius(radii,Math.atan2(dy,dx));
    const at=index(x,y);out[at]=out[at+1]=out[at+2]=0;
    out[at+3]=Math.max(0,Math.min(255,128+3*d));
  }
  function line(x,y,X,Y,width,buried,opacity=1){
    x*=.5;y*=.5;X*=.5;Y*=.5;width*=.64;
    const dx=X-x,dy=Y-y,len=dx*dx+dy*dy||1;
    const pad=4.5*width+2.4; // широкий ореол: по нему шейдер рисует ровную тонкую линию
    for(let j=Math.max(1,Math.floor(Math.min(y,Y)-pad));j<=Math.min(TILE-2,Math.max(y,Y)+pad);j++)
      for(let i=Math.max(1,Math.floor(Math.min(x,X)-pad));i<=Math.min(TILE-2,Math.max(x,X)+pad);i++){
        const u=i+.5-x,v=j+.5-y,t=Math.max(0,Math.min(1,(u*dx+v*dy)/len));
        const d=Math.hypot(u-t*dx,v-t*dy),p=index(i,j),ch=p+(buried?2:0);
        out[ch]=Math.max(out[ch],opacity*Math.min(255,255*(width+.55-d)));
        out[p+1]=Math.max(out[p+1],opacity*200*(1-d/pad));
      }
  }
  function split(x,y,a,length,w,depth){
    const n=Math.ceil(length/5),step=length/n;
    let heading=a;
    for(let i=0;i<n;i++){
      if(i%4===0)heading=.63*heading+.37*a+(rand()-.5)*.86;
      const turn=heading+(rand()-.5)*.54;
      const X=x+Math.cos(turn)*step,Y=y+Math.sin(turn)*step;
      if(Math.hypot(X-256,Y-256)>248)break;
      const width=w*(1-.84*i/n);
      line(x,y,X,Y,width,depth===0);
      if(depth&&i>1&&rand()<.16)
        split(x,y,heading+(rand()<.5?-1:1)*(.37+rand()*.94),length*(.12+rand()*.38),width*.63,depth-1);
      x=X;y=Y;
    }
  }

  const stroke=([x,z],[X,Z],w,alpha=1)=>line(256+100*x,256+100*z,256+100*X,256+100*Z,w,false,alpha);
  // The perimeter is a hairline until the ice drops away.
  outside.forEach((p,i)=>stroke(p,outside[(i+1)%N],.82,.53+rand()*.27));
  for(const path of paths){
    const major=path[0][0]===0&&path[0][1]===0;
    const width=major?1.13:.51+rand()*.33;
    for(let i=1;i<path.length;i++){
      const [x,z]=path[i],prev=path[i-1],angle=Math.atan2(z-prev[1],x-prev[0]);
      stroke(prev,path[i],Math.max(.62,width*(1-.28*i/path.length)));
      if(rand()<.33)split(256+100*x,256+100*z,angle+(rand()<.5?-1:1)*(.4+.8*rand()),8+rand()*38,.53,0);
    }
    for(const end of [path,[...path].reverse()]){
      const [p,q]=end;
      if(!rimPoints.has(p))continue;
      const [x,z]=p;
      split(256+100*x,256+100*z,Math.atan2(z-q[1]+z,x-q[0]+x),45+rand()*129,.64+rand()*.52,2);
    }
  }
  // Shallow stress veins run beyond the rim without cutting more slabs.
  for(let i=0;i<23;i++){
    const [x,z]=outside[Math.floor(rand()*N)],a=Math.atan2(z,x)+(rand()-.5)*1.9;
    split(256+x*100,256+z*100,a,23+rand()*87,.38+rand()*.41,1);
  }
}
