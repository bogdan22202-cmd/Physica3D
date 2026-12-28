import {pattern,fractureMap} from './ice.js';
import * as T from '../lib/three.min.js';

export const SHARD_V=`precision highp float;
in vec3 position; in float light;
uniform mat4 projectionMatrix,viewMatrix;
out float brightness;out vec3 world;
void main(){brightness=light;world=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
export const SHARD_F=`precision highp float;
in float brightness;in vec3 world; uniform vec3 uSunC,uAmbT,uSun; out vec4 o;
void main(){
  vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
  float sheen=pow(max(0.,dot(normal,normalize(uSun+vec3(.1,.9,.3)))),24.);
  float fleck=fract(52.982*fract(dot(floor(world.xz*95.),vec2(.06711,.00584))));
  vec3 al=mix(vec3(.018,.112,.20),vec3(.48,.85,.94),brightness*brightness);
  al+=vec3(.67,.89,1.)*(sheen*.36+smoothstep(.94,1.,fleck)*.09+smoothstep(.92,1.,brightness)*.63);
  o=vec4(al*(uAmbT+uSunC*max(.0,uSun.y)),1.);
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
    const fracture=new T.DataTexture(fractureMap(),1024,1024,T.RGBAFormat,T.UnsignedByteType);
    fracture.minFilter=fracture.magFilter=T.LinearFilter;fracture.needsUpdate=true;
    u.tFracture={value:fracture};u.uPattern={value:new Float32Array(128)};
    u.uBreaks={value:new Float32Array(128)};u.uBreakCount={value:0};
    const g=new T.BufferGeometry();
    const attr=n=>new T.BufferAttribute(new Float32Array(48*132*n),n).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',attr(3));g.setAttribute('light',attr(1));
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
    if(this.state!==w)for(const site of w.sites)this.progress.set(site,site.damage);
    const center=u.uTrailCenter.value;
    if(this.state!==w||this.rev!==w.revision||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6){
      if(this.state!==w||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6)center.set(cam.x,cam.z);
      this.state=w;this.rev=w.revision;
      this.data.fill(0);for(const t of w.tracks)this.imprint(t,center);
      u.tTrail.value.needsUpdate=true;
    }
    u.uBreakCount.value=w.sites.length;
    w.sites.forEach((s,i)=>{
      const {k,c,b}=pattern(s);
      u.uPattern.value.set([c,b,.25+.5*(k%2),.25+.5*(k>>1)],4*i);
      // A crack can propagate over several frames. A hole must open at once.
      const amount=s.damage>=1?1:Math.min(s.damage,(this.progress.get(s)||0)+dt*2.7);
      this.progress.set(s,amount);
      u.uBreaks.value.set([s.x,s.z,s.r,amount],4*i);
    });
    if(this.mesh.visible)this.draw(w.pieces);
  }
  draw(pieces){
    const g=this.mesh.geometry,{position,light}=g.attributes;
    let i=0;
    const tri=(a,b,c,l)=>{for(const p of [a,b,c]){position.array.set(p,3*i);light.array[i++]=l;}};
    for(const p of pieces){
      const r=p.r*Math.min(1,p.life),c=Math.cos(p.yaw),s=Math.sin(p.yaw),a=Math.cos(p.tilt),b=Math.sin(p.tilt);
      const vertex=(x,z,y)=>[p.x+r*x*c-(r*z*a-y*b)*s,p.y+r*z*b+y*a,p.z+r*x*s+(r*z*a-y*b)*c];
      const face=(scale,y)=>p.shape.map(([x,z])=>vertex(x*scale,z*scale,y));
      const height=p.h*Math.min(1,p.life),lip=Math.min(.018,height*.24);
      const top=face(.91,.02),edge=face(1,.02-lip),bottom=face(1,.02-height);
      const n=top.length;
      for(let j=1;j<n-1;j++){
        tri(top[0],top[j],top[j+1],.52+.28*a);
        tri(bottom[0],bottom[j],bottom[j+1],.34);
      }
      for(let j=0;j<n;j++){
        const k=(j+1)%n,l=.18+.21*Math.cos(p.yaw+j);
        tri(top[j],top[k],edge[j],.99);
        tri(edge[k],edge[j],top[k],.96);
        tri(edge[j],edge[k],bottom[j],l);
        tri(bottom[k],bottom[j],edge[k],l+.06);
      }
    }
    position.needsUpdate=light.needsUpdate=true;g.setDrawRange(0,i);
  }
}
