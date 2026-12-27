// Обработка кадра: затенение в щелях, лучи солнца, свечение, цвет и сглаживание
import * as T from '../lib/three.min.js';
const ZL = `uniform float uZN; float zlin(float d){ return 80000.*uZN/(40000.+uZN-(d*2.-1.)*(40000.-uZN)); }`;
const AO = `out vec4 o; uniform sampler2D tDepth; uniform vec4 uRes; uniform vec2 uProj; ${ZL}
vec3 P(vec2 u){ float z=zlin(textureLod(tDepth,u,0.).r); return vec3((u*2.-1.)/uProj*z,-z); }
void main(){ vec3 p=P(vUv); if(-p.z>900.){ o=vec4(1.); return; } vec2 e=uRes.zw; vec3 a=P(vUv+vec2(e.x,0.))-p,b=p-P(vUv-vec2(e.x,0.)),c=P(vUv+vec2(0.,e.y))-p,d=p-P(vUv-vec2(0.,e.y)); vec3 n=cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d); float nl=length(n); n=nl>1e-9?n/nl:vec3(0.,0.,1.);
  float R=clamp(-p.z*.045,.45,9.), s=R*uProj.y*.5/-p.z, j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283, r=0.; for(int i=0;i<14;i++){ float f=(float(i)+.5)/14., t=j+float(i)*2.39996; vec2 u=vUv+vec2(cos(t)*uRes.y/uRes.x,sin(t))*s*f; vec3 v=P(u)-p; float l=dot(v,v); r+=max(0.,dot(v,n)/sqrt(l+1e-4)-.12)*max(0.,1.-l/(R*R*1.6)); }
  o=vec4(clamp(1.-r/14.*2.6,0.,1.),-p.z,0.,1.); }`;
const AOB = `out vec4 o; uniform sampler2D tA; uniform vec4 uRes; void main(){ vec2 c=texture(tA,vUv).rg; float r=c.x*1e-3,w=1e-3; for(int y=-2;y<=1;y++)for(int x=-2;x<=1;x++){ vec2 s=texture(tA,vUv+(vec2(x,y)+.5)*uRes.zw*2.).rg; float k=exp(-abs(s.y-c.y)/(c.y*.02+.05)); r+=s.x*k; w+=k; } o=vec4(r/w,c.y,0.,1.); }`;
const COPY = `out vec4 o; uniform sampler2D tScene,tDepth,tAO; uniform float uAO; void main(){ vec3 c=texture(tScene,vUv).rgb; if(uAO>0.) c*=mix(1.,texture(tAO,vUv).r,uAO); o=vec4(c,1.); gl_FragDepth=texture(tDepth,vUv).r; }`;
const RAYS = `out vec4 o; uniform sampler2D tDepth,tB; uniform vec4 uSunS; void main(){ vec2 d=(uSunS.xy-vUv)*.9/28.; vec2 u=vUv+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); vec3 r=vec3(0); float w=1.; for(int i=0;i<28;i++){ if(textureLod(tDepth,u,0.).r>.99999) r+=min(textureLod(tB,u,0.).rgb,vec3(6.))*w; w*=.955; u+=d; } o=vec4(r/28.*uSunS.z,1.); }`;
const DOWN = `out vec4 o; uniform sampler2D tA; uniform vec2 uPx; uniform float uK; vec3 s(vec2 d){ return clamp(texture(tA,vUv+d*uPx).rgb,vec3(0.),vec3(30.)); } void main(){ vec3 c=s(vec2(0))*4.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); c/=8.; if(uK>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uK*.6,uK*2.2,l); } o=vec4(c,1.); }`;
const UP = `out vec4 o; uniform sampler2D tA,tB; uniform vec2 uPx; void main(){ vec3 c=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) c+=texture(tA,vUv+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(texture(tB,vUv).rgb+c/16.*.85,1.); }`;
const TONE = `out vec4 o; uniform sampler2D tScene,tBloom,tRays,tB; uniform float uExp,uBloom,uRaysK,uClock; uniform vec3 uWarm;
vec3 film(vec3 x){ x=mat3(.842,.042,.042,.078,.878,.078,.080,.080,.880)*x; x=clamp((log2(max(x,1e-6))+12.47393)/16.5,0.,1.); vec3 a=x*x,b=a*a; x=15.5*b*a-40.14*b*x+31.96*b-6.868*a*x+.4298*a+.1191*x-.00232; x=pow(max(x,0.),vec3(1.44)); float l=dot(x,vec3(.2126,.7152,.0722)); x=l+(x-l)*1.30; return max(mat3(1.1969,-.0528,-.0530,-.0980,1.1519,-.0980,-.0990,-.0990,1.1511)*x,0.); }
void main(){ vec3 c=texture(tScene,vUv).rgb; if(uBloom>0.) c+=texture(tBloom,vUv).rgb*uBloom; if(uRaysK>0.) c+=texture(tRays,vUv).rgb*uRaysK; float K=uExp; if(uBloom>0.){ float m=0.; for(int i=0;i<12;i++) m+=log2(max(dot(texture(tB,vec2(float(i%4)+.5,float(i/4)+.5)/vec2(4.,3.)).rgb,vec3(.25,.6,.15)),.004)); m=exp2(m/12.)*K; K*=clamp(pow(.36/m,.42),.80,1.75); } vec2 q=vUv-.5; c*=1.-dot(q,q)*.42; c=film(c*K*uWarm); c=pow(c,vec3(1.)); c+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.; o=vec4(clamp(c,0.,1.),1.); }`;
const FXAA = `out vec4 o; uniform sampler2D tA; uniform vec4 uRes; uniform float uSharp; float L(vec3 c){ return dot(c,vec3(.3,.59,.11)); } void main(){ vec2 e=uRes.zw; vec3 m=texture(tA,vUv).rgb; float M=L(m),a=L(texture(tA,vUv+vec2(-1,-1)*e).rgb),b=L(texture(tA,vUv+vec2(1,-1)*e).rgb),c=L(texture(tA,vUv+vec2(-1,1)*e).rgb),d=L(texture(tA,vUv+vec2(1,1)*e).rgb); float lo=min(M,min(min(a,b),min(c,d))),hi=max(M,max(max(a,b),max(c,d))); if(hi-lo<max(.04,hi*.10)){ if(uSharp>0.){ vec3 l=(texture(tA,vUv+vec2(e.x,0.)).rgb+texture(tA,vUv-vec2(e.x,0.)).rgb+texture(tA,vUv+vec2(0.,e.y)).rgb+texture(tA,vUv-vec2(0.,e.y)).rgb)*.25; m=clamp(m+(m-l)*uSharp,0.,1.); } o=vec4(m,1.); return; }
  vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03125,.0078); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-8.,8.)*e; vec3 A=.5*(texture(tA,vUv+g*(1./3.-.5)).rgb+texture(tA,vUv+g*(2./3.-.5)).rgb), B=A*.5+.25*(texture(tA,vUv-g*.5).rgb+texture(tA,vUv+g*.5).rgb); float l=L(B); o=vec4(l<lo||l>hi?A:B,1.); o.rgb=clamp(o.rgb+(m-o.rgb)*uSharp*.35,0.,1.); }`;

export class Post {
  constructor(P, q) {
    this.P = P; this.q = q; const v = (value) => ({ value }); this.u = { tScene: v(null), tDepth: v(null), tAO: v(null), tA: v(null), tB: v(null), tBloom: v(null), tRays: v(null), uRes: v(new T.Vector4()), uProj: v(new T.Vector2()), uAO: v(0), uSunS: v(new T.Vector4()), uPx: v(new T.Vector2()), uK: v(0), uExp: v(1), uBloom: v(0), uRaysK: v(0), uWarm: v(new T.Vector3(1, 1, 1)), uClock: v(0), uSharp: v(0), uZN: v(0.25) };
    this.m = {}; for (const [k, f] of Object.entries({ AO, AOB, RAYS, DOWN, UP, TONE, FXAA })) this.m[k] = P.mat(f, this.u); this.m.COPY = P.mat(COPY, this.u, { depthTest: true, depthWrite: true, depthFunc: 1 });
  }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.free(); const rt = (a, b, o = {}) => new T.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, ...o });
    const dt = new T.DepthTexture(w, h, T.UnsignedIntType); dt.minFilter = dt.magFilter = T.NearestFilter;
    this.a = rt(w, h, { depthBuffer: true, depthTexture: dt, samples: this.q.msaa }); this.b = rt(w, h, { depthBuffer: true }); this.ldr = rt(w, h, { type: T.UnsignedByteType });
    this.ao = [rt(w / 2, h / 2), rt(w / 2, h / 2)]; this.rays = rt(w / 4, h / 4); this.bl = []; let x = w / 2, y = h / 2; for (let i = 0; i < 6 && y > 6; i++) { this.bl.push([rt(x, y), rt(x, y)]); x /= 2; y /= 2; }
  }
  free() { if (!this.a) return; this.a.depthTexture.dispose(); for (const t of [this.a, this.b, this.ldr, ...this.ao, this.rays, ...this.bl.flat()]) t.dispose(); }
  copy(cam) { // сцена без воды: добавляем затенение и готовим кадр, поверх которого рисуется вода
    const u = this.u, P = this.P; u.tScene.value = this.a.texture; u.tDepth.value = this.a.depthTexture; u.uAO.value = 0; u.uZN.value = cam.near;
    if (this.q.ao) { const w = this.w >> 1, h = this.h >> 1; u.uRes.value.set(w, h, 1 / w, 1 / h); u.uProj.value.set(cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]); P.run(this.m.AO, this.ao[0]); u.tA.value = this.ao[0].texture; P.run(this.m.AOB, this.ao[1]); u.tAO.value = this.ao[1].texture; u.uAO.value = 0.8; }
    P.run(this.m.COPY, this.b);
  }
  finish(exp, sunS, warm) {
    const u = this.u, P = this.P; u.uBloom.value = 0; u.uRaysK.value = 0;
    if (this.q.bloom) { const B = this.bl; let src = this.b; u.uK.value = 1.15 / exp; let w = this.w, h = this.h; B.forEach(([d], i) => { u.tA.value = src.texture; u.uPx.value.set(1 / w, 1 / h); P.run(this.m.DOWN, d); u.uK.value = 0; src = d; w = d.width; h = d.height; });
      if (this.q.rays && sunS.z > 0.01) { u.uSunS.value.copy(sunS); u.tB.value = B[1][0].texture; P.run(this.m.RAYS, this.rays); u.tRays.value = this.rays.texture; u.uRaysK.value = 0.26; }
      let up = B[B.length - 1][0]; for (let i = B.length - 2; i >= 0; i--) { u.tA.value = up.texture; u.tB.value = B[i][0].texture; u.uPx.value.set(1 / up.width, 1 / up.height); P.run(this.m.UP, B[i][1]); up = B[i][1]; } u.tBloom.value = up.texture; u.uBloom.value = 0.11; }
    u.tScene.value = this.b.texture; u.uExp.value = exp; u.uWarm.value.copy(warm); if (this.q.bloom) u.tB.value = this.bl[this.bl.length - 1][0].texture; P.run(this.m.TONE, this.q.fxaa ? this.ldr : null);
    if (this.q.fxaa) { u.tA.value = this.ldr.texture; u.uRes.value.set(this.w, this.h, 1 / this.w, 1 / this.h); P.run(this.m.FXAA, null); }
  }
}
