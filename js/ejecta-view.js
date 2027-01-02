import * as T from '../lib/three.min.js';
import {PREC} from './fullscreen.js';
import {WORLD} from './island.js';

// Один пакет рисования. При высокой детализации показываем выборку
// траекторий, но физика переносит все порции.
function cloud(sim,f){
  const stride=Math.ceil(f.packets.length/1500),n=Math.ceil(f.packets.length/stride)*24;
  const g=new T.BufferGeometry();
  const attr=(name,width)=>{
    const b=new T.BufferAttribute(new Float32Array(n*width),width);
    g.setAttribute(name,b);return b;
  };
  const pos=attr('position',3),speed=attr('motion',4),color=attr('tint',3),shape=attr('corner',3);
  const points=[[1,.14,.12],[-.1,.28,1],[-.85,-.06,-.18],[.2,-.15,-.76],[-.12,.83,.16],[.14,-.84,.05]];
  let k=0;
  for(let i=0;i<f.packets.length;i+=stride){
    const p=f.packets[i],size=Math.cbrt(p.amount*sim.L**2*stride)*(.22+.28*((i*.75487)%1));
    const x=(p.x+f.x+.5)*sim.L-WORLD/2,z=(p.z+f.z+.5)*sim.L-WORLD/2;
    const shade=.6+.4*((i*.51)%1);
    for(const j of [0,1,4,1,2,4,2,3,4,3,0,4,1,0,5,2,1,5,3,2,5,0,3,5]){
      pos.setXYZ(k,x,p.y,z);speed.setXYZW(k,p.vx,p.vy,p.vz,p.time);
      const [a,b,c]=points[j];
      shape.setXYZ(k,a*size,b*size,c*size);
      const light=shade*(1+.36*b+.18*c);
      color.setXYZ(k++,light*(.29+.31*p.sand+.19*p.clay-.09*p.stone),
        light*(.18+.28*p.sand),light*(.10+.14*p.sand+.07*p.stone));
    }
  }
  const mat=new T.RawShaderMaterial({glslVersion:T.GLSL3,side:T.DoubleSide,uniforms:{age:{value:0}},
    vertexShader:PREC+`in vec3 position,corner,tint;in vec4 motion;
    uniform mat4 projectionMatrix,viewMatrix; uniform float age;out vec3 vColor;
    void main(){
      vColor=tint;
      if(age>=motion.w){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec3 p=position+motion.xyz*age;
      p.y-=4.905*age*age;
      float a=motion.x*.8+age*(2.+.18*motion.y);
      vec3 d=corner;
      d.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*d.xy;
      gl_Position=projectionMatrix*viewMatrix*vec4(p+d,1.);
    }`,
    fragmentShader:PREC+`in vec3 vColor;out vec4 o;void main(){o=vec4(vColor,1.);}`});
  const mesh=new T.Mesh(g,mat);
  mesh.frustumCulled=false;
  return mesh;
}
export function drawEjecta(view,sim){
  const meshes=view.flightMeshes ||= new Map();
  for(const [f,mesh] of meshes)if(!sim.flights.includes(f)){
    view.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    meshes.delete(f);
  }
  for(const f of sim.flights){
    if(!meshes.has(f))meshes.set(f,view.add(view.scene,cloud(sim,f),3));
    meshes.get(f).material.uniforms.age.value=sim.time-f.start;
  }
}
