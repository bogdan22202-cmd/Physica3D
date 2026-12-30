import * as T from '../lib/three.min.js';
import {LIMIT,size} from './debris.js';
import {WORLD} from './island.js';
import {PREC} from './fullscreen.js';
import {boulder} from "./veg.js";
const base=boulder(1,1);
const unit=Float32Array.from({length:base.index.count*3},(_,i)=>
  base.attributes.position.array[3*base.index.array[Math.floor(i/3)]+i%3]);
export const buffer=()=>new Float32Array(unit.length*LIMIT);
export function triangles(bodies,out,centers){
  let off=0;
  for(const p of bodies){
    const r=size(p);if(!r)continue;
    const yaw=p.yaw??0,co=Math.cos(yaw),si=Math.sin(yaw);
    const a=Math.cos(p.angle),b=Math.sin(p.angle);
    for(let j=0;j<unit.length;j+=3){
      const stone=p.stone||0;
      const angular=v=>v*(1-stone)+stone*Math.sign(v)*Math.abs(v)**.59;
      const x=angular(unit[j]),y=angular(unit[j+1]),z=angular(unit[j+2]);
      const scale=r*(1+.15*Math.sin(x*8+y*6+z*3+p.r*4)+.07*Math.sin(z*9-y*4));
      const along=(a*x+b*y*.83)*scale;
      if(centers){centers[off]=p.x;centers[off+1]=p.z;centers[off+2]=stone;}
      out[off++]=p.x+co*along-si*z*scale*.93;
      out[off++]=(a*y*.83-b*x)*scale+.51*r+(p.lift||0);
      out[off++]=p.z+si*along+co*z*scale*.93;
    }
  }
  return off;
}
export function debrisView(scene,mat){
  const data=buffer(),centers=buffer(),geo=new T.BufferGeometry();
  geo.setAttribute('anchor',new T.BufferAttribute(centers,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('position',new T.BufferAttribute(data,3).setUsage(T.DynamicDrawUsage));
  const mesh=new T.Mesh(geo,mat(PREC+`
    in vec3 position,anchor;uniform mat4 viewMatrix,projectionMatrix;
    uniform sampler2D tHa,tH;uniform float uMix;out vec3 w;out float mineral;
    void main(){
      mineral=anchor.z;w=position;vec2 q=anchor.xy/${WORLD.toFixed(1)}+.5;
      w.y+=mix(textureLod(tHa,q,0.).y,textureLod(tH,q,0.).y,uMix);
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
    }`,PREC+`
    in vec3 w;in float mineral;uniform vec3 uSunC,uAmbT,uSun;uniform sampler2D tNoise;out vec4 color;
    void main(){
      vec3 n=normalize(cross(dFdx(w),dFdy(w)));
      float grain=texture(tNoise,w.xz*.47+w.y*.09).g;
      vec3 soil=mix(vec3(.055,.023,.012),vec3(.255,.128,.062),grain);
      vec3 rock=mix(vec3(.056,.058,.067),vec3(.34,.31,.27),grain);
      soil=mix(soil,rock,mineral);
      color=vec4(soil*(uAmbT*.68+uSunC*max(0.,dot(n,uSun))),1.);
    }`));
  mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  return bodies=>{
    const n=bodies?.length?triangles(bodies,data,centers):0;
    mesh.visible=n>0;if(!n)return;
    geo.setDrawRange(0,n/3);geo.attributes.position.needsUpdate=true;geo.attributes.anchor.needsUpdate=true;
  };
}
