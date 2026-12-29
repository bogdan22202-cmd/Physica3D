// Рисует снежки, комья, снеговиков, лепёшки на стенах и куски снега с крыш: один набор форм с разным местом, размером и цветом.
// Здесь же санки. Числа считает js/snowplay.js.
import * as T from '../lib/three.min.js';
import {shape} from './held.js';
const BIG=170,SMALL=420,WHITE=[.80,.85,.92];
const V=(sh)=>`precision highp float;precision highp sampler2D;in vec3 position;in vec4 aP,aS,aQ,aC;uniform mat4 viewMatrix,projectionMatrix,uShM;out vec3 vP,vN,vO;out vec4 vC;out float vY;
vec3 turn(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
// Комок неровный: бугры живут в его собственных координатах и катятся вместе с ним
float lump(vec3 p){return sin(p.x*5.1+p.y*2.3+1.)*sin(p.y*4.3-p.z*3.1)*sin(p.z*5.7+p.x*1.9+2.)+.45*sin(p.x*11.+p.z*7.)*sin(p.y*12.-p.x*5.);}
vec3 form(vec3 p){
  float r=length(p.xz),k=aP.w>1.5?max(r,abs(p.y)):max(abs(p.x),max(abs(p.y),abs(p.z)));
  vec3 q=aP.w>.5?mix(p,p/max(k,.01),aP.w>1.5?.97:.80):p;
  return (q*(1.+aS.w*lump(p*1.0+aP.x*.0)))*aS.xyz;
}
void main(){
  vec3 p=position,u=normalize(abs(p.y)<.9?cross(p,vec3(0.,1.,0.)):cross(p,vec3(1.,0.,0.))),w=cross(p,u);const float e=.045;
  vec3 a=form(p),b=form(normalize(p+u*e))-a,c=form(normalize(p+w*e))-a,n=cross(b,c);if(dot(n,a)<0.)n=-n;
  vO=a;vY=p.y;vC=aC;vN=turn(aQ,normalize(n+a*1e-4));vP=aP.xyz+turn(aQ,a);gl_Position=${sh?'uShM':'projectionMatrix*viewMatrix'}*vec4(vP,1.);
}`;
const F=(X,W)=>`${X.COMMON}${X.SHADOW}
in vec3 vP,vN,vO;in vec4 vC;in float vY;out vec4 o;uniform sampler2D tLight;uniform sampler2DArray tMat;
void main(){
  float dist=length(vP-uCam);vec3 E=(uCam-vP)/dist,n=normalize(vN),al=vC.rgb;float snow=vC.a;
  vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;vec3 q=vO*1.15+.37;
  vec4 x=texture(tMat,vec3(q.zy,10.)),y=texture(tMat,vec3(q.xz,10.)),z=texture(tMat,vec3(q.xy,10.)),r=x*w.x+y*w.y+z*w.z;
  vec3 bump=vec3((y.x*2.-1.)*w.y+(z.x*2.-1.)*w.z,(x.y*2.-1.)*w.x+(z.y*2.-1.)*w.z,(y.y*2.-1.)*w.y+(x.x*2.-1.)*w.x);
  n=normalize(n+bump*.75*snow);
  float li=texture(tLight,vP.xz/${W}+.5).x;if(li>.01)li*=treeShadow(vP,normalize(vN)*.4,2.);
  float nl=dot(n,uSun),pit=clamp((r.z-.42)*1.5,-.5,.5);vec3 blue=mix(vec3(1.),vec3(.80,.95,1.20),snow);
  al*=mix(1.,.86+.42*pit+.16*texture(tNoise,q.xz*.4).r,snow);
  // Снизу снег темнее и синее: свет приходит от сугроба
  float ao=.62+.38*smoothstep(-1.,.35,vY);
  vec3 light=uSunC*(max(nl,0.)*li*1.08+.05*snow*blue)+amb(n)*blue*ao+fireLit(vP,n);
  float edge=pow(1.-clamp(dot(n,E),0.,1.),3.);
  vec3 c=al*light+uSunC*li*edge*max(nl+.25,0.)*.10*snow;
  if(snow>.5&&dist<16.&&li>.05){vec3 k=floor(vO*170.),h=fract(k*vec3(.1031,.1030,.0973));h+=dot(h,h.yzx+33.33);h=fract((h.xxy+h.yzz)*h.zyx);c+=uSunC*li*2.2*pow(max(dot(normalize(n+(h*2.-1.)*.75),normalize(E+uSun)),0.),260.)*step(.8,h.x);}
  o=vec4(fog(c,vP),1.);
}`;
function ball(a,b){const P=[],I=[];for(let i=0;i<=b;i++)for(let j=0;j<=a;j++){const t=i/b*Math.PI,f=j/a*6.28319;P.push(Math.sin(t)*Math.cos(f),Math.cos(t),Math.sin(t)*Math.sin(f));}for(let i=0;i<b;i++)for(let j=0;j<a;j++){const k=i*(a+1)+j;I.push(k,k+1,k+a+1,k+1,k+a+2,k+a+1);}return [new Float32Array(P),I];}
const yawQ=a=>[0,Math.sin(a/2),0,Math.cos(a/2)],mul=([x,y,z,w],[X,Y,Z,W])=>[w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z];
const spinQ=(ax,ay,az,a)=>{const l=Math.hypot(ax,ay,az)||1,s=Math.sin(a/2)/l;return [ax*s,ay*s,az*s,Math.cos(a/2)];};
const facing=n=>{const d=Math.hypot(n.x,n.z);return mul(yawQ(Math.atan2(n.x,n.z)),spinQ(1,0,0,-Math.atan2(n.y,d)));}; // ось z смотрит вдоль n
// Лицо, руки, пуговицы и ведро. put(место, размер, поворот, цвет, форма)
export function dress(top,mid,put){
  const y=top.man.yaw,f=[-Math.sin(y),-Math.cos(y)],s=[-f[1],f[0]],Q=yawQ(Math.atan2(f[0],f[1])),R=top.r,COAL=[.018,.017,.017];
  const on=(b,a,h,k=1)=>{const c=Math.cos(h)*b.r*k;return [b.x+c*(f[0]*Math.cos(a)+s[0]*Math.sin(a)),b.y+Math.sin(h)*b.r*k,b.z+c*(f[1]*Math.cos(a)+s[1]*Math.sin(a))];};
  for(const a of [-.36,.36])put(on(top,a,.28,.99),[.034,.040,.026].map(v=>v*(R/.26)**.7),Q,COAL,0);
  const n=on(top,0,.03,1.14);put(n,[.030,.030,.125].map(v=>v*(R/.26)**.6),mul(Q,spinQ(1,0,0,.08)),[.72,.20,.025],0);
  for(let i=-2;i<=2;i++)put(on(top,i*.17,-.36+.05*i*i,.99),[.017,.017,.013].map(v=>v*(R/.26)**.7),Q,COAL,0);
  for(const h of [-.12,.18,.48])put(on(mid,0,h,.99),[.026,.026,.018],Q,COAL,0);
  const wood=[.115,.066,.034];for(const k of [-1,1]){const a=[s[0]*k,.55,s[1]*k],L=.36*(mid.r/.38)**.5,p=on(mid,k*1.571,.28,.92),l=Math.hypot(...a),d=a.map(v=>v/l),q=facing({x:d[0],y:d[1],z:d[2]}),c=p.map((v,i)=>v+d[i]*L*.8);put(c,[.016,.016,L],q,wood,0);
    for(const t of [-.55,.55]){const e=mul(q,spinQ(0,1,0,t)),g=p.map((v,i)=>v+d[i]*L*1.55),h=spin3(e,[0,0,1]);put(g.map((v,i)=>v+h[i]*.07),[.009,.009,.085],e,wood,0);}}
  const hat=[.055,.085,.13],t=top.y+R*.90,k=R*.62;put([top.x,t,top.z],[k*1.32,.016,k*1.32],Q,hat,2);put([top.x,t+k*.62,top.z],[k*.88,k*.62,k*.88],Q,hat,2);put([top.x,t+k*.20,top.z],[k*.91,k*.12,k*.91],Q,[.42,.05,.035],2);
}
const spin3=([x,y,z,w],[a,b,c])=>{const X=2*(y*c-z*b),Y=2*(z*a-x*c),Z=2*(x*b-y*a);return [a+w*X+y*Z-z*Y,b+w*Y+z*X-x*Z,c+w*Z+x*Y-y*X];};
const PAINT=[.50,.055,.030],WOOD=[.40,.235,.105],IRON=[.42,.45,.48];
function sledShape(){
  const b=shape(),box=(x0,x1,y0,y1,z0,z1,c)=>{const p=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];for(const [i,j,k,l] of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]])b.quad(p[i],p[j],p[k],p[l],c);};
  for(let i=0;i<4;i++)box(-.27+i*.14,-.27+i*.14+.115,.235,.262,-.52,.50,i%3?WOOD:PAINT);
  for(const z of [-.36,.02,.38]){box(-.27,.27,.20,.235,z-.03,z+.03,WOOD);for(const x of [-.23,.23])box(x-.017,x+.017,.03,.21,z-.02,z+.02,PAINT);}
  // Полоз загнут вверх спереди
  for(const x of [-.23,.23]){const R=[[.55,.03],[-.45,.0],[-.62,.03],[-.74,.10],[-.80,.20],[-.78,.29]];for(let i=0;i<R.length-1;i++)b.loft([[[x,R[i][1]+.015,R[i][0]],.016,.018],[[x,R[i+1][1]+.015,R[i+1][0]],.016,.018]],6,IRON);}
  box(-.25,.25,.27,.30,-.80,-.765,PAINT);const rope=[.62,.52,.34];for(const k of [-1,1])b.loft([[[k*.22,.29,-.78],.009],[[k*.16,.36,-.55],.009],[[k*.05,.40,-.34],.009],[[0,.41,-.30],.010]],6,rope);
  return b.done();
}
export class SnowView{
  constructor(view,mat,X,W){
    this.view=view;const make=(n,a,b,order)=>{const [P,I]=ball(a,b),g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setIndex(I);const at={};
      for(const k of ['aP','aS','aQ','aC']){at[k]=new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);g.setAttribute(k,at[k]);}
      g.instanceCount=0;const m=view.add(view.scene,new T.Mesh(g,this.m||=mat(V(false),F(X,W),{side:T.DoubleSide})),order);m.visible=false;return {g,m,at,n,i:0};};
    this.small=make(SMALL,9,6,1);this.big=make(BIG,30,20,1);
    this.shade=view.add(view.shade,new T.Mesh(this.big.g,mat(V(true),X.EMPTY_F,{side:T.DoubleSide})),1);this.shade.visible=false;
  }
  put([x,y,z],[a,b,c],[i,j,k,w],[r,g,l],kind=0,snow=0,rough=0,fine=false){
    const S=fine||Math.max(a,b,c)>.13?this.big:this.small;if(S.i>=S.n)return;const n=S.i++,A=S.at;A.aP.setXYZW(n,x,y,z,kind);A.aS.setXYZW(n,a,b,c,rough);A.aQ.setXYZW(n,i,j,k,w);A.aC.setXYZW(n,r,g,l,snow);
  }
  // P: {shots, splats, balls, slabs, sled}
  update(P,cam){
    this.small.i=this.big.i=0;const near=(o,R)=>Math.abs(o.x-cam.x)<R&&Math.abs(o.z-cam.z)<R;
    if(P){
      for(const b of P.balls){if(!near(b,260))continue;const s=b.r;this.put([b.x,b.y,b.z],[s,s*.985,s],b.q,WHITE,0,1,.045);if(b.man){const m=P.balls.find(o=>o.id===b.on);if(m&&near(b,90))dress(b,m,(p,z,q,c,k)=>this.put(p,z,q,c,k));}}
      const H=this.view.held,h=H.kind==='snow'&&H.m.snow;if(h&&h.visible&&!(H.swing>.5)){const v=new T.Vector3(0,.055,-.012).applyQuaternion(h.quaternion).add(h.position);this.put([v.x,v.y,v.z],[.042,.040,.042],[h.quaternion.x,h.quaternion.y,h.quaternion.z,h.quaternion.w],WHITE,0,1,.07,true);}
      for(const s of P.shots)this.put([s.x,s.y,s.z],[.062,.062,.062],spinQ(1,.4,.2,s.t*9),WHITE,0,1,.09);
      for(const s of P.splats)if(near(s,60)){const Q=mul(facing(s.n),spinQ(0,0,1,s.turn));this.put([s.x,s.y,s.z],[s.s,s.s*.86,s.s*.34],Q,WHITE,0,1,.16);}
      for(const b of P.bubbles)this.put([b.x,b.y,b.z],b.stuck?[b.r*1.7,b.r*.5,b.r*1.7]:[b.r,b.r,b.r],[0,0,0,1],[.55,.78,.86]);
      for(const s of P.slabs)this.put([s.x,s.y,s.z],[s.hx,s.hy,s.hz],mul(yawQ(s.yaw),spinQ(s.nz,0,-s.nx,s.tilt)),WHITE,1,1,.05);
    }
    for(const S of [this.small,this.big]){S.g.instanceCount=S.i;S.m.visible=S.i>0;if(S.i)for(const k in S.at){const a=S.at[k];a.clearUpdateRanges();a.addUpdateRange(0,S.i*4);a.needsUpdate=true;}}
    this.shade.visible=this.big.i>0;
    const s=P?.sled;if(!s){if(this.sled)this.sled.visible=false;return;}
    this.sled||=this.view.held.add(sledShape());const m=this.sled;m.visible=true;m.renderOrder=1;m.position.set(s.x,s.y,s.z);m.rotation.set(s.tilt,s.yaw,s.roll,'YXZ');
  }
}
