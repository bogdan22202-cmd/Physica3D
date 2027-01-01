// Вид снега и следов. Рельеф снега свой: узор травы и камней из-под него не просвечивает.
// Карта следов: сторона в метрах и в точках, flat это нетронутый снег, больше него яма, меньше валик по краю.
export const TRAIL={span:32,size:1536,flat:90,depth:.13};
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Куда бежит позёмка. Направление постоянное: при повороте вокруг далёкого начала координат узор летел бы вбок.
export const GUST=[-.863,-.505];
// Отпечаток ботинка: пятка и подошва с чёткими стенками, вокруг выдавленный снег.
// left: сколько следа ещё видно, 0 значит засыпан.
export function bootprint(data,t,center,left=1){
  if(left<=.02)return;
  const {size,span,flat}=TRAIL,k=size/span,X=(t.x-center.x)*k+size/2,Z=(t.z-center.y)*k+size/2,R=(.30+.12*(t.spread||0))*k;
  if(t.kind){
    const dx=t.bx-t.x,dz=t.bz-t.z,len=Math.hypot(dx,dz),pad=t.r+.12;
    const x0=Math.max(0,Math.floor(X+(Math.min(0,dx)-pad)*k)),x1=Math.min(size,X+(Math.max(0,dx)+pad)*k);
    const z0=Math.max(0,Math.floor(Z+(Math.min(0,dz)-pad)*k)),z1=Math.min(size,Z+(Math.max(0,dz)+pad)*k);
    for(let j=z0;j<z1;j++)for(let i=x0;i<x1;i++){
      const a=(i+.5-X)/k,b=(j+.5-Z)/k,u=Math.max(0,Math.min(1,(a*dx+b*dz)/Math.max(.00001,len*len)));
      const d=Math.hypot(a-u*dx,b-u*dz)-t.r;
      if(d>.11)continue;
      const q=j*size+i,edge=d+.012*Math.sin(29*a+13*b)*Math.cos(33*b);
      const dent=1-smooth(-t.r*.68,.018,edge),rim=smooth(.0,.025,edge)*(1-smooth(.025,.10,edge));
      const grooves=t.kind==='trunk'?.92+.06*Math.sin(57*(a*dz-b*dx)/Math.max(.01,len)):1;
      if(dent>.01)data[q]=Math.max(data[q],flat+(255-flat)*dent*grooves*left);
      else if(data[q]<=flat)data[q]=Math.min(data[q],flat*(1-.76*rim*left));
    }
    return;
  }
  const c=Math.cos(t.yaw),s=Math.sin(t.yaw);
  for(let j=Math.max(0,Math.floor(Z-R));j<Math.min(size,Z+R);j++)for(let i=Math.max(0,Math.floor(X-R));i<Math.min(size,X+R);i++){
    const a=(i+.5-X)/k,b=(j+.5-Z)/k,u=c*a-s*b,v=s*a+c*b;
    const heel=(Math.hypot(u/.050,(v-.115)/.062)-1)*.050,sole=(Math.hypot(u/.062,(v+.055)/.125)-1)*.062,d=Math.min(heel,sole);
    const spread=t.spread||0;
    if(!spread&&d>.09)continue;
    if(spread>0){
      // Рыхлый снег оседает вокруг всей стопы, особенно у носка.
      // Валик идёт по краю лунки и не затирает соседний отпечаток.
      const edge=Math.hypot(u,(v+.012)*.61)-.056-.067*spread
        +.012*Math.sin(32*u+7*t.x)*Math.cos(26*v+5*t.z);
      const bowl=1-smooth(-.085,.035,edge);
      const ridge=smooth(.008,.045,edge)*(1-smooth(.045,.112,edge));
      const q=j*size+i;
      if(bowl>.01)data[q]=Math.max(data[q],flat+(255-flat)*.62*spread*bowl*left);
      else if(data[q]<=flat)data[q]=Math.min(data[q],flat*(1-.95*spread*ridge*left));
    }
    const ragged=.010*Math.sin(41*u+7*t.x)*Math.cos(37*v+5*t.z),hole=1-smooth(-.018,.014,d+ragged);
    const rim=smooth(.004,.022,d)*(1-smooth(.022,.085,d+3*ragged)),q=j*size+i;
    if(hole>.02)data[q]=Math.max(data[q],flat+(255-flat)*hole*(t.run?1:.78+.22*spread)*left);
    else if(data[q]<=flat)data[q]=Math.min(data[q],flat*(1-(t.run?.97:.72)*rim*(1-spread)*left));
  }
}
// Подключать в LAND_F: нужны tMat, tNoise, uTier, amb, fireLit.
export const TRAIL_GLSL=`
uniform sampler2D tTrail; uniform vec2 uTrailCenter;
float trailAt(vec2 p){ return textureLod(tTrail,(p-uTrailCenter)/${TRAIL.span.toFixed(1)}+.5,0.).r*${(255/(255-TRAIL.flat)).toFixed(5)}-${(TRAIL.flat/(255-TRAIL.flat)).toFixed(5)}; }
`;
export const SNOW_GLSL=`${TRAIL_GLSL}
in vec3 vRel;
vec4 snowTex(vec2 u,vec2 dx,vec2 dy){ return textureGrad(tMat,vec3(u,10.),dx,dy); }
vec3 snowCover(vec3 c,float depth,float hx,float can,float dist,vec3 gn,vec3 V,vec3 gx,vec3 gy,float open,float sh,float ao){
  const mat2 W=mat2(.90,.44,-.44,.90); // ветер кладёт заструги в одну сторону
  vec2 p=vP.xz,w=W*p,wx=W*gx.xz,wy=W*gy.xz;
  // Три размера рельефа: надувы, заструги, комки с крупинками. Далёкие мелочи гаснут сами.
  vec2 big=texture(tWaves,w*vec2(.011,.026)).xy*2.-1.;
  const vec2 S2=vec2(.052,.15); vec2 warped=w+big*.68;
  vec4 mid=snowTex(warped*S2,wx*S2,wy*S2);
  mat2 turn=mat2(.6,.8,-.8,.6);
  vec4 across=snowTex(turn*warped*.117+.31,turn*wx*.117,turn*wy*.117);
  mid=mix(mid,across,.48+.26*big.y);
  float close=1.-smoothstep(14.,46.,dist); vec4 fine=vec4(.5,.5,.42,.5);
  if(close>.01)fine=mix(fine,snowTex((p+.23*big)*.47,gx.xz*.47,gy.xz*.47),close);
  // Камни и корни торчат там, где снег тонкий или склон крутой.
  // У самой воды на мокрой земле видны остатки снега без подъёма геометрии.
  float shoreWet=smoothstep(-.32,-.025,vD)*(1.-smoothstep(-.01,.012,vD));
  float dust=mix(.084,.018,shoreWet);
  float lay=smoothstep(.002,dust,depth+(mid.z-.42)*.04-(hx-.45)*.025)*smoothstep(.50,.72,gn.y+(mid.z-.42)*.45-(hx-.5)*.22);
  lay*=smoothstep(0.,.004,depth);
  if(lay<.004)return c;
  vec2 tilt=(big*vec2(.16,.30)+(mid.xy*2.-1.)*vec2(.45,.85))*W+(fine.xy*2.-1.)*.62*close;
  float hole=0.,rim=0.,lit=1.; vec2 tc=abs(p-uTrailCenter);
  if(max(tc.x,tc.y)<${(TRAIL.span*.49).toFixed(2)}){
    float e=${(TRAIL.span/TRAIL.size).toFixed(5)},t=trailAt(p); hole=max(t,0.); rim=max(-t,0.);
    vec2 g=vec2(trailAt(p+vec2(e,0.))-trailAt(p-vec2(e,0.)),trailAt(p+vec2(0.,e))-trailAt(p-vec2(0.,e)));
    tilt=tilt*(1.-.6*hole)+clamp(g*${(TRAIL.depth/(2*TRAIL.span/TRAIL.size)).toFixed(4)},-2.2,2.2);
    // Стенка следа бросает тень внутрь.
    if(hole>.02&&dist<30.){ vec2 sd=uSun.xz/max(length(uSun.xz),.05); float el=uSun.y/max(length(uSun.xz),.05);
      for(int k=1;k<=4;k++){ float s=.028*float(k); lit=min(lit,1.-smoothstep(-.01,.03,(t-trailAt(p+sd*s))*${TRAIL.depth.toFixed(3)}-s*el)); } }
  }
  ao=mix(ao,1.,smoothstep(.03,.18,depth)); // тени травинок под снегом не видны
  // Наклон самого сугроба по формуле высоты. По граням сетки его не брать: вокруг следов видны треугольники.
  vec3 bank=gn;
  if(close>.01){
    float s0=snowDepth(p,9.,0.,1.),k=min(depth/max(s0,.05),1.6)/.08;
    bank=normalize(gn-vec3(snowDepth(p+vec2(.08,0.),9.,0.,1.)-s0,0.,snowDepth(p+vec2(0.,.08),9.,0.,1.)-s0)*k);
  }
  // На гребне свет рассеивается, в низине снег холоднее и плотнее.
  vec3 n=normalize(mix(gn,bank,.62*close)-vec3(vRel.x,0.,vRel.y)+vec3(tilt.x,0.,tilt.y)*.48);
  float pit=clamp((mid.z-.42)*1.1+(fine.z-.42)*1.3*close,-.5,.5);
  // Свежий снег светлый и холодный, в ямках синеет, наст чуть темнее.
  vec3 al=mix(vec3(.47,.57,.72),vec3(.75,.80,.86),clamp(.58+pit*1.25+rim*.35,0.,1.));
  al*=.90+.20*texture(tNoise,p*.0117).r; al=mix(al,vec3(.30,.46,.68),hole*.55);
  // Под кронами снег тоньше и в хвое.
  float litter=can*smoothstep(.60,.78,fine.w+.25*(mid.w-.5))*close; al=mix(al,vec3(.10,.075,.045),litter*.75);
  float nl=dot(n,uSun),shade=sh*lit; vec3 blue=vec3(.80,.95,1.22);
  vec3 light=uSunC*(max(nl,0.)*shade*1.12+.045*open*blue)+amb(n)*blue*ao*(1.-.42*hole)*(.82+.6*pit)+fireLit(vP,n);
  // Влажность грунта убывает и после отлива. Глубокий снег сверху остаётся сухим.
  float crust=smoothstep(.55,.98,vSurface.w)*(1.-smoothstep(.11,.60,depth));
  float damp=max(.74*crust,smoothstep(-.27,.02,vD)*(1.-smoothstep(.025,.26,depth)));
  al*=mix(vec3(.72,.84,.98),vec3(.97,.98,1.),smoothstep(.08,.86,depth));
  al=mix(al,vec3(.23,.35,.44),damp*.63);
  float soft=pow(1.-clamp(dot(n,V),0.,1.),3.)*max(nl,0.)*shade;
  float plush=smoothstep(.14,.88,depth)*(1.-damp)*(1.-hole);
  float fluff=pow(1.-clamp(dot(V,n),0.,1.),2.)*(.65+.35*fine.z);
  vec3 r=al*light+uSunC*(.095*soft+.075*fluff*max(.0,nl)*shade)*plush;
  r+=amb(n)*(.13*plush+.09*rim);
  // Искры: отдельные кристаллы вспыхивают, когда смотришь под нужным углом.
  if(uTier>0&&dist<26.&&shade>.05){ float px=max(length(gx.xz),length(gy.xz)),f=exp2(floor(-log2(max(px*2.4,.004)))); vec2 q=p*f,i=floor(q),o=fract(q)-.5; vec3 h=fract(vec3(i.xyx)*vec3(.1031,.1030,.0973)); h+=dot(h,h.yzx+33.33); h=fract((h.xxy+h.yzz)*h.zyx);
    vec3 m=normalize(n+(h*2.-1.)*.75); float s=pow(max(dot(m,normalize(V+uSun)),0.),260.)*step(.80,fract(h.x*17.+h.y*5.))*(1.-smoothstep(.15,.45,length(o))); r+=uSunC*shade*s*2.6*(1.-smoothstep(12.,26.,dist)); }
  // Позёмка: светлые языки сухого снега бегут над поверхностью и на миг прячут рельеф.
  float dustRun=powder(p,dist)*(1.-damp); if(dustRun>.004)r=mix(r,vec3(.80,.86,.93)*(uSunC*(.30+.45*max(uSun.y,0.))*sh+amb(vec3(0.,1.,0.))),dustRun*.62);
  return mix(c,r,lay);
}
`;
