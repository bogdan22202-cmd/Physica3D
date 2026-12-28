// Four impact patterns, rotated per site. CPU collisions use the same perimeter
// that is baked into the signed distance channel of the fracture texture.
const TAU=2*Math.PI, N=96, TILE=512;
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
const contours=Array.from({length:4},(_,k)=>{
  const rand=random(983+k*1753);
  const major=Array.from({length:12},()=>.78+.39*rand());
  return Array.from({length:N},(_,i)=>{
    const j=i>>3,t=(i%8)/8;
    return major[j]*(1-t)+major[(j+1)%12]*t+.106*(rand()-.5);
  });
});
// A shared network of radial and transverse seams. Joining the same paths
// in reverse gives neighbouring slabs exactly coincident cut faces.
function triangulate(points){
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const indices=points.map((_,i)=>i),faces=[];
  while(indices.length>3){
    const ear=indices.findIndex((j,n)=>{
      const i=indices[(n+indices.length-1)%indices.length],k=indices[(n+1)%indices.length];
      const a=points[i],b=points[j],c=points[k];
      if(cross(a,b,c)<=1e-10)return false;
      if(indices.some(l=>l!==i&&l!==j&&l!==k&&cross(a,b,points[l])>=0&&
        cross(b,c,points[l])>=0&&cross(c,a,points[l])>=0))return false;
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
const networks=contours.map((radii,k)=>{
  const rand=random(8531+k*983);
  const outside=radii.map((r,i)=>polar(i*TAU/N,r));
  const cuts=Array.from({length:12},(_,i)=>8*i+Math.floor(5*rand()));
  const mid=cuts.map(i=>polar((i+rand()*2-1)*TAU/N,.28+.26*rand()));
  function fault(a,b,n){
    const x=b[0]-a[0],z=b[1]-a[1];
    return Array.from({length:n},(_,j)=>{
      const t=j/n,w=j?(rand()-.5)*.094:0;
      return [a[0]+x*t-z*w,a[1]+z*t+x*w];
    }).concat([b]);
  }
  const spokes=cuts.map((i,j)=>fault(mid[j],outside[i],7));
  const arcs=mid.map((p,i)=>fault(p,mid[(i+1)%12],4));
  const core=mid.map(p=>fault([0,0],p,6));
  const pieces=[];
  const join=(...paths)=>cell(paths.flatMap(path=>path.slice(0,-1)));
  for(let i=0;i<12;i++){
    const j=(i+1)%12;
    const edge=outside.concat(outside).slice(cuts[i],(j?cuts[j]:cuts[0]+N)+1);
    pieces.push(join(spokes[i],edge,[...spokes[j]].reverse(),[...arcs[i]].reverse()));
    if(i%2===0)pieces.push(join(core[i],arcs[i],arcs[j],[...core[(i+2)%12]].reverse()));
  }
  return {pieces,spokes,outside};
});
export const fractureCells=s=>networks[pattern(s).k].pieces;
export const MAX_FLOES=54;
export const MAX_VERTICES=MAX_FLOES*Math.max(...networks.flatMap(net=>net.pieces.map(p=>18*p.points.length-12)));
export function pattern(s){
  const rand=random(Math.imul(Math.round(s.x*127),73856093)^Math.imul(Math.round(s.z*127),19349663));
  const a=rand()*TAU,k=Math.floor(rand()*4);
  return {k,c:Math.cos(a),b:Math.sin(a)};
}
function radius(k,a){
  const f=(a/TAU+1)*N,i=Math.floor(f),u=f-i;
  // Intersection of a radial ray with the straight mesh edge.
  const r=contours[k][i%N],q=contours[k][(i+1)%N],da=TAU/N;
  return r*q*Math.sin(da)/(q*Math.sin((1-u)*da)+r*Math.sin(u*da));
}
export function rim(s,x,z){
  const {k,c,b}=pattern(s);
  return s.r*radius(k,Math.atan2(z*c-x*b,x*c+z*b));
}
export function fractureMap(){
  const out=new Uint8Array(TILE*TILE*16);
  for(let k=0;k<4;k++){
    const rand=random(78439+k*346),base=(k%2)*TILE+(k>>1)*TILE*TILE*2;
    const index=(x,y)=>(base+y*TILE*2+x)*4;
    // R fracture core, G bruised halo, B buried hairlines, A signed rim.
    for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
      const dx=x+.5-256,dy=y+.5-256;
      const d=Math.hypot(dx,dy)-100*radius(k,Math.atan2(dy,dx));
      out[index(x,y)+3]=Math.max(0,Math.min(255,128+3*d));
    }
    function line(x,y,X,Y,width,buried){
      const dx=X-x,dy=Y-y,len=dx*dx+dy*dy||1;
      const pad=4*width+1;
      for(let j=Math.max(1,Math.floor(Math.min(y,Y)-pad));j<=Math.min(510,Math.max(y,Y)+pad);j++)
        for(let i=Math.max(1,Math.floor(Math.min(x,X)-pad));i<=Math.min(510,Math.max(x,X)+pad);i++){
          const u=i+.5-x,v=j+.5-y,t=Math.max(0,Math.min(1,(u*dx+v*dy)/len));
          const d=Math.hypot(u-t*dx,v-t*dy),p=index(i,j),ch=p+(buried?2:0);
          out[ch]=Math.max(out[ch],Math.min(255,255*(width+.44-d)));
          out[p+1]=Math.max(out[p+1],200*(1-d/pad));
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
    const {spokes,pieces}=networks[k];
    // Hairlines continue into intact ice. Only full-depth cuts mark the slab.
    for(const path of spokes){
      const [x,z]=path.at(-1);
      split(256+100*x,256+100*z,Math.atan2(z,x),40+rand()*108,.53+rand()*.49,2);
    }
    for(const {points} of pieces)points.forEach(([x,z],i)=>{
      const [X,Z]=points[(i+1)%points.length];
      line(256+100*x,256+100*z,256+100*X,256+100*Z,.81,false);
    });
  }
  return out;
}
