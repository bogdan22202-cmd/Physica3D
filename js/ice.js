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
export function pattern(s){
  const rand=random(Math.imul(Math.round(s.x*127),73856093)^Math.imul(Math.round(s.z*127),19349663));
  const a=rand()*TAU,k=Math.floor(rand()*4);
  return {k,c:Math.cos(a),b:Math.sin(a)};
}
function radius(k,a){
  const f=(a/TAU+1)*N,i=Math.floor(f),u=f-i;
  return contours[k][i%N]*(1-u)+contours[k][(i+1)%N]*u;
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
    for(let i=0;i<15;i++)split(256,256,(i+rand())*TAU/15,85+rand()*190,.48+rand()*.67,2);
    // Partial transverse fractures follow weak zones around the impact.
    for(let i=0;i<21;i++){
      let a=TAU*rand(),r=18+rand()*106;
      for(let j=0,n=4+rand()*15;j<n;j++){
        const b=a+.067,R=r+(rand()-.5)*6;
        line(256+r*Math.cos(a),256+r*Math.sin(a),256+R*Math.cos(b),256+R*Math.sin(b),.18+rand()*.25,i%3===1);
        a=b;r=R;
      }
    }
  }
  return out;
}
