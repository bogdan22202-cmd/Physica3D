// Снежная пыль: мягкие клубы, которые живут на процессоре. Ими осыпаются деревья, дымит лавина и парит капель.
import * as T from '../lib/three.min.js';
import {COMMON} from './shaders.js';
export const MAX_PUFFS=480;
const V=`precision highp float;
in vec3 position;in vec4 aP,aQ,aC;uniform mat4 viewMatrix,projectionMatrix;
out vec2 vU;out vec3 vP;out vec4 vQ,vC;out float vZ;
void main(){
  float s=sin(aQ.z),c=cos(aQ.z);vU=position.xy;vP=aP.xyz;vQ=aQ;vC=aC;
  vec4 q=viewMatrix*vec4(aP.xyz,1.);q.xy+=vec2(position.x*c-position.y*s,position.x*s+position.y*c)*aP.w;
  vZ=-q.z;vP+=vec3(0.,position.y*aP.w,0.);gl_Position=projectionMatrix*q;
}`;
// aC: цвет и насколько клуб светится сам. aQ: плотность, зерно, поворот, размер для мягкого края у земли
const F=`${COMMON}
in vec2 vU;in vec3 vP;in vec4 vQ,vC;in float vZ;out vec4 o;
uniform sampler2D tDepth;uniform vec4 uRes,uGloom;uniform vec3 uTorchC;uniform float uZN,uFireK;
void main(){
  float r=length(vU);if(r>1.)discard;
  float n=texture(tNoise,vU*.21+vQ.y).r*.62+texture(tNoise,vU*.55+vQ.y*3.1).g*.38;
  float a=vQ.x*smoothstep(1.,.18,r+(n-.5)*1.15)*smoothstep(1.,.66,r);
  float z=80000.*uZN/(40000.+uZN-(texture(tDepth,gl_FragCoord.xy*uRes.zw).r*2.-1.)*(40000.-uZN));
  a*=clamp((z-vZ)/max(vQ.w*.35,.05),0.,1.)*smoothstep(.25,1.4,vZ);
  if(a<.004)discard;
  vec3 c=vC.rgb*(uAmbT*(.78+.30*n)+uSunC*(.36+.50*max(uSun.y,0.)+.16*vU.y)*(.75+.5*n))*(1.-.98*uGloom.x)+vC.rgb*uTorchC*uGloom.y*.10/(1.+vZ*vZ*.1);
  c+=vec3(2.6,.62,.09)*vC.a*(.35+n)*uFireK;o=vec4(fog(c,vP)*a,a);
}`;
const WHITE=[1.02,1.08,1.16];
export class Puffs{
  constructor(view,mat,blend){
    const dyn=n=>new T.InstancedBufferAttribute(new Float32Array(MAX_PUFFS*n),n).setUsage(T.DynamicDrawUsage),g=this.g=new T.InstancedBufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,-1,0,1,1,0,-1,1,0]),3));
    g.setAttribute('aP',this.a=dyn(4));g.setAttribute('aQ',this.b=dyn(4));g.setAttribute('aC',this.c=dyn(4));g.instanceCount=0;
    this.mesh=view.add(view.wet,new T.Mesh(g,mat(V,F,blend)),6);this.mesh.visible=false;this.list=[];
  }
  // size: радиус в начале, grow: на сколько он растёт за секунду, sink: ускорение вниз, drag: торможение о воздух
  emit(p){
    if(this.list.length>=MAX_PUFFS)this.list.shift();
    this.list.push({vx:0,vy:0,vz:0,size:.3,grow:.4,life:1.5,alpha:.5,sink:1.2,drag:1.4,floor:-1e9,seed:Math.random(),color:WHITE,glow:0,roll:Math.random()*6.28,...p,age:0});
  }
  update(dt,wind){
    const L=this.list;if(!L.length){this.mesh.visible=false;return;}
    let n=0;const wx=wind.x*wind.z*1.8,wz=wind.y*wind.z*1.8;
    for(const p of L){
      p.age+=dt;if(p.age>=p.life)continue;
      const k=1-Math.exp(-p.drag*dt);
      p.vx+=(wx-p.vx)*k*.5;p.vz+=(wz-p.vz)*k*.5;p.vy+=-p.sink*dt-p.vy*k;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.size+=p.grow*dt;
      if(p.y<p.floor+p.size*.3){p.y=p.floor+p.size*.3;p.vy=Math.max(0,p.vy);}
      const t=p.age/p.life;
      this.a.setXYZW(n,p.x,p.y,p.z,p.size);this.b.setXYZW(n,p.alpha*Math.min(1,t*8)*(1-t)**1.3,p.seed,p.roll+t*.5,p.size);const q=p.color;this.c.setXYZW(n,q[0],q[1],q[2],p.glow*(1-t)**2);
      L[n++]=p;
    }
    L.length=n;this.g.instanceCount=n;this.mesh.visible=n>0;
    for(const a of [this.a,this.b,this.c]){a.clearUpdateRanges();a.addUpdateRange(0,n*4);a.needsUpdate=true;}
  }
}
