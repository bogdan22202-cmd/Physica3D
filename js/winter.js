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
uniform vec4 uFlex;
float bow(vec2 p){
  vec2 d=p-uFlex.xy;
  return uFlex.z*exp(-dot(d,d)*.53);
}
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
export const MAX_CHIPS=90;
export class Winter {
  constructor(data){
    this.tracks=data?.tracks?.slice(-180)||[];
    this.sites=data?.sites?.slice(-32)||[];
    this.pieces=[];this.chips=[];this.pulses=[];this.pending=[];
    this.revision=0;
    this.reset();
  }
  reset(){this.flex={x:0,z:0,v:0,depth:0};this.dx=this.dz=this.travel=0;this.side=1;}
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
  addSite(x,z){
    // Persist the seed so a saved fracture reconstructs exactly.
    const s={x,z,r:1.35,damage:0,seed:Math.floor(Math.random()*4294967296)};
    if(this.sites.length>=32)this.sites.shift();
    this.sites.push(s);
    return s;
  }
  // Damped local plate response. Motion follows the player clock, not river speed.
  bend(dt,x,z,h,load,impact=0){
    const f=this.flex;
    if(h>0){
      f.x=x;f.z=z;
      if(impact>0)f.v+=Math.min(.83,impact*.15);
    }
    const target=h>0?Math.min(.135,.018*(.13/h)**2*load):0;
    const n=Math.ceil(dt*120);
    for(let i=0;i<n;i++){
      f.v+=((target-f.depth)*185-13*f.v)*dt/n;
      f.depth=Math.max(-.025,Math.min(.16,f.depth+f.v*dt/n));
    }
    return f.depth;
  }
  // Probe the actual surface along potential crack paths before transmitting
  // a pulse. Existing weak patches are candidates even off the radial grid.
  emit(s,y,h,energy=1,hops=0){
    if(hops>=2||energy<.25)return;
    const targets=this.sites.filter(q=>q!==s&&q.damage<1&&Math.hypot(q.x-s.x,q.z-s.z)<3.9)
      .sort((a,b)=>b.damage-a.damage).slice(0,8);
    const {c,b}=pattern(s);
    for(let i=targets.length;i<8;i++){
      const a=Math.atan2(b,c)+i*Math.PI/4;
      targets.push({x:s.x+2.72*Math.cos(a),z:s.z+2.72*Math.sin(a)});
    }
    this.pulses.push({s,y,h,energy,hops,targets,age:0});
  }
  probe(points){
    const p=this.pulses.find(q=>!q.samples);
    if(p)p.targets.forEach((q,i)=>points.set([p.s.x,p.s.z,q.x,q.z],4*i));
    return p;
  }
  transmit(p,notify){
    let best=null;
    for(let i=0;i<8;i++){
      const q=p.targets[i],distance=Math.hypot(q.x-p.s.x,q.z-p.s.z);
      if(q.damage!==undefined&&!this.sites.includes(q))continue;
      if(q.damage===undefined&&this.sites.some(s=>s!==p.s&&Math.hypot(s.x-q.x,s.z-q.z)<2.35))continue;
      if(q.damage>=1||this.pending.some(e=>e.site===q))continue;
      let valid=true,y,h,vx,vz;
      for(let j=0;j<5;j++){
        const offset=(i*5+j)*4;
        const bed=p.samples[offset],d=p.samples[offset+1];
        vx=p.samples[offset+2];vz=p.samples[offset+3];y=bed+d;
        h=ice(p.s.x+(q.x-p.s.x)*(j+1)/5,p.s.z+(q.z-p.s.z)*(j+1)/5,y,d,Math.hypot(vx,vz));
        if(!h||h>.165||Math.abs(y-p.y)>.25){valid=false;break;}
      }
      if(!valid)continue;
      const damage=(q.damage||0)+p.energy*(.083/h)**2*Math.min(1,2.72/distance);
      if(damage>.32&&(!best||damage>best.damage))best={q,damage,y,h,vx,vz};
    }
    if(!best)return;
    const {q,damage,y,h,vx,vz}=best;
    const site=q.damage===undefined?this.addSite(q.x,q.z):q;
    site.damage=Math.max(site.damage,Math.min(.89,damage));
    notify('iceCrack',site);
    if(damage>=1)this.pending.push({site,y,h,vx,vz,delay:.32,energy:p.energy*.69,hops:p.hops+1});
  }
  stress(dt,notify){
    if(dt<=0||(!this.pending.length&&!this.pulses.length))return;
    for(const e of [...this.pending]){
      e.delay-=dt;
      if(e.delay>0)continue;
      this.pending.splice(this.pending.indexOf(e),1);
      if(e.site.damage>=1||!this.sites.includes(e.site))continue;
      e.site.damage=1;
      this.shatter(e.site,e.y,e.h,e.vx,e.vz);
      this.emit(e.site,e.y,e.h,e.energy,e.hops);
      notify('shatter',e.site);
    }
    for(const p of [...this.pulses]){
      p.age+=dt;
      if(p.age<.23||!p.samples)continue;
      this.pulses.splice(this.pulses.indexOf(p),1);
      if(this.sites.includes(p.s))this.transmit(p,notify);
    }
  }
  // Load follows the walker clock. River time acceleration must not amplify a footfall.
  load(x,z,y,h,vx,vz,dt,running,carrying,impact,axe=false){
    let s=this.site(x,z);
    if(s?.damage>=1)return '';
    const stress=(.115/h)**2*(running?1.45:1)*(carrying?1.65:1);
    const delta=axe ? .064/h : Math.max(0,stress-1)*dt*.84+Math.max(0,stress*impact-1)*.33;
    if(!delta)return '';
    if(!s)s=this.addSite(x,z);
    const prev=s.damage;
    s.damage=Math.min(1,prev+delta);
    if(s.damage>=1){
      this.shatter(s,y,h,vx,vz);
      this.emit(s,y,h);
      return 'shatter';
    }
    return prev===0||prev<.55&&s.damage>=.55?'iceCrack':'strain';
  }
  shatter(s,y,h,vx,vz){
    const {c,b}=pattern(s);
    const cells=fractureCells(s);
    const coreRadius=Math.max(.37,Math.min(...cells.map(c=>Math.hypot(c.x,c.z)))+.001);
    for(const cell of cells){
      const x=s.r*(cell.x*c-cell.z*b),z=s.r*(cell.x*b+cell.z*c);
      const d=Math.hypot(x,z),area=cell.area*s.r*s.r;
      const r=Math.sqrt(area/Math.PI)*.81;
      const shape=cell.points.map(([u,v])=>[(u-cell.x)*s.r/r,(v-cell.z)*s.r/r]);
      const mass=area*h*917,core=d<coreRadius*s.r;
      const impulse=Math.min(2.2,4.8/Math.sqrt(mass));
      const angle=Math.atan2(z,x),spin=Math.sin(17*angle+mass);
      // The centre is pushed down; outer slabs lever up along the cut.
      this.pieces.push({s,x:s.x+x,z:s.z+z,y,level:y,r,h,shape,faces:cell.faces,mass,
        dx:x/d*impulse*.42,dz:z/d*impulse*.42,vy:impulse*(core?-1.85:.64+.52*spin),vx,vz,
        x0:s.x+x,z0:s.z+z,yaw0:Math.atan2(b,c),rest:.085*spin*Math.min(1,.45/r),phase:9*angle,age:0,
        yaw:Math.atan2(b,c),tilt:0,spin:spin*impulse*1.55,roll:impulse*(core?4:-3),
        delay:.055+.073*d/s.r,life:75+8*spin});
    }
    this.crumble(s,y,h,vx,vz);
    this.pieces=this.pieces.slice(-MAX_FLOES);
  }
  // Мелкая крошка вдоль разломов: вылетает с брызгами и потом плавает в щелях.
  crumble(s,y,h,vx,vz){
    const hash=i=>{const v=Math.sin(i*127.1+s.x*3.7+s.z*9.2)*43758.5453;return v-Math.floor(v);};
    for(let i=0;i<30;i++){
      const a=hash(i)*2*Math.PI,d=s.r*(.10+.72*Math.sqrt(hash(i+50))),r=.022+.055*hash(i+100)**2;
      const n=3+Math.floor(3*hash(i+150)),turn=hash(i+200)*6.28;
      const shape=Array.from({length:n},(_,j)=>{const t=2*Math.PI*(j+.6*hash(i*7+j+300))/n;return [Math.cos(t),Math.sin(t)];});
      const x=s.x+d*Math.cos(a),z=s.z+d*Math.sin(a),out=.35+1.1*hash(i+250);
      this.chips.push({s,chip:true,x,z,x0:x,z0:z,yaw0:turn,y:y+.03,level:y,r,h:Math.min(h,.4*r+.012),shape,
        faces:Array.from({length:n-2},(_,j)=>[0,j+1,j+2]),mass:.02,dx:out*Math.cos(a),dz:out*Math.sin(a),
        vy:1.1+2.3*hash(i+350),vx,vz,yaw:turn,tilt:0,spin:9*(hash(i+400)-.5),roll:14*(hash(i+450)-.5),
        rest:.25*(hash(i+500)-.5),phase:turn*3,age:0,delay:.05+.10*hash(i+550),life:45+25*hash(i+600)});
    }
    this.chips=this.chips.slice(-MAX_CHIPS);
  }
  update(dt){
    if(dt<=0||(!this.pieces.length&&!this.chips.length))return;
    const n=Math.ceil(dt*60),t=dt/n;
    for(let k=0;k<n;k++){for(const list of [this.pieces,this.chips])for(const [i,p] of list.entries()){
      if(p.delay>0){p.delay-=t;continue;}
      // Вода в проломе ещё плещется после удара, потом едва дышит.
      p.age+=t;
      const slosh=Math.exp(-p.age*.55)+.10,wave=Math.sin(p.age*5.2-p.phase);
      const surface=p.level+.09*p.h+.022*slosh*wave;
      const submerged=p.y<surface;
      const wet=p.y<surface+p.h;
      p.roll+=(-(p.tilt-(p.rest+.10*slosh*Math.cos(p.age*4.3+p.phase)))*(wet?32:5)-p.roll*(wet?4:.4))*t;
      p.tilt+=p.roll*t;
      p.vy+=t*(submerged?82*(surface-p.y)-5.6*p.vy:-9.81);
      if(wet){
        p.dx+=(p.vx-p.dx)*2*t;p.dz+=(p.vz-p.dz)*2*t;
        p.spin*=1-2*t;
      }
      p.y+=t*p.vy;p.x+=t*p.dx;p.z+=t*p.dz;p.yaw+=p.spin*t;p.life-=t;
      if(!p.chip)for(let j=0;j<i;j++){
        const q=list[j],x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z);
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
    }}
    this.pieces=this.pieces.filter(p=>p.life>0);
    this.chips=this.chips.filter(p=>p.life>0);
  }
}
