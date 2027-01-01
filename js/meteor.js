import * as T from '../lib/three.min.js';
import {PREC} from './fullscreen.js';

// Масштаб в метрах. Даже на грубой сетке должны поместиться дно и вал.
export function trajectory(x,y,z,cell,random=Math.random,energy=1){
  const azimuth=random()*Math.PI*2, angle=(32+random()*46)*Math.PI/180;
  const power=Math.max(.125,Math.min(4,Number(energy)||1)), scale=Math.cbrt(power);
  const radius=Math.max(60*scale,cell*4.5), depth=Math.max(60,cell*4.5)*scale*(.31+.17*Math.sin(angle));
  const dx=Math.cos(azimuth),dz=Math.sin(azimuth);
  return {x,y,z,power,dx,dz,angle,radius,depth,stretch:1+.42*Math.cos(angle),time:-1.85};
}
export function position(m,t){
  const d=Math.max(0,-t)*m.radius*5;
  return [m.x-m.dx*d*Math.cos(m.angle),m.y+d*Math.sin(m.angle),m.z-m.dz*d*Math.cos(m.angle)];
}
// Преграды за границей кратера получают один импульс при проходе фронта.
export function shockRadius(t){return t<0?0:.46+2.1*Math.min(t,1.8);}
export function range(m,x,z){
  const a=x-m.x,b=z-m.z;
  return Math.hypot((a*m.dx+b*m.dz)/m.stretch,b*m.dx-a*m.dz)/m.radius;
}

// Один пакет треугольников для раскалённого ядра, хвоста и выброса породы.
export function meteorView(view){
  const count=214,g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(count*18),3);
  const data=new T.BufferAttribute(new Float32Array(count*24),4);
  g.setAttribute('position',pos);g.setAttribute('color',data);
  const mat=new T.RawShaderMaterial({glslVersion:T.GLSL3,transparent:true,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation,
    vertexShader:PREC+`in vec3 position;in vec4 color;uniform mat4 projectionMatrix,viewMatrix;
    out vec2 uv;out vec3 glow;
    void main(){
      vec2 corners[6]=vec2[6](vec2(-1,-1),vec2(1,-1),vec2(1,1),vec2(-1,-1),vec2(1,1),vec2(-1,1));
      uv=corners[gl_VertexID%6];glow=color.rgb;
      vec4 p=viewMatrix*vec4(position,1.);p.xy+=uv*color.a;gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:PREC+`in vec2 uv;in vec3 glow;out vec4 o;
    void main(){float r=dot(uv,uv);float f=max(0.,1.-r);f*=f;
      o=vec4(glow*f,min(.92,f*.75));}`});
  const mesh=view.add(view.scene,new T.Mesh(g,mat),4);mesh.frustumCulled=false;
  return m=>{
    mesh.visible=!!m;if(!m)return;
    let n=0;
    const dot=(x,y,z,r,a,b,c)=>{
      for(let j=0;j<6;j++){pos.setXYZ(n,x,y,z);data.setXYZW(n++,a,b,c,r);}
    };
    const t=m.time,R=m.radius,k=1/Math.max(.05,view.exp);
    if(t<0){
      for(let i=48;i>=0;i--){
        const u=i/48,p=position(m,t-u*.54),f=(1-u)**2*k;
        dot(...p,R*(.23-.17*u),f*3.5,f*(1-u)*.67,.035*f);
      }
      dot(...position(m,t),R*.128,28*k,16*k,6*k);
    }else{
      // Расходящийся фронт взрыва. После прохода не подпитывает волну.
      if(t<1.8){
        const radius=R*shockRadius(t),fade=k*(1-t/1.8)**2;
        for(let i=0;i<96;i++){
          const a=i*Math.PI/48,r=radius*(1+.012*Math.sin(a*7));
          dot(m.x+Math.cos(a)*r,m.y+R*(.17+.12*t),m.z+Math.sin(a)*r,
              R*.115+r*.035,fade*1.92,fade*1.78,fade*1.54);
        }
      }
      const flash=Math.exp(-t*5)*k;
      if(t<.85)dot(m.x,m.y+R*.14,m.z,R*(.38+t*2.6),22*flash,8*flash,2*flash);
      for(let i=0;i<110;i++){
        const a=i*2.39996,j=(i*37%109)/109,d=R*t*(.58+1.52*j),h=t*(.63+(i*17%71)/60-t*.94);
        if(h<-.28)continue;
        const f=k*Math.exp(-t*3.2);
        dot(m.x+Math.sin(a)*d,m.y+R*h,m.z+Math.cos(a)*d,R*(.019+j*.037),f*12,f*3.3,f*.48);
      }
    }
    g.setDrawRange(0,n);pos.needsUpdate=data.needsUpdate=true;
  };
}
