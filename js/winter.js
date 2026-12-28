import {rim,pattern,fractureCells,MAX_FLOES} from './ice.js';
// Metres, seconds. Keep the surface functions in sync with WINTER_GLSL.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function snow(x,z,y,d){
  return (.51+.24*Math.sin(.23*x+.14*z)+.17*Math.cos(.38*z-.1*x))*smooth(0,1,y)*(1-smooth(0,.05,d));
}
export function ice(x,z,y,d,speed){
  if(y<.4 || d<.08)return 0;
  const h=(.15+.073*Math.sin(.3*x)+.05*Math.cos(.42*z))*(1-smooth(.25,1.65,speed));
  return h<.025?0:h;
}
export const WINTER_GLSL=`
uniform float uWinter,uFreeze;
float snowDepth(vec2 p,float y,float d){
  return (.51+.24*sin(.23*p.x+.14*p.y)+.17*cos(.38*p.y-.1*p.x))*smoothstep(0.,1.,y)*(1.-smoothstep(0.,.05,d));
}
float iceDepth(vec2 p,float y,float d,float speed){
  if(y<.4||d<.08)return 0.;
  float h=(.15+.073*sin(.3*p.x)+.05*cos(.42*p.y))*(1.-smoothstep(.25,1.65,speed));
  return h<.025?0.:h;
}`;
export function material(a,wood){
  if(wood)return 'wood';
  if(a[1]>.035)return 'splash';
  if(a[35]<.12)return 'rock';
  if(a[36]>.3)return 'grass';
  if(a[34]>.34)return 'gravel';
  return a[33]>.4?'sand':'earth';
}
export class Winter {
  constructor(data){
    this.tracks=data?.tracks?.slice(-180)||[];
    this.sites=data?.sites?.slice(-32)||[];
    this.pieces=[];
    this.revision=0;
    this.reset();
  }
  reset(){this.dx=this.dz=this.travel=0;this.side=1;}
  save(){return {tracks:this.tracks.slice(),sites:this.sites.map(s=>({...s}))};}
  stamp(x,z,yaw){
    this.side*=-1;
    this.tracks.push({x:x+.115*this.side*Math.cos(yaw),z:z-.115*this.side*Math.sin(yaw),yaw});
    if(this.tracks.length>180)this.tracks.shift();
    this.revision++;
  }
  packed(x,z){return this.tracks.some(t=>(x-t.x)**2+(z-t.z)**2<.105);}
  site(x,z){
    let nearest=null,best=Infinity;
    for(const s of this.sites){
      const dx=x-s.x,dz=z-s.z,d=Math.hypot(dx,dz);
      if(s.damage>=1){
        if(d<1.3*s.r&&d<rim(s,dx,dz))return s;
      }else if(d<best&&d<s.r&&d<rim(s,dx,dz)){nearest=s;best=d;}
    }
    return nearest;
  }
  // Load follows the walker clock. River time acceleration must not amplify a footfall.
  load(x,z,y,h,vx,vz,dt,running,carrying,impact,axe=false){
    let s=this.site(x,z);
    if(s?.damage>=1)return '';
    const stress=(.115/h)**2*(running?1.45:1)*(carrying?1.65:1);
    const delta=axe ? .064/h : Math.max(0,stress-1)*dt*.84+Math.max(0,stress*impact-1)*.33;
    if(!delta)return '';
    if(!s){
      s={x,z,r:1.35,damage:0};
      if(this.sites.length>=32)this.sites.shift();
      this.sites.push(s);
    }
    const prev=s.damage;
    s.damage=Math.min(1,prev+delta);
    if(s.damage>=1){
      this.shatter(s,y,h,vx,vz);
      return 'shatter';
    }
    return prev===0||prev<.55&&s.damage>=.55?'iceCrack':'strain';
  }
  shatter(s,y,h,vx,vz){
    const {c,b}=pattern(s);
    for(const cell of fractureCells(s)){
      const x=s.r*(cell.x*c-cell.z*b),z=s.r*(cell.x*b+cell.z*c);
      const d=Math.hypot(x,z),area=cell.area*s.r*s.r;
      const r=Math.sqrt(area/Math.PI)*.81;
      const shape=cell.points.map(([u,v])=>[(u-cell.x)*s.r/r,(v-cell.z)*s.r/r]);
      const mass=area*h*917,core=d<.37*s.r;
      const impulse=Math.min(2.2,4.8/Math.sqrt(mass));
      const angle=Math.atan2(z,x),spin=Math.sin(17*angle+mass);
      // The centre is pushed down; outer slabs lever up along the cut.
      this.pieces.push({s,x:s.x+x,z:s.z+z,y,level:y,r,h,shape,faces:cell.faces,mass,
        dx:x/d*impulse*.42,dz:z/d*impulse*.42,vy:impulse*(core?-1.85:.64+.52*spin),vx,vz,
        yaw:Math.atan2(b,c),tilt:0,spin:spin*impulse*1.55,roll:impulse*(core?4:-3),
        delay:.055+.073*d/s.r,life:10+2*spin});
    }
    this.pieces=this.pieces.slice(-MAX_FLOES);
  }
  update(dt){
    if(!this.pieces.length||dt<=0)return;
    const n=Math.ceil(dt*60),t=dt/n;
    for(let k=0;k<n;k++)for(const [i,p] of this.pieces.entries()){
      if(p.delay>0){p.delay-=t;continue;}
      const surface=p.level+.09*p.h;
      const submerged=p.y<surface;
      const wet=p.y<surface+p.h;
      p.roll+=(-p.tilt*(wet?32:5)-p.roll*(wet?4:.4))*t;
      p.tilt+=p.roll*t;
      p.vy+=t*(submerged?82*(surface-p.y)-5.6*p.vy:-9.81);
      if(wet){
        p.dx+=(p.vx-p.dx)*2*t;p.dz+=(p.vz-p.dz)*2*t;
        p.spin*=1-2*t;
      }
      p.y+=t*p.vy;p.x+=t*p.dx;p.z+=t*p.dz;p.yaw+=p.spin*t;p.life-=t;
      for(let j=0;j<i;j++){
        const q=this.pieces[j],x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z);
        if(q.delay>0||!d||d>=p.r+q.r||Math.abs(p.y-q.y)>(p.h+q.h)*.5)continue;
        const f=q.mass/(p.mass+q.mass),k=(p.r+q.r-d)/d;
        p.x-=x*k*f;p.z-=z*k*f;q.x+=x*k*(1-f);q.z+=z*k*(1-f);
        const impulse=Math.max(0,(p.dx-q.dx)*x+(p.dz-q.dz)*z)*1.24/(d*d);
        p.dx-=impulse*x*f;p.dz-=impulse*z*f;q.dx+=impulse*x*(1-f);q.dz+=impulse*z*(1-f);
      }
      const x=p.x-p.s.x,z=p.z-p.s.z,d=Math.hypot(x,z),limit=rim(p.s,x,z)-p.r;
      if(d>limit){
        const impulse=1.4*Math.max(0,p.dx*x+p.dz*z)/(d*d);
        p.dx-=x*impulse;p.dz-=z*impulse;p.x=p.s.x+x*limit/d;p.z=p.s.z+z*limit/d;
      }
    }
    this.pieces=this.pieces.filter(p=>p.life>0);
  }
}
