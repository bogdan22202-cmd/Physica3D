// Прозрачные ледяные стены и падающие сосульки. Рисуются после воды: сквозь блок видно и берег, и воду, и соседнюю стену.
import * as T from '../lib/three.min.js';
import {icy} from './build.js';
const V=`precision highp float;in vec3 position,aN;in vec4 aQ;uniform mat4 viewMatrix,projectionMatrix;out vec3 vP,vN;out vec4 vQ;
void main(){vP=position;vN=aN;vQ=aQ;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
// vQ: место на грани в метрах от середины и половины её сторон. Отсюда расстояние до шва.
const F=(COMMON)=>`${COMMON}
in vec3 vP,vN;in vec4 vQ;uniform sampler2D tScene;uniform vec4 uRes;uniform mat4 viewMatrix;out vec4 o;
void main(){
  vec3 W=uCam-vP;float dist=length(W);W/=dist;if(dot(vN,W)<0.)discard;vec3 n=normalize(vN);
  vec2 q=n.y>.7||n.y<-.7?vP.xz:abs(n.x)>.7?vP.zy:vP.xy;
  float a=texture(tNoise,q*.23+n.xy).r,b=texture(tNoise,q*.9+.3).g,c=texture(tNoise,q*3.7).r;
  vec2 e2=vQ.zw-abs(vQ.xy);float rim=min(e2.x,e2.y);
  float seam=1.-smoothstep(.006,.030+.03*c,rim),soft=1.-smoothstep(.0,.13,rim);
  // Плоскость распила чуть волнистая: блик и вид сквозь неё плывут.
  vec3 bump=vec3(a-.5,b-.5,c-.5)*.24;n=normalize(n+bump+soft*.12*vec3(sign(vQ.x),0.,sign(vQ.x)));
  float nv=abs(dot(n,W)),Fr=.04+.96*pow(1.-clamp(nv,0.,1.),5.);
  vec2 suv=gl_FragCoord.xy*uRes.zw,off=(viewMatrix*vec4(n-normalize(vN),0.)).xy*.09;
  vec3 seen=texture(tScene,clamp(suv+off,uRes.zw,1.-uRes.zw)).rgb;
  // Внутри: белые прослойки и трещинки, глубже к середине блока лёд чище.
  float milk=smoothstep(.48,.80,a*.55+b*.45),web=smoothstep(.030,.0,abs(texture(tNoise,q*.61+.17).r-.5))*smoothstep(.45,.65,b);
  vec3 L=uAmbT*(.75+.25*n.y)+uSunC*(max(dot(n,uSun),0.)*.55+.22+.35*pow(max(dot(-W,uSun),0.),4.))+fireLit(vP,n)*1.6;
  float body=clamp(.20+.34*milk+.40*web+.50*seam+.20*soft,0.,.96);
  vec3 al=mix(vec3(.24,.60,.74),vec3(.82,.94,1.),clamp(milk*.6+seam+web*.6,0.,1.));
  vec3 R=reflect(-W,n);R.y=abs(R.y)+.01;
  vec3 col=al*L*body+seen*vec3(.55,.86,.95)*(1.-body)*.28;
  float al_=1.-(1.-body)*.70;
  col=mix(col,sky(R),Fr*.7);al_=mix(al_,1.,Fr*.7);
  col+=uSunC*pow(max(dot(n,normalize(W+uSun)),0.),260.)*2.2;
  o=vec4(fog(col,vP),al_);
}`;
const H=.44,ROWS=5,T_=.11; // высота ряда и половина толщины
export function iceShape(parts,drops,cam){
  const P=[],N=[],Q=[],quad=(a,b,c,d,n,w,h)=>{for(const [v,x,y] of [[a,-1,-1],[b,1,-1],[c,1,1],[a,-1,-1],[c,1,1],[d,-1,1]]){P.push(...v);N.push(...n);Q.push(x*w,y*h,w,h);}};
  const far=parts.map(p=>({p,d:Math.hypot(p.x-cam.x,p.z-cam.z)})).sort((a,b)=>b.d-a.d); // дальние рисуются первыми
  for(const {p} of far){
    const X=p.ax==='x',r=n=>{const v=Math.sin(n*12.99+p.x*7.1+p.z*3.7)*4375.5;return v-Math.floor(v);},s=1-.6*(p.soft||0),at=(u,y,t)=>X?[p.x+u,p.y+y,p.z+t]:[p.x+t,p.y+y,p.z+u],nt=k=>X?[0,0,k]:[k,0,0],nu=k=>X?[k,0,0]:[0,0,k];
    for(let i=0;i<ROWS;i++)for(let j=0;j<4;j++){
      const o=i%2?.36:0,a=Math.max(-1,-1+j*.72-o),b=Math.min(1,-1+(j+1)*.72-o);if(b-a<.06)continue;
      const y0=i?i*H:-.25,y1=(i+1)*H,t=(T_+.008*(r(i*7+j)-.5))*s,w=(b-a)/2,h=(y1-y0)/2;
      quad(at(a,y0,t),at(b,y0,t),at(b,y1,t),at(a,y1,t),nt(1),w,h);quad(at(b,y0,-t),at(a,y0,-t),at(a,y1,-t),at(b,y1,-t),nt(-1),w,h);
      if(i===ROWS-1)quad(at(a,y1,t),at(b,y1,t),at(b,y1,-t),at(a,y1,-t),[0,1,0],w,t);
      if(a<=-1)quad(at(a,y0,-t),at(a,y0,t),at(a,y1,t),at(a,y1,-t),nu(-1),t,h);if(b>=1)quad(at(b,y0,t),at(b,y0,-t),at(b,y1,-t),at(b,y1,t),nu(1),t,h);
    }
  }
  for(const d of drops){
    const c=Math.cos(d.yaw),s=Math.sin(d.yaw),k=Math.min(1,Math.max(-1,d.tilt)),tip=[d.x+c*k*d.len,d.y-d.len*Math.sqrt(1-k*k),d.z+s*k*d.len],w=d.w*1.25;
    for(let i=0;i<5;i++){const A=i*1.2566,B=A+1.2566,m=A+.63,a=[d.x+w*Math.cos(A),d.y,d.z+w*Math.sin(A)],b=[d.x+w*Math.cos(B),d.y,d.z+w*Math.sin(B)],n=[Math.cos(m),.1,Math.sin(m)];for(const [v,y] of [[a,1],[b,1],[tip,-1]]){P.push(...v);N.push(...n);Q.push(0,y*.02,.04,.03);}}
  }
  return {P,N,Q};
}
export class IceBuild{
  constructor(view,mat,X){
    this.view=view;this.mesh=view.add(view.wet,new T.Mesh(new T.BufferGeometry(),mat(V,F(X.COMMON),{transparent:true,side:T.DoubleSide,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation})),3.5);
    this.mesh.visible=false;this.at={x:1e9,z:1e9};
  }
  update(sim,cam){
    const drops=sim.icicles?.drops||[],moved=Math.hypot(cam.x-this.at.x,cam.z-this.at.z)>1.5;
    if(this.sim===sim&&this.version===sim.partsVersion&&!drops.length&&!this.busy&&!(moved&&this.mesh.visible))return;
    this.sim=sim;this.version=sim.partsVersion;this.busy=drops.length>0;this.at={x:cam.x,z:cam.z};
    const L=sim.parts.filter(p=>icy(p)&&p.kind==='panel'),{P,N,Q}=iceShape(L,drops,cam);this.mesh.visible=P.length>0;if(!P.length)return;
    const g=new T.BufferGeometry(),old=this.mesh.geometry;g.setAttribute('position',new T.BufferAttribute(new Float32Array(P),3));g.setAttribute('aN',new T.BufferAttribute(new Float32Array(N),3));g.setAttribute('aQ',new T.BufferAttribute(new Float32Array(Q),4));
    this.mesh.geometry=g;old.dispose();
  }
}
