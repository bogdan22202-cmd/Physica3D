import {SIDE} from './bank.js';
import {MAX_CHIPS} from './winter.js';
import {COMMON} from './shaders.js';
import {ICE_GLSL,CUT_GLSL,CUTS} from './ice-look.js';
import {CELL,SPAN,Relief} from './relief.js';
import {TRAIL,GUST,bootprint} from './snow-look.js';
import {WORLD} from './island.js';
import * as T from '../lib/three.min.js';

export const MAX_VERTICES=60000;
export const blowingSnow=(wind,fall)=>Math.max(0,Math.min(1,(wind-1.05)/.75))*Math.max(0,Math.min(1,fall));
export const SHARD_V=`precision highp float;
in vec3 position; in float light; in vec4 rest;uniform vec3 uCam;
uniform mat4 projectionMatrix,viewMatrix;
out float brightness;out vec3 world;out vec2 home;out float under;out float vFloeSnow;
void main(){brightness=light;world=position;home=rest.xy;under=rest.z;vFloeSnow=rest.w;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
  // Притопленный край виден сквозь слой воды: глубину сдвигаем к камере ровно на путь луча в воде.
  vec4 q=projectionMatrix*viewMatrix*vec4(position+normalize(uCam-position)*min(clamp(.03+max(under,0.)/max(normalize(uCam-position).y,.12),.03,.7),.3*distance(uCam,position)),1.);gl_Position.z=q.z/q.w*gl_Position.w;}`;
// Верх льдины берёт узор с того места поля, откуда она откололась.
export const SHARD_F=`${COMMON}${ICE_GLSL}${CUT_GLSL}
in float brightness;in vec3 world;in vec2 home;in float under;in float vFloeSnow;
uniform sampler2D tLight,s1,s1a,s2,s2a,tBank,tFrost;
uniform float uMix;
uniform vec4 uPatch;
uniform int uTier;
// За пределами полыньи может быть как целый лёд, так и открытое русло.
bool belowSheet(vec2 x){
  if(hollow(x)>.5)return false;
  vec2 uv=x/${WORLD.toFixed(1)}+.5;
  vec2 bed=mix(textureLod(s1a,uv,0.).xy,textureLod(s1,uv,0.).xy,uMix);
  vec2 flow=mix(textureLod(s2a,uv,0.).xy,textureLod(s2,uv,0.).xy,uMix);
  vec2 tile=x-uPatch.xy;
  float border=min(min(tile.x,tile.y),uPatch.z-1.-max(tile.x,tile.y));
  float age=mix(textureLod(tFrost,uv,0.).x,1.-textureLod(tBank,(tile+.5)/uPatch.z,0.).b,smoothstep(0.,3.,border));
  return visibleIce(x,bed.x+bed.y,bed.y,length(flow),age*uPatch.w)>0.;
}
out vec4 o;
void main(){
  vec3 V=normalize(uCam-world),n=normalize(cross(dFdx(world),dFdy(world)));
  if(dot(n,V)<0.)n=-n;
  if(uSub.w>0.&&uCam.y<world.y){ // льдина над головой: светится, как поле вокруг, рёбра светлее
    vec2 w0=fwidth(home);float l0=texture(tLight,world.xz/${WORLD.toFixed(1)}+.5).x,flat_=smoothstep(.5,.9,abs(n.y));
    vec3 u=iceBelow(home,V,brightness>1.?brightness-1.:.17,0.,max(w0.x,w0.y),l0,1.);
    vec3 e=mix(vec3(.10,.38,.48),vec3(.55,.90,.98),clamp(brightness,0.,1.))*(uAmbT+uSunC*l0*.25);
    o=vec4(fog(mix(e,u*.92,flat_),world),1.);return;
  }
  if(under>.004&&belowSheet(world.xz+V.xz*under/max(V.y,.08)))discard; // эту часть закрывает целый лёд
  float li=texture(tLight,world.xz/${WORLD.toFixed(1)}+.5).x;
  vec2 pw=fwidth(home);
  vec3 c;
  // On top faces the attribute carries 1 + the slab thickness in metres.
  if(brightness>1.){
    float h=brightness-1.;
    float px=max(pw.x,pw.y);vec2 shift=iceShift(V,h);
    // Сухой верх сохраняет снег в исходных координатах, затопленный край намокает.
    float soak=smoothstep(-.008,.020,under+(texture(tNoise,home*.81).r-.5)*.012);
    Ice skin=iceSkin(home,shift,h,px,soak,uTier>1?3:uTier>0?2:1);
    float cover=smoothstep(.002,.036,vFloeSnow)*(1.-soak);
    float frost=texture(tNoise,home*.62).g;
    skin.al=mix(skin.al,vec3(.57,.68,.81)*(.85+.34*frost),cover*smoothstep(.18,.65,frost+cover*.3));
    skin.snow=max(skin.snow,cover);
    vec3 crack=iceCracks(home,shift,px,uTier>0?3:1,false);
    skin.al=mix(skin.al,vec3(.25,.52,.60),crack.y*.55);
    skin.al=mix(skin.al,vec3(.80,.94,1.),crack.x*.85);
    // Расколотый лёд полон мелких трещин и потому светлее целого.
    skin.al=mix(skin.al,vec3(.42,.62,.69),.05+.13*texture(tNoise,home*.6).r);
    skin.al*=1.-.18*soak;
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
  if(under>0.){
    float way=under/max(V.y,.2);vec3 R=reflect(-V,vec3(0.,1.,0.));
    // Цвет воды усиливается с длиной пути луча, без резкой границы на ватерлинии.
    vec3 tint=vec3(.014,.11,.134)*(uAmbT+uSunC*li*.5);
    c=mix(tint,c*mix(vec3(1.),vec3(.54,.83,.93),smoothstep(0.,.045,way)),exp(-way*7.8));
    c=mix(c,sky(R),(.02+.98*pow(1.-clamp(V.y,0.,1.),5.))*smoothstep(0.,.035,under));
  }
  float line=1.-smoothstep(.002,.009+min(.01,fwidth(under)),abs(under));
  c=mix(c,vec3(.42,.66,.73)*(uAmbT+uSunC*.45),line*.35*(1.-abs(n.y)));
  o=vec4(fog(c,world),1.);
}`;

// Трещины и полыньи вокруг игрока: у каждого отрезка две полосы, глубина растёт с расстоянием от линии,
// поэтому в каждой точке карты остаётся ближайшая трещина. Шейдер льда восстанавливает по ней ровную линию.
const LINE_V=`precision highp float;
in vec3 position;in vec4 seg;in vec4 info;uniform vec3 uView;
out float side;out float when;flat out vec2 dir;out float code;
void main(){
  vec2 e=seg.zw-seg.xy;float l=max(length(e),1e-4);e/=l;vec2 n=vec2(-e.y,e.x)*info.z;
  dir=n;code=mix(info.y,info.w,position.x);side=position.y;when=info.x;
  vec2 p=seg.xy+e*(position.x*l+(position.x*2.-1.)*.012)+n*position.y*${CUTS.reach.toFixed(3)};
  gl_Position=vec4((p-uView.xy)/uView.z*2.,abs(position.y)*.9,1.);
}`;
const LINE_F=`precision highp float;
in float side;in float when;flat in vec2 dir;in float code;uniform float uNow;out vec4 o;
void main(){if(when>uNow)discard;o=vec4(atan(dir.y,dir.x)*.15915494+.5,side*.5+.5,code,0.);}`;
const HOLE_V=`precision highp float;in vec3 position;out float young;uniform vec3 uView;void main(){young=position.z;gl_Position=vec4((position.xy-uView.xy)/uView.z*2.,0.,1.);}`;
const HOLE_F='precision highp float;in float young;out vec4 o;void main(){o=vec4(1.-.45*young);}' // альфа: 1 чистая вода, .55 корка почти доросла, 0 целый лёд;

// A moving texture keeps centimetre detail independent of the island grid.
export class WinterView{
  constructor(view,mat){
    const u=view.u;
    this.progress=new WeakMap();
    this.data=new Uint8Array(TRAIL.size**2).fill(TRAIL.flat);
    const trail=new T.DataTexture(this.data,TRAIL.size,TRAIL.size,T.RedFormat,T.UnsignedByteType);
    trail.minFilter=trail.magFilter=T.LinearFilter;trail.needsUpdate=true;
    u.tTrail={value:trail};u.uTrailCenter={value:new T.Vector2()};
    const field=new T.DataTexture(new Uint8Array(4*SIDE*SIDE),SIDE,SIDE,T.RGBAFormat,T.UnsignedByteType);
    field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true;
    u.tBank={value:field};u.uPatch={value:new T.Vector4()};
    this.view=view;u.uPile={value:new T.Vector2(1,0)};
    const heap=this.heap=new T.DataTexture(new Uint16Array(SPAN*SPAN),SPAN,SPAN,T.RedFormat,T.HalfFloatType);
    heap.minFilter=heap.magFilter=T.LinearFilter;heap.needsUpdate=true;u.tRelief={value:heap};u.uRelief={value:new T.Vector4(0,0,0,0)};
    u.uStorm={value:0};u.uFlake={value:new T.Vector2()};u.uLoad={value:0};u.uBare={value:Array.from({length:8},()=>new T.Vector3())};u.uBareN={value:0};
    u.uGust={value:new T.Vector2()};
    u.uWinter={value:0};u.uFreeze={value:0};
    u.uFlex={value:new T.Vector4()};u.uTier??={value:view.tier??2};
    // Ближняя карта хранит линии, дальняя только полыньи.
    this.r=view.r;this.map=new T.WebGLRenderTarget(CUTS.size,CUTS.size+CUTS.farSize,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true});this.map.scissorTest=true;
    this.center={x:1e9,z:1e9};this.seenIce=-1;
    u.tCuts={value:this.map.texture};u.uCuts={value:new T.Vector3(1e9,1e9,1)};
    u.uHits={value:Array.from({length:4},()=>new T.Vector4(0,0,99,0))};
    this.own={uView:{value:new T.Vector3()},uNow:{value:0}};
    const raw=(v,f,o)=>new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:v,fragmentShader:f,uniforms:this.own,side:T.DoubleSide,...o});
    const lg=new T.InstancedBufferGeometry();
    lg.setAttribute('position',new T.BufferAttribute(new Float32Array([0,0,0,1,0,0,1,1,0,0,0,0,1,1,0,0,1,0,0,0,0,1,0,0,1,-1,0,0,0,0,1,-1,0,0,-1,0]),3));
    this.lines=new T.Mesh(lg,raw(LINE_V,LINE_F,{blending:T.NoBlending}));this.lines.frustumCulled=false;
    // Полыньи меняют только альфу (200 и 201 это «ноль» и «один» в three.js).
    this.water=new T.Mesh(new T.BufferGeometry(),raw(HOLE_V,HOLE_F,{depthTest:false,depthWrite:false,transparent:true,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:200,blendDst:201,blendSrcAlpha:201,blendDstAlpha:200}));
    this.water.frustumCulled=false;this.water.renderOrder=2;
    this.drawing=new T.Scene();this.drawing.add(this.lines);this.drawing.add(this.water);this.flat=new T.Camera();
    const g=new T.BufferGeometry();
    const attr=n=>new T.BufferAttribute(new Float32Array(MAX_VERTICES*n),n).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',attr(3));g.setAttribute('light',attr(1));g.setAttribute('rest',attr(4));
    this.mesh=view.add(view.wet,new T.Mesh(g,mat(SHARD_V,SHARD_F,{side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-.5,polygonOffsetUnits:-1})),3);
    this.mesh.visible=false;
  }
  update(w,u,cam,freeze,dt=1/60){
    u.uWinter.value=Number(!!w?.active);u.uFreeze.value=freeze?u.uWinter.value:0;
    this.mesh.visible=!!(u.uFreeze.value&&(w.pieces.length||w.chips.length));
    if(!w?.active){u.uStorm.value=0;u.uGust.value.y=0;return;}
    this.surface(w,u,cam,dt);
    const b=w.bank;
    if(this.bank!==b||this.bankRev!==b.rev){
      this.bank=b;this.bankRev=b.rev;
      u.tBank.value.image.data.set(b.bytes);u.tBank.value.needsUpdate=true;
    }
    u.uPatch.value.set(b.x,b.z,SIDE,w.cold);
    u.uPile.value.set(...w.cover);
    // Позёмка бежит только при заметном ветре и порывами.
    const wind=this.view?.weather?.vec;
    if(wind){
      const g=u.uGust.value,along=-(wind.x*GUST[0]+wind.y*GUST[1]);
      g.x=(g.x+dt*(along<0?1:-1)*(2.5+3.2*wind.z))%4000;
      g.y=blowingSnow(wind.z,this.view.weather.at(cam.x,cam.z));
    }
    const f=w.flex;
    u.uFlex.value.set(f.x,f.z,f.depth,f.v);
    const center=u.uTrailCenter.value;
    const moved=this.state!==w||Math.abs(cam.x-center.x)>6||Math.abs(cam.z-center.y)>6;
    if(moved||this.rev!==w.revision||w.tracks.length&&Math.floor(w.fall*24)!==this.layer){
      // Новый след дорисовываем к прежним, всю карту собираем заново только на новом месте.
      // После вытеснения старого следа убираем и его рисунок.
      const rebuild=moved||w.revision-this.rev>w.tracks.length||w.revision<this.rev||this.first!==w.tracks[0]||w.tracks.length&&Math.floor(w.fall*24)!==this.layer;
      const fresh=rebuild?w.tracks:w.tracks.slice(this.rev-w.revision);
      this.first=w.tracks[0];this.layer=Math.floor(w.fall*24);
      if(moved)center.set(cam.x,cam.z);
      if(rebuild)this.data.fill(TRAIL.flat);
      this.state=w;this.rev=w.revision;
      for(const t of fresh)bootprint(this.data,t,center,1-(w.filled?.(t)||0));
      u.tTrail.value.needsUpdate=true;
    }
    for(let i=0;i<4;i++){const h=w.hits[i];h?u.uHits.value[i].set(h.x,h.z,h.age,h.r):u.uHits.value[i].set(0,0,99,0);}
    if(u.uFreeze.value)this.chart(w,u,cam);
    if(this.mesh.visible)this.draw(w.pieces.concat(w.chips));
  }
  // Метель вокруг камеры, наметённый снег и шапки на деревьях
  surface(w,u,cam,dt){
    const W=this.view?.weather,v=W?.vec;
    if(v){
      const goal=W.at(cam.x,cam.z)*Math.min(1,Math.max(0,(v.z-1.05)/.75))*(1-Math.min(1,Math.max(0,(cam.y-260)/300)));
      u.uStorm.value+=(goal-u.uStorm.value)*(1-Math.exp(-dt*.8));
      const s=2.2+7*u.uStorm.value,f=u.uFlake.value;f.x=(f.x+v.x*v.z*s*dt)%2200;f.y=(f.y+v.y*v.z*s*dt)%2200;
    }
    u.uLoad.value=(1-w.melt)*(.80+.20*w.pile);
    const L=[...w.bare].filter(([,b])=>Math.abs(b.x-cam.x)<90&&Math.abs(b.z-cam.z)<90).map(([id,b])=>({b,d:Math.hypot(b.x-cam.x,b.z-cam.z),k:w.laden(id)})).filter(q=>q.k<.98).sort((a,b)=>a.d-b.d).slice(0,8);
    L.forEach((q,i)=>u.uBare.value[i].set(q.b.x,q.b.z,q.k));u.uBareN.value=L.length;
    const R=w.relief,q=u.uRelief.value,half=SPAN*CELL/2;
    if(!R?.cells.size){q.w=0;return;}
    const x=Math.round(cam.x/8)*8-half,z=Math.round(cam.z/8)*8-half;
    if(q.w&&this.seenRelief===R&&this.reliefRev===R.rev&&q.x===x&&q.y===z)return;
    this.seenRelief=R;this.reliefRev=R.rev;q.set(x,z,SPAN*CELL,1);R.fill(this.heap.image.data,x,z);this.heap.needsUpdate=true;
  }
  chart(w,u,cam){
    const c=this.center,far=Math.hypot(cam.x-c.x,cam.z-c.z)>4;
    if(this.ice!==w||this.seenIce!==w.iceRev){
      this.ice=w;this.seenIce=w.iceRev;this.until=0;
      const n=w.sheet.edges.size+w.pieces.reduce((k,p)=>k+p.g.edges.size+p.g.hair.length,0)+w.sheet.hair.length,seg=new Float32Array(n*4),info=new Float32Array(n*4);let i=0;
      const put=(ax,az,bx,bz,t,code,flip,end=code)=>{seg.set([ax,az,bx,bz],4*i);info.set([t,code,flip,end],4*i++);this.until=Math.max(this.until,t);};
      // К концу трещина мельчает: иначе плоскость излома обрывается ступенькой.
      const fade=new Map();
      for(const v of w.sheet.nodes)if(v.e.size===1){
        let n=v,from=null;
        for(const k of [.12,.45,.75]){fade.set(n,Math.min(k,fade.get(n)??1));const e=[...n.e].find(q=>q!==from);if(!e||e.l||e.r)break;from=e;n=e.a===n?e.b:e.a;if(n.e.size!==2)break;}
      }
      for(const e of w.sheet.edges){const rim=e.l!==e.r,k=n=>rim?.9:.04+.44*e.d*(fade.get(n)??1);put(e.a.x,e.a.z,e.b.x,e.b.z,e.t,k(e.a),rim&&e.r?-1:1,k(e.b));}
      for(const h of w.sheet.hair)put(h[0],h[1],h[2],h[3],h[4],h[5]<0?.66+.1*-h[5]:.02+.30*h[5],1); // минус: царапина от камня
      // Недоросшие трещины льдин рисуются там, откуда льдина откололась: её верх читает карту по исходному месту.
      for(const p of w.pieces){const C=Math.cos(p.yaw0),S=Math.sin(p.yaw0);
        for(const e of p.g.edges)if(!e.l&&!e.r)put(p.x0+e.a.x*C-e.a.z*S,p.z0+e.a.x*S+e.a.z*C,p.x0+e.b.x*C-e.b.z*S,p.z0+e.b.x*S+e.b.z*C,e.t,.04+.44*e.d,1);
        for(const h of p.g.hair)put(p.x0+h[0]*C-h[1]*S,p.z0+h[0]*S+h[1]*C,p.x0+h[2]*C-h[3]*S,p.z0+h[2]*S+h[3]*C,0,.02+.30*h[5],1);}
      const old=this.lines.geometry,g=new T.InstancedBufferGeometry();g.setAttribute('position',old.getAttribute('position').clone?.()??old.getAttribute('position'));
      g.setAttribute('seg',new T.InstancedBufferAttribute(seg.slice(0,Math.max(4,4*i)),4));g.setAttribute('info',new T.InstancedBufferAttribute(info.slice(0,Math.max(4,4*i)),4));
      g.instanceCount=i;this.lines.visible=i>0;this.lines.geometry=g;old.dispose();
      this.seenSkin=-1;
    }
    if(this.seenSkin!==w.skinRev){
      this.seenSkin=w.skinRev;
      const pos=[];for(const h of w.holes)for(const f of h.faces)for(const k of f)pos.push(h.poly[k][0],h.poly[k][1],h.young||0);
      const old2=this.water.geometry,g2=new T.BufferGeometry();g2.setAttribute('position',new T.BufferAttribute(new Float32Array(pos.length?pos:9),3));
      this.water.visible=pos.length>0;this.water.geometry=g2;old2.dispose();this.dirty=true;
    }
    if(!far&&!this.dirty)return;
    if(far){c.x=Math.round(cam.x);c.z=Math.round(cam.z);u.uCuts.value.set(c.x,c.z,CUTS.span);}
    this.dirty=w.clock<this.until; // пока трещина бежит, карта обновляется каждый кадр
    this.own.uNow.value=w.clock;const r=this.r,line=this.lines.visible;
    if(!r)return;
    for(const [y,n,size] of [[0,CUTS.size,CUTS.span],[CUTS.size,CUTS.farSize,CUTS.far]]){
      this.own.uView.value.set(c.x,c.z,size);this.lines.visible=line&&!y;
      const t=this.map;t.viewport.set(0,y,n,n);t.scissor.set(0,y,n,n);r.setRenderTarget(t);r.setClearColor(0,0);r.clear(true,true,false);r.render(this.drawing,this.flat);
    }
    this.lines.visible=line;r.setRenderTarget(null);
  }
  draw(pieces){
    const g=this.mesh.geometry,{position,light,rest}=g.attributes;
    let i=0,deep=0,snow=0;
    const put=(p,l,q)=>{position.array.set(p,3*i);rest.array[4*i]=q[0];rest.array[4*i+1]=q[1];rest.array[4*i+2]=deep-p[1];rest.array[4*i+3]=snow;light.array[i++]=l;};
    for(const p of pieces){
      if(i+24*p.shape.length>MAX_VERTICES)break;
      deep=p.level;snow=p.powder||0;
      const fade=p.chip?Math.min(1,p.life/3):1,c=Math.cos(p.yaw),s=Math.sin(p.yaw),angle=Math.hypot(p.tx,p.tz),ux=angle?p.tx/angle:1,uz=angle?p.tz/angle:0,C=Math.cos(angle),S=Math.sin(angle);
      const vertex=(x,z,y)=>{
        const X=fade*(x*c-z*s),Z=fade*(x*s+z*c),a=X*ux+Z*uz,b=a*C+y*S-a;
        return [p.x+X+b*ux,p.y+y*C-a*S,p.z+Z+b*uz];
      };
      const face=(scale,y)=>p.shape.map(([x,z])=>vertex(x*scale,z*scale,y));
      const height=p.h*fade,lip=Math.min(.012,height*.2);
      const top=face(p.chip?.90:1-.022/Math.max(p.r,.1),lip*.4+snow*.54),edge=face(p.chip?1:1-.006/Math.max(p.r,.1),-lip*.6),bottom=face(p.chip?.9:1-.03/Math.max(p.r,.1),-height);
      const c0=Math.cos(p.yaw0),s0=Math.sin(p.yaw0);
      const home=p.shape.map(([x,z])=>[p.x0+x*c0-z*s0,p.z0+x*s0+z*c0]);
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
