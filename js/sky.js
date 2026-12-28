// Небо: рассеяние света в атмосфере и объёмные облака.
// Панорама считается по частям, несколько строк за кадр, поэтому почти ничего не стоит.
import * as T from '../lib/three.min.js';
import { CELLS } from './weather.js';
const BR = [6.45e-6, 15.4e-6, 33.2e-6], BM = 5e-6, SR = [5.8e-6, 13.5e-6, 33.1e-6], RE = 6371e3, RA = 6431e3, SUN_E = 10.5;

const depthTo = (h, cy) => { // оптическая толща от высоты h вверх под углом cos = cy
  const r = RE + h, b = r * cy, L = -b + Math.sqrt(Math.max(0, b * b - r * r + RA * RA)); let a = 0, m = 0; const n = 12;
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, t = L * u * u, dt = L * 2 * u / n, y = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * cy) - RE); a += Math.exp(-y / 8000) * dt; m += Math.exp(-y / 1200) * dt; } return [a, m]; };
const trans = (h, cy) => { const [a, m] = depthTo(h, cy); return BR.map((b) => Math.exp(-(b * a + BM * 1.1 * m))); };
function scatter(d, s) {
  const mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2], pr = 0.0597 * (1 + mu * mu), g = 0.76, pm = 0.1194 * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  const dy = Math.max(d[1], 0.01), b = RE * dy, L = -b + Math.sqrt(b * b - RE * RE + RA * RA), c = [0, 0, 0]; let a = 0, m = 0; const n = 12;
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, t = L * u * u, dt = L * 2 * u / n, h = Math.sqrt(RE * RE + t * t + 2 * RE * t * dy) - RE, er = Math.exp(-h / 8000) * dt, em = Math.exp(-h / 1200) * dt; a += er; m += em;
    const sy = s[1] + t * mu / RE, [sa, sm] = depthTo(h, sy), hor = Math.min(1, Math.max(0, (sy + 0.06) / 0.08)); for (let k = 0; k < 3; k++) c[k] += Math.exp(-(BR[k] * (a + sa * 1.55) + BM * 1.1 * (m + sm * 1.55))) * (SR[k] * er * (pr + 0.045) + BM * em * (pm + 0.02)) * hor; }
  return c.map((x) => x * SUN_E * 1.35);
}

const GL = `
const vec3 BR=vec3(6.45,15.4,33.2)*1e-6, SR=vec3(5.8,13.5,33.1)*1e-6; const float BM=5e-6, RE=6371e3, RA=6431e3;
vec2 dep(float h,float cy){ float r=RE+h,b=r*cy,L=-b+sqrt(max(0.,b*b-r*r+RA*RA)); vec2 a=vec2(0); for(int i=0;i<6;i++){ float u=(float(i)+.5)/6.,t=L*u*u,dt=L*2.*u/6.,y=max(0.,sqrt(r*r+t*t+2.*r*t*cy)-RE); a+=exp(-y/vec2(8000.,1200.))*dt; } return a; }
vec3 scatter(vec3 d, vec3 s){ float mu=dot(d,s),pr=.0597*(1.+mu*mu),g=.76,pm=.1194*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5)); float dy=max(d.y,.01),b=RE*dy,L=-b+sqrt(b*b-RE*RE+RA*RA); vec3 c=vec3(0); vec2 a=vec2(0);
  for(int i=0;i<12;i++){ float u=(float(i)+.5)/12.,t=L*u*u,dt=L*2.*u/12.,h=t*dy+t*t*(1.-dy*dy)/(2.*RE); vec2 e=exp(-h/vec2(8000.,1200.))*dt; a+=e; float sy=s.y+t*mu/RE; vec2 q=a+dep(h,sy)*1.55; c+=exp(-(BR*q.x+BM*1.1*q.y))*(SR*e.x*(pr+.045)+BM*e.y*(pm+.02))*clamp((sy+.06)/.08,0.,1.); }
  return c*${(SUN_E * 1.35).toFixed(3)}; }`;
// Плотность облаков, общая для неба и для теней на земле
// eye: где стоит глаз. Панорама считает небо от начала карты, а туче нужно настоящее место
export const CLOUD = (eye) => `${CELLS}uniform sampler3D t3; uniform sampler2D tNoise; uniform float uCT,uRainy; uniform vec2 uCO;
const float C0=1100.,C1=2300.;
float cloud(vec3 p, bool fine){ float h=(p.y-C0)/(C1-C0); if(h<0.||h>1.) return 0.; vec2 q=p.xz-uCO;
  float cov=textureLod(tNoise,q*.000043,0.).r*.65+textureLod(tNoise,q*.000125+.37,0.).r*.35; float storm=stormAt(p.xz+${eye},textureLod(tNoise,(p.xz+${eye})*.00021,0.).r*.7+textureLod(tNoise,(p.xz+${eye})*.00083,0.).r*.3); cov=mix(smoothstep(.40,.74,cov),.62+.38*cov,max(uRainy*.45,storm)); cov=max(cov,storm*.93);
  float s=textureLod(t3,vec3(q.x,p.y*1.25,q.y)/3300.,0.).r; float prof=smoothstep(0.,.10,h)*(1.-smoothstep(mix(.35,.75,cov),1.,h));
  float d=clamp((s*prof-(1.-cov*.80))/(cov*.55+.02),0.,1.); if(fine&&d>0.){ float e=textureLod(t3,vec3(q.x,p.y,q.y)/690.+uCT*.0006,0.).g*.65+textureLod(t3,vec3(q.x,p.y,q.y)/260.,0.).g*.35; d=clamp((d-(1.-e)*.42)/.62,0.,1.); } return d; }
`;
const PANO = `out vec4 o; uniform float uNight; uniform vec3 uSunP,uSun,uSunC,uAmbT,uAmbB; uniform float uSteps; uniform vec2 uEye; ${CLOUD('uEye')} ${GL}
float hg(float m,float g){ return .0796*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5); }
void main(){ float a=(vUv.x-.5)*6.2831853, y=vUv.y*vUv.y, r=sqrt(max(0.,1.-y*y)); vec3 d=vec3(cos(a)*r,max(y,.0005),sin(a)*r);
  vec3 bg=scatter(d,uSunP); float L0=dot(bg,vec3(.3,.5,.2)); bg=mix(bg,L0*vec3(.72,.98,1.34),.62*smoothstep(.05,.35,uSunP.y)*exp(-d.y*5.)); bg+=vec3(.0050,.0085,.0190)*uNight*(.6+.8*exp(-d.y*3.)); bg=mix(bg,uAmbT*(.55+.5*d.y),uRainy*.9);
  vec3 c=vec3(0); float T=1.; if(d.y>.012){ float t0=C0/d.y,t1=min(C1/d.y,t0+9000.),dt=(t1-t0)/uSteps, j=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5), mu=dot(d,uSun), ph=.62*hg(mu,.72)+.38*hg(mu,-.15), tm=0.,wm=0.;
    for(int i=0;i<64;i++){ if(float(i)>=uSteps||T<.02) break; float t=t0+(float(i)+j)*dt; vec3 p=d*t; float den=cloud(p,true); if(den>.003){ float se=den*.021, od=0.; for(int k=1;k<=5;k++){ float l=float(k*k)*28.; od+=cloud(p+uSun*l,k<3)*float(2*k-1)*28.; } od*=.021;
        float h=(p.y-C0)/(C1-C0), wetC=stormAt(p.xz+uEye,.5); float bs=exp(-od), ms=.5*exp(-od*.28)+.22*exp(-od*.07); vec3 S=uSunC*(ph*bs*3.6+ms*.34)*(1.-.55*exp(-se*160.)*(1.-smoothstep(.3,1.,mu)))*(1.-.62*max(uRainy*.6,wetC))+mix(uAmbB*.8,uAmbT*1.25,h)*.75*(1.-.45*wetC*(1.-h));
        float ex=exp(-se*dt); c+=S*(1.-ex)*T; T*=ex; tm+=t*T; wm+=T; } }
    float dist=wm>0.?tm/wm:t0; float hz=exp(-dist/26000.)*smoothstep(.012,.06,d.y); c=mix(bg*(1.-T),c,hz); }
  o=vec4(bg*T+c, T); }`;

export class Sky {
  constructor(P, u, n3, w, h, bands, steps) {
    this.P = P; this.bands = bands; this.i = 0; this.u = u; this.w = w; this.h = h;
    this.rt = [0, 1, 2].map(() => new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping }));
    u.t3 = { value: n3 }; u.uCT = { value: 0 }; u.uCO = { value: new T.Vector2() }; u.uEye = { value: new T.Vector2() }; u.uSunP = { value: new T.Vector3(0, 1, 0) }; this.off = new T.Vector2(); this.real = new T.Vector3(0, 1, 0); this.acc = 0; u.uSteps = { value: steps }; this.m = P.mat(PANO, u); this.dir = new T.Vector3();
  }
  light(sun, rainy, night) { // цвет солнца и рассеянного света для всей сцены
    const s = [sun.x, sun.y, sun.z], t = trans(0, Math.max(sun.y, -0.02)).map((x) => Math.pow(x, 1.75)), up = Math.min(1, Math.max(0, (sun.y + 0.02) / 0.06)), k = 3.3 * up * (1 - 0.86 * rainy);
    const mk = 0.5 * night * (1 - 0.8 * rainy); this.u.uSunC.value.set(t[0] * k + 0.42 * mk, t[1] * k + 0.55 * mk, t[2] * k + 0.80 * mk); const nb = [0.012, 0.019, 0.036].map((x) => x * night); const a = [0, 0, 0]; let w = 0;
    for (const e of [0.15, 0.45, 0.85]) for (let i = 0; i < 6; i++) { const q = i * 1.0472 + e, r = Math.sqrt(1 - e * e), c = scatter([Math.cos(q) * r, e, Math.sin(q) * r], s); for (let j = 0; j < 3; j++) a[j] += c[j] * (e + 0.25); w += e + 0.25; }
    const g = (a[0] + a[1] + a[2]) / (3 * w), A = a.map((x) => (x / w) * (1 - rainy) * 1.55 + (g * 1.15 + 0.05) * rainy + 0.012 + t[1] * 0.05 * up);
    for (let i = 0; i < 3; i++) A[i] += nb[i]; this.u.uAmbT.value.set(...A); const S = this.u.uSunC.value, b = Math.max(sun.y, 0) * 0.13; this.u.uAmbB.value.set(A[0] * 0.38 + S.x * b * 1.05, A[1] * 0.38 + S.y * b * 0.95, A[2] * 0.36 + S.z * b * 0.66);
    const lum = (S.x * 0.3 + S.y * 0.5 + S.z * 0.2) * Math.max(sun.y, 0.08) * 0.7 + (A[0] * 0.3 + A[1] * 0.5 + A[2] * 0.2); return Math.min(4.2 - 1.1 * night, 1.38 / Math.pow(lum + 0.02, 0.70));
  }
  bandDraw(i) { const r = this.rt[2], y0 = Math.floor(this.h * i / this.bands), y1 = Math.floor(this.h * (i + 1) / this.bands); r.scissorTest = true; r.scissor.set(0, y0, this.w, y1 - y0); this.P.run(this.m, r); }
  latch() { const u = this.u; u.uCT.value = u.uClock.value; u.uCO.value.copy(this.off); u.uEye.value.set(u.uCam.value.x, u.uCam.value.z); u.uSunP.value.copy(this.real); }
  fill() { this.latch(); for (let k = 0; k < 2; k++) { for (let i = 0; i < this.bands; i++) this.bandDraw(i); this.rt.unshift(this.rt.pop()); } this.i = 0; this.bind(0); }
  bind(m) { const u = this.u; u.tSkyA.value = this.rt[1].texture; u.tSkyB.value = this.rt[0].texture; u.uSkyMix.value = m; }
  // rt[1] показываем, к rt[0] плавно переходим, rt[2] в это время рисуем
  update(steps) { // шаг зависит от времени, а не от числа кадров: на экране 120 Гц небо не считается вдвое чаще
    this.acc = Math.min(this.acc + steps, 2); while (this.acc >= 1) { this.acc--; if (this.i === 0) this.latch(); this.bandDraw(this.i++); if (this.i >= this.bands) { this.rt.unshift(this.rt.pop()); this.i = 0; } } this.bind(Math.min(1, (this.i + this.acc) / this.bands)); }
}
