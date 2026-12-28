import {pattern,paintFracture,TILE,COLS,ROWS,MAX_VERTICES} from './ice.js';
import {MAX_CHIPS} from './winter.js';
import {COMMON} from './shaders.js';
import {ICE_GLSL} from './ice-look.js';
import {WORLD} from './island.js';
import * as T from '../lib/three.min.js';

export const SHARD_V=`precision highp float;
in vec3 position; in float light; in vec2 rest;
uniform mat4 projectionMatrix,viewMatrix;
out float brightness;out vec3 world;out vec2 home;
void main(){brightness=light;world=position;home=rest;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
// Верх льдины берёт узор с того места поля, откуда она откололась.
export const SHARD_F=`${COMMON}${ICE_GLSL}
in float brightness;in vec3 world;in vec2 home;
uniform sampler2D tLight; uniform int uTier;
out vec4 o;
void main(){
  vec3 V=normalize(uCam-world),n=normalize(cross(dFdx(world),dFdy(world)));
  if(dot(n,V)<0.)n=-n;
  float li=texture(tLight,world.xz/${WORLD.toFixed(1)}+.5).x;
  vec2 pw=fwidth(home);
  vec3 c;
  // On top faces the attribute carries 1 + the slab thickness in metres.
  if(brightness>1.){
    float h=brightness-1.;
    Ice skin=iceSkin(home,iceShift(V,h),h,max(pw.x,pw.y),.45,uTier>1?3:uTier>0?2:1);
    // Расколотый лёд полон мелких трещин и потому светлее целого.
    skin.al=mix(skin.al,vec3(.42,.62,.69),.05+.13*texture(tNoise,home*.6).r);
    skin.slope+=n.xz/max(n.y,.25);
    c=iceLight(skin,V,li,vec3(0.),0.);
  }else{
    float k=brightness;
    vec3 al=mix(vec3(.020,.120,.160),vec3(.27,.62,.70),smoothstep(.0,.75,k));
    al=mix(al,vec3(.84,.94,1.),smoothstep(.72,1.,k));
    al*=.62+.76*texture(tNoise,vec2((home.x+home.y)*1.9,k*.21+home.x*.3)).r;
    // Свет проходит сквозь скол, поэтому теневая сторона не чернеет.
    c=al*(uAmbT+uSunC*li*(max(0.,dot(n,uSun))*.75+.25*max(uSun.y,0.)));
    c+=uSunC*li*pow(max(dot(n,normalize(V+uSun)),0.),120.)*.8;
  }
  o=vec4(fog(c,world),1.);
}`;

// A moving texture keeps centimetre detail independent of the island grid.
export class WinterView{
  constructor(view,mat){
    const u=view.u;
    this.progress=new WeakMap();
    this.data=new Uint8Array(512*512*4);
    const trail=new T.DataTexture(this.data,512,512,T.RGBAFormat,T.UnsignedByteType);
    trail.minFilter=trail.magFilter=T.LinearFilter;trail.needsUpdate=true;
    u.tTrail={value:trail};u.uTrailCenter={value:new T.Vector2()};
    u.uWinter={value:0};u.uFreeze={value:0};
    this.slots=[];
    u.uFlex={value:new T.Vector4()};
    const fracture=new T.DataTexture(new Uint8Array(TILE*TILE*COLS*ROWS*4),TILE*COLS,TILE*ROWS,T.RGBAFormat,T.UnsignedByteType);
    fracture.minFilter=fracture.magFilter=T.LinearFilter;fracture.needsUpdate=true;
    u.tFracture={value:fracture};u.uPattern={value:new Float32Array(128)};
    u.uBreaks={value:new Float32Array(128)};u.uBreakCount={value:0};
    u.uAge={value:new Float32Array(32).fill(99)};this.age=new WeakMap();u.uTier??={value:view.tier??2};
    const g=new T.BufferGeometry();
    const attr=n=>new T.BufferAttribute(new Float32Array((MAX_VERTICES+MAX_CHIPS*78)*n),n).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',attr(3));g.setAttribute('light',attr(1));g.setAttribute('rest',attr(2));
    this.mesh=view.add(view.wet,new T.Mesh(g,mat(SHARD_V,SHARD_F,{side:T.DoubleSide})),3);
    this.mesh.visible=false;
  }
  imprint(t,center){
    const x=(t.x-center.x)*16+256,z=(t.z-center.y)*16+256;
    const c=Math.cos(t.yaw),s=Math.sin(t.yaw);
    for(let i=Math.max(0,Math.floor(x)-5);i<Math.min(512,x+5);i++){
      for(let j=Math.max(0,Math.floor(z)-5);j<Math.min(512,z+5);j++){
        const a=i+.5-x,b=j+.5-z,u=c*a-s*b,v=s*a+c*b;
        const d=Math.min(Math.hypot(u,(v+1.2)*.67),Math.hypot(u*1.22,v-1.75));
        const k=(j*512+i)*4;
        this.data[k]=Math.max(this.data[k],Math.min(255,255*(1.78-d)));
      }
    }
  }
  update(w,u,cam,freeze,dt=1/60){
    u.uWinter.value=Number(!!w?.active);u.uFreeze.value=freeze?u.uWinter.value:0;
    this.mesh.visible=!!(u.uFreeze.value&&w.pieces.length);
    if(!w?.active)return;
    if(this.state!==w)for(const site of w.sites){this.progress.set(site,site.damage);this.age.set(site,99);}
    const f=w.flex;
    u.uFlex.value.set(f.x,f.z,f.depth,f.v);
    const center=u.uTrailCenter.value;
    if(this.state!==w||this.rev!==w.revision||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6){
      if(this.state!==w||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6)center.set(cam.x,cam.z);
      this.state=w;this.rev=w.revision;
      this.data.fill(0);for(const t of w.tracks)this.imprint(t,center);
      u.tTrail.value.needsUpdate=true;
    }
    u.uBreakCount.value=w.sites.length;
    w.sites.forEach((s,i)=>{
      const {c,b}=pattern(s);
      let slot=this.slots.indexOf(s);
      if(slot<0){
        slot=this.slots.findIndex(old=>!w.sites.includes(old));
        if(slot<0)slot=this.slots.length;
        this.slots[slot]=s;
        paintFracture(u.tFracture.value.image.data,slot,s);
        u.tFracture.value.needsUpdate=true;
      }
      u.uPattern.value.set([c,b,(slot%COLS+.5)/COLS,(Math.floor(slot/COLS)+.5)/ROWS],4*i);
      // A crack can propagate over several frames. A hole must open at once.
      const amount=s.damage>=1?1:Math.min(s.damage,(this.progress.get(s)||0)+dt*2.7);
      this.progress.set(s,amount);
      u.uBreaks.value.set([s.x,s.z,s.r,amount],4*i);
      const age=s.damage>=1?(this.age.get(s)??0)+dt:0;
      this.age.set(s,age);u.uAge.value[i]=Math.min(99,age);
    });
    if(this.mesh.visible)this.draw(w.chips.length?w.pieces.concat(w.chips):w.pieces);
  }
  draw(pieces){
    const g=this.mesh.geometry,{position,light,rest}=g.attributes;
    let i=0;
    const put=(p,l,q)=>{position.array.set(p,3*i);rest.array.set(q,2*i);light.array[i++]=l;};
    for(const p of pieces){
      const fade=Math.min(1,p.life/3),r=p.r*fade,c=Math.cos(p.yaw),s=Math.sin(p.yaw),a=Math.cos(p.tilt),b=Math.sin(p.tilt);
      const vertex=(x,z,y)=>[p.x+r*x*c-(r*z*a-y*b)*s,p.y+r*z*b+y*a,p.z+r*x*s+(r*z*a-y*b)*c];
      const face=(scale,y)=>p.shape.map(([x,z])=>vertex(x*scale,z*scale,y));
      const height=p.h*fade,lip=Math.min(.014,height*.2);
      const top=face(p.chip?.90:.975,.008+lip),edge=face(1,.008),bottom=face(p.chip?.9:.985,.008+lip-height);
      const c0=Math.cos(p.yaw0),s0=Math.sin(p.yaw0);
      const home=p.shape.map(([x,z])=>[p.x0+p.r*(x*c0-z*s0),p.z0+p.r*(x*s0+z*c0)]);
      const n=top.length;
      for(const [j,k,m] of p.faces){
        for(const v of [j,k,m])put(top[v],p.chip?.9:1+p.h,home[v]);
        for(const v of [j,k,m])put(bottom[v],.05,home[v]);
      }
      for(let j=0;j<n;j++){
        const k=(j+1)%n,A=home[j],B=home[k];
        put(top[j],1,A);put(top[k],1,B);put(edge[j],.86,A);
        put(edge[k],.86,B);put(edge[j],.86,A);put(top[k],1,B);
        put(edge[j],.74,A);put(edge[k],.74,B);put(bottom[j],.02,A);
        put(bottom[k],.02,B);put(bottom[j],.02,A);put(edge[k],.74,B);
      }
    }
    for(const attr of [position,light,rest]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,i*attr.itemSize);
      attr.needsUpdate=true;
    }
    g.setDrawRange(0,i);
  }
}
