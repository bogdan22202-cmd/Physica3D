// Материалы земли, коры, листьев и пены рисует видеокарта при запуске, картинок в игре нет.
// Каждый слой: нормаль (r, g), высота b, оттенок a. Все слои бесшовные.
import * as T from '../lib/three.min.js';
export const LAYER = { rock: 0, sand: 1, grass: 2, dirt: 3, bark: 4, foam: 5, leaf: 6, clay: 7, gravel: 8, strata: 9, snow: 10, ice: 11, basalt: 12, plank: 13, steel: 14 };
// Каждый материал собирается отдельной программой: один шейдер на все слои Direct3D (Windows) собирал
// около 7 с, отдельные занимают по 0,03-0,25 с.
const GEN = `out vec4 o; const int uLayer=LAYER;
uint H(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v.x^v.y; }
float h1(vec2 p, vec2 per, float s){ ivec2 i=ivec2(mod(p,per)); return float(H(uvec2(i)+uvec2(uint(s)*131u+7u,uint(s)*57u))&0xffffffu)/16777215.; }
vec2 h2(vec2 p, vec2 per, float s){ return vec2(h1(p,per,s),h1(p,per,s+31.)); }
float vn(vec2 p, vec2 per, float s){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(i,per,s),h1(i+vec2(1,0),per,s),f.x),mix(h1(i+vec2(0,1),per,s),h1(i+1.,per,s),f.x),f.y); }
float fbm(vec2 u, float f, int oc, float s){ float a=.5,r=0.,n=0.; for(int i=0;i<oc;i++){ r+=a*vn(u*f,vec2(f),s+float(i)); n+=a; f*=2.; a*=.52; } return r/n; }
vec3 wor(vec2 u, vec2 f, float s, out vec2 id){ vec2 p=u*f,i=floor(p),q=fract(p); float a=9.,b=9.; id=vec2(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=i+g; vec2 d=g+h2(c,f,s)*.9+.05-q; float l=dot(d,d); if(l<a){ b=a;a=l;id=mod(c,f); } else if(l<b) b=l; } return vec3(sqrt(a),sqrt(b),0); }
// штрихи-травинки: x — высота, y — оттенок
vec2 blades(vec2 u, float f, float s, float len, float wid){ vec2 p=u*f,i=floor(p),q=fract(p); vec2 r=vec2(0); for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 g=vec2(x,y),c=i+g; float a=h1(c,vec2(f),s)*6.283; vec2 b=g+h2(c,vec2(f),s+3.)-q, d=vec2(cos(a),sin(a))*len*(.6+.8*h1(c,vec2(f),s+9.));
  float t=clamp(dot(-b,d)/dot(d,d),0.,1.), l=length(b+d*t)/(wid*(1.02-t)); float hh=(.35+.65*t)*(1.-smoothstep(.55,1.,l))*(.6+.4*h1(c,vec2(f),s+12.)); if(hh>r.x) r=vec2(hh,h1(c,vec2(f),s+17.)); } return r; }
void main(){ vec2 u=vUv, id; float h=0., t=0.;
#if LAYER==0
  { vec2 w=u+(vec2(fbm(u,4.,4,1.),fbm(u,4.,4,2.))-.5)*.16; float f=0.,am=.55; for(int k=0;k<3;k++){ float sc=k==0?4.:k==1?9.:21.; vec3 c=wor(w,vec2(sc,sc*1.0),5.+float(k),id); vec2 dr=h2(id,vec2(sc),40.+float(k))-.5; vec2 loc=fract(w*sc)-.5;
        f+=am*(h1(id,vec2(sc),60.+float(k))*.55+.35+dot(loc,dr)*.9 - .45*(1.-smoothstep(.0,.09,c.y-c.x))); am*=.45; }
    h=f*.75+fbm(u,8.,6,9.)*.35; t=fbm(w,5.,5,14.); }
#elif LAYER==1
  { float wv=fbm(u,3.,4,21.); float rp=sin(6.2832*(u.y*15.+u.x*3.+wv*3.2)); rp=rp*.5+.5; rp=pow(rp,1.4)*smoothstep(.3,.65,fbm(u,4.,3,26.)); h=.35+rp*.28+fbm(u,24.,3,23.)*.22+h1(u*1024.,vec2(1024.),2.)*.10; t=fbm(u,6.,5,25.)*.7+h1(floor(u*512.),vec2(512.),4.)*.3; }
#elif LAYER==2
  { vec2 a=blades(u,20.,31.,1.25,.17), b=blades(u,31.,33.,1.3,.17), c=blades(u,43.,35.,1.2,.19); a.x*=1.; b.x*=.8; c.x*=.6; vec2 r=a.x>b.x?a:b; r=r.x>c.x?r:c; h=r.x*.85+fbm(u,6.,4,38.)*.15; t=r.y*.6+fbm(u,5.,4,39.)*.4; }
#elif LAYER==3
  { h=fbm(u,7.,6,41.)*.45; t=fbm(u,9.,4,42.)*.5; for(int k=0;k<3;k++){ float sc=k==0?9.:k==1?19.:37.; vec3 c=wor(u+(fbm(u,16.,2,44.)-.5)*.02,vec2(sc),45.+float(k),id); float r=.18+.24*h1(id,vec2(sc),48.+float(k)), pr=step(k==0?.68:.45,h1(id,vec2(sc),52.+float(k))); float q=c.x/r; if(q<1.&&pr>.5){ float ph=.30+sqrt(1.-q*q)*r*(k==0?1.3:k==1?.9:.6)+.05*fbm(u,40.,2,3.); if(ph>h){ h=ph; t=.5+.5*h1(id,vec2(sc),56.); } } } }
#elif LAYER==4
  { vec2 w=u+vec2((fbm(u,5.,3,61.)-.5)*.06,0.); vec3 c=wor(w,vec2(13.,4.),62.,id), d=wor(w,vec2(29.,9.),63.,id); h=smoothstep(.02,.45,c.y-c.x)*.6+smoothstep(0.,.4,d.y-d.x)*.25+fbm(u,20.,3,64.)*.15; t=fbm(u,6.,4,65.); }
#elif LAYER==5
  { vec2 w=u+(vec2(fbm(u,5.,4,71.),fbm(u,5.,4,72.))-.5)*.14; vec3 a=wor(w,vec2(7.),73.,id), b=wor(w,vec2(17.),74.,id), c=wor(w,vec2(41.),75.,id); float n=(1.-smoothstep(0.,.30,a.y-a.x))*.55+(1.-smoothstep(0.,.34,b.y-b.x))*.34+(1.-smoothstep(0.,.4,c.y-c.x))*.18; h=clamp(n*.72+fbm(u,6.,5,77.)*.42-.02,0.,1.); t=(1.-smoothstep(.1,.5,c.x)); }
#elif LAYER==7
  { vec2 w=u+(vec2(fbm(u,8.,3,91.),fbm(u,8.,3,92.))-.5)*.05; vec3 a=wor(w,vec2(9.),93.,id), b=wor(w,vec2(23.),94.,id); float c1=smoothstep(.0,.085,a.y-a.x), c2=smoothstep(.0,.10,b.y-b.x), m=smoothstep(.40,.62,fbm(u,4.,3,95.)); h=.42+.20*c1*m+.10*c2*m+(1.-m)*.26+fbm(u,18.,4,96.)*.16-.06; t=fbm(u,7.,5,97.); } // глина: гладкая, местами в трещинах
#elif LAYER==8
  { h=.10+fbm(u,30.,3,101.)*.15; t=.3; for(int k=0;k<4;k++){ float sc=k==0?8.:k==1?15.:k==2?27.:46.; vec3 c=wor(u+(fbm(u,20.,2,103.)-.5)*.015,vec2(sc),105.+float(k),id); float r=.34+.16*h1(id,vec2(sc),108.+float(k)); float q=c.x/r; if(q<1.&&h1(id,vec2(sc),112.+float(k))>(k<2?.35:.12)){ float ph=.22+pow(1.-q*q,.42)*(k==0?.62:k==1?.46:k==2?.34:.22)*(.75+.35*h1(id,vec2(sc),118.)); if(ph>h){ h=ph; t=h1(id,vec2(sc),116.); } } } } // окатанная галька
#elif LAYER==9
  { float wv=fbm(u,3.,4,121.); float y=u.y*11.+wv*1.6; float i0=floor(y), f=fract(y); vec2 P=vec2(1.,11.); float a=h1(vec2(0.,i0),P,122.), b=h1(vec2(0.,i0+1.),P,122.); float led=mix(a,b,smoothstep(.72,1.,f)); vec3 c=wor(u+vec2(wv*.05,0.),vec2(5.,11.),124.,id); h=led*.48+.14*smoothstep(.0,.12,c.y-c.x)-.10*smoothstep(.10,.0,abs(f-.86))+fbm(u,10.,6,126.)*.34; t=mix(a,b,smoothstep(.6,1.,f))*.6+fbm(u,6.,4,128.)*.4; } // слоистая скала
#elif LAYER==10
  { vec2 w=u+(vec2(fbm(u,5.,4,131.),fbm(u,5.,4,132.))-.5)*.07; float lump=fbm(w,6.,3,133.); vec3 a=wor(w,vec2(15.),134.,id); float clod=(1.-smoothstep(.05,.42,a.x))*step(.72,h1(id,vec2(15.),135.)); vec3 b=wor(u,vec2(74.),136.,id); float grain=1.-smoothstep(.0,.75,b.x);
    float crust=smoothstep(.44,.56,fbm(w,4.,5,137.)); h=.16+lump*.34+crust*.13+clod*.16+grain*.13*(.4+.6*h1(id,vec2(74.),138.))+h1(u*512.,vec2(512.),139.)*.06; t=h1(id,vec2(74.),140.)*.5+fbm(u,8.,5,141.)*.5; } // снег: комки, корка наста, крупинки
#elif LAYER==11
  { // молочные включения и пузырьки подо льдом
    vec2 w=u+.024*(vec2(fbm(u,6.,3,170.),fbm(u,5.,3,171.))-.5);
    vec3 c=wor(w,vec2(62.),174.,id);
    float bubble=(1.-smoothstep(.025,.16,c.x))*step(.77,h1(id,vec2(62.),175.));
    float mist=fbm(w,13.,5,176.);
    h=.4+.16*mist+.12*bubble; t=.65*mist+.6*bubble;
  }
#elif LAYER==12
  { // складки остывающей лавы и разрывы корки
    float k=fbm(u,5.,5,183.);
    vec2 w=u+.1*(vec2(k,fbm(u,6.,4,184.))-.5);
    vec3 c=wor(w,vec2(9.,14.),181.,id);
    float seam=1.-smoothstep(.008,.115,c.y-c.x);
    h=.55-.27*seam+.09*sin(6.283185*(w.y*27.+k*4.))+.16*fbm(w,68.,3,185.);
    t=seam;
  }
#elif LAYER==13
  { // годичные слои и волокна
    float bend=fbm(u,4.,4,190.);
    vec2 w=u+vec2(0.,.042*bend);
    float ring=sin(6.283185*(w.y*32.+bend*2.));
    float fibre=vn(w*vec2(13,288),vec2(13,288),191.);
    h=.42+.17*fibre+.052*ring; t=.22+.42*fibre+.28*bend+.11*ring;
  }
#elif LAYER==14
  {
    float polish=vn(u*vec2(9,412),vec2(9,412),201.);
    float scratch=smoothstep(.76,.94,vn(u*vec2(27,246),vec2(27,246),202.));
    h=.46+.08*polish-.11*scratch; t=.24+.45*polish+.21*scratch;
  }
#else
  { vec2 p=u; for(int k=0;k<4;k++){ float f=k<2?5.:7.; vec2 q=p*f,i=floor(q),g0=fract(q); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=i+g; float s=80.+float(k)*7.; if(h1(c,vec2(f),s+5.)<.52) continue; float a=h1(c,vec2(f),s)*6.283; vec2 d=g0-g-h2(c,vec2(f),s+1.); d=vec2(d.x*cos(a)+d.y*sin(a),d.y*cos(a)-d.x*sin(a)); float L=.62,x1=d.x/L; float wd=.24*(1.-x1*x1)*(1.+.35*x1); if(abs(x1)<1.&&abs(d.y)<wd){ float hh=.35+.12*float(k)+.15*(1.-abs(d.y)/wd)-.06*(1.-smoothstep(0.,.02,abs(d.y))); if(hh>h){ h=hh; t=h1(c,vec2(f),s+3.)*.8+.2*abs(x1); } } } } }
#endif
#if HD && LAYER<=10
  {
    float grain=vn(u*304.,vec2(304),210.+float(uLayer))-.5;
    float detail=grain;
    if(uLayer==0||uLayer==9){
      float vein=abs(fbm(u,17.,4,216.)-.48);
      detail=.45*grain+.46*(1.-smoothstep(.005,.038,vein));
    } else if(uLayer==2||uLayer==6){
      detail=h*(vn(u*vec2(154,75),vec2(154,75),218.)-.5);
    } else if(uLayer==4){
      detail=vn(u*vec2(188,24),vec2(188,24),221.)-.5;
    } else if(uLayer==5||uLayer==10){
      vec3 c=wor(u,vec2(128.),223.,id);
      detail=uLayer==5?h*(.36-smoothstep(.01,.23,c.y-c.x)):.27*grain+.5*(1.-smoothstep(.06,.37,c.x));
    } else if(uLayer==3||uLayer==7||uLayer==8){
      detail=.6*grain+.4*(vn(u*87.,vec2(87.),227.)-.5);
    }
    h+=.044*detail; t+=.32*detail;
  }
#endif
  o=vec4(0.,0.,clamp(h,0.,1.),clamp(t,0.,1.)); }`;
const NRM = `out vec4 o; uniform sampler2D t; uniform float uS,uP; void main(){ vec4 c=texture(t,vUv); vec2 e=vec2(uP,0.); float x=texture(t,vUv-e.xy).b-texture(t,vUv+e.xy).b, y=texture(t,vUv-e.yx).b-texture(t,vUv+e.yx).b; vec2 n=vec2(x,y)*uS; n/=sqrt(1.+dot(n,n)); o=vec4(n*.5+.5,c.b,c.a); }`;
export function buildMaterials(P, S, hd=false) {
  if(hd)S=Math.max(1024,S);
  const layers=hd?Object.keys(LAYER).length:11;
  const mk = { depthBuffer: false, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping };
  const tmp = new T.WebGLRenderTarget(S, S, { ...mk, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
  const arr = new T.WebGLArrayRenderTarget(S, S, layers, { ...mk, generateMipmaps: true }), x = arr.texture; x.wrapS = x.wrapT = T.RepeatWrapping; x.minFilter = T.LinearMipmapLinearFilter; x.magFilter = T.LinearFilter; x.generateMipmaps = true; x.anisotropy = S > 512 ? 8 : 2;
  const gen = Array.from({ length: layers }, (_, i) => P.mat(`#define LAYER ${i}\n#define HD ${hd ? 1 : 0}\n` + GEN, {})), b = P.mat(NRM, { t: { value: tmp.texture }, uS: { value: 1 }, uP: { value: 1 / S } }), k = S / 1024; const st = [16, 7, 7, 14, 10, 4, 6, 9, 13, 15, 8, 3, 8, 4, 2];
  P.compile([...gen, b]); // все программы собираются одновременно
  for (let i = 0; i < layers; i++) { P.run(gen[i], tmp); b.uniforms.uS.value = st[i] * k; x.mipmapsAutoUpdate = i === layers-1; P.run(b, arr, i); }
  P.r.setRenderTarget(null); tmp.dispose(); gen.forEach((m) => m.dispose()); b.dispose(); return arr;
}
// Объёмный шум для облаков
export function buildNoise3D(S) {
  let s = 77; const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), out = new Uint8Array(S * S * S * 4);
  const lat = (P) => Float32Array.from({ length: P * P * P * 3 }, R);
  const worley = (P) => { const L = lat(P); return (x, y, z) => { x *= P; y *= P; z *= P; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9; for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = (((Z + k + P) % P) * P + ((Y + j + P) % P)) * P + ((X + i + P) % P), dx = X + i + L[q * 3] - x, dy = Y + j + L[q * 3 + 1] - y, dz = Z + k + L[q * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } return 1 - Math.min(1, Math.sqrt(m)); }; };
  const value = (P) => { const L = lat(P); return (x, y, z) => { x *= P; y *= P; z *= P; const X = x | 0, Y = y | 0, Z = z | 0; let u = x - X, v = y - Y, w = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); let r = 0; for (let k = 0; k < 8; k++) { const i = k & 1, j = (k >> 1) & 1, l = k >> 2; r += L[(((Z + l) % P) * P + ((Y + j) % P)) * P + ((X + i) % P)] * (i ? u : 1 - u) * (j ? v : 1 - v) * (l ? w : 1 - w); } return r; }; };
  const v = [value(4), value(8), value(16)], w = [worley(4), worley(8), worley(14)];
  for (let k = 0, q = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++, q += 4) { const x = i / S, y = j / S, z = k / S; const p = v[0](x, y, z) * 0.55 + v[1](x, y, z) * 0.3 + v[2](x, y, z) * 0.15, a = w[0](x, y, z), b = w[1](x, y, z), c = w[2](x, y, z); out[q] = 255 * Math.min(1, Math.max(0, p * 0.55 + a * 0.45)); out[q + 1] = 255 * (b * 0.6 + c * 0.4); out[q + 3] = 255; }
  const t = new T.Data3DTexture(out, S, S, S); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
