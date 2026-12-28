import * as T from '../lib/three.min.js';

export const SHARD_V=`precision highp float;
in vec3 position; in float light;
uniform mat4 projectionMatrix,viewMatrix;
out float brightness;
void main(){brightness=light;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
export const SHARD_F=`precision highp float;
in float brightness; uniform vec3 uSunC,uAmbT,uSun; out vec4 o;
void main(){
  vec3 al=mix(vec3(.06,.32,.43),vec3(.87,.98,1.),brightness);
  o=vec4(al*(uAmbT+uSunC*max(.0,uSun.y)),1.);
}`;

// A moving texture keeps centimetre detail independent of the island grid.
export class WinterView{
  constructor(view,mat){
    const u=view.u;
    this.data=new Uint8Array(512*512*4);
    const trail=new T.DataTexture(this.data,512,512,T.RGBAFormat,T.UnsignedByteType);
    trail.minFilter=trail.magFilter=T.LinearFilter;trail.needsUpdate=true;
    u.tTrail={value:trail};u.uTrailCenter={value:new T.Vector2()};
    u.uWinter={value:0};u.uFreeze={value:0};
    u.uBreaks={value:new Float32Array(128)};u.uBreakCount={value:0};
    const g=new T.BufferGeometry();
    const attr=n=>new T.BufferAttribute(new Float32Array(48*48*n),n).setUsage(T.DynamicDrawUsage);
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
  update(w,u,cam,freeze){
    u.uWinter.value=Number(!!w?.active);u.uFreeze.value=freeze?u.uWinter.value:0;
    this.mesh.visible=!!(u.uFreeze.value&&w.pieces.length);
    if(!w?.active)return;
    const center=u.uTrailCenter.value;
    if(this.state!==w||this.rev!==w.revision||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6){
      if(this.state!==w||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6)center.set(cam.x,cam.z);
      this.state=w;this.rev=w.revision;
      this.data.fill(0);for(const t of w.tracks)this.imprint(t,center);
      u.tTrail.value.needsUpdate=true;
    }
    u.uBreakCount.value=w.sites.length;
    w.sites.forEach((s,i)=>u.uBreaks.value.set([s.x,s.z,s.r,s.damage],4*i));
    if(this.mesh.visible)this.draw(w.pieces);
  }
  draw(pieces){
    const g=this.mesh.geometry,{position,light}=g.attributes;
    let i=0;
    const tri=(a,b,c,l)=>{for(const p of [a,b,c]){position.array.set(p,3*i);light.array[i++]=l;}};
    for(const p of pieces){
      const r=p.r*Math.min(1,p.life),c=Math.cos(p.yaw),s=Math.sin(p.yaw),a=Math.cos(p.tilt),b=Math.sin(p.tilt);
      const vertex=(x,z,y)=>[p.x+r*x*c-(r*z*a-y*b)*s,p.y+r*z*b+y*a,p.z+r*x*s+(r*z*a-y*b)*c];
      // Each tilted slab has a bevelled corner and its own outline.
      const bias=.5+.34*Math.sin(p.r*178);
      const face=y=>[vertex(1.24,-.17,y),vertex(bias,.83,y),vertex(-.79,1.1-bias*.3,y),
        vertex(-1.14,-.34,y),vertex(.25-bias,-.91,y)];
      const top=face(.02),bottom=face(-p.h);
      for(let j=1;j<4;j++){
        tri(top[0],top[j],top[j+1],.59+.29*a+.10*bias);
        tri(bottom[0],bottom[j],bottom[j+1],.32);
      }
      for(let j=0;j<5;j++){
        const k=(j+1)%5;
        tri(top[j],top[k],bottom[j],.2+j*.11);
        tri(bottom[k],bottom[j],top[k],.2+j*.11);
      }
    }
    position.needsUpdate=light.needsUpdate=true;g.setDrawRange(0,i);
  }
}
