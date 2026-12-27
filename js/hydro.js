// Гидротехнические сооружения. Координаты хранятся в метрах, а не в клетках:
// при смене точности воды стенки и насосы заново привязываются к сетке.
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';

export const MAX_HYDRO = 48;
export const copyHydro = (items = []) => items.map(s => ({ ...s, a: { ...s.a }, b: { ...s.b } }));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function cell(p, N, corner = false) {
  const L = WORLD / N, round = corner ? Math.round : Math.floor;
  return [clamp(round((p.x + WORLD / 2) / L), 1, N - 2), clamp(round((p.z + WORLD / 2) / L), 1, N - 2)];
}
export function wallEdges(s, N) {
  let [x, z] = cell(s.a, N, true); const [ex, ez] = cell(s.b, N, true);
  const dx = Math.abs(ex - x), dz = Math.abs(ez - z), sx = Math.sign(ex - x), sz = Math.sign(ez - z), edges = [];
  let ix = 0, iz = 0;
  // Связный ступенчатый путь по границам клеток (без диагональных дыр).
  while (ix < dx || iz < dz) {
    if (iz >= dz || ix < dx && (ix + .5) * dz <= (iz + .5) * dx) {
      const nx = x + sx; edges.push({ x: Math.min(x, nx), z: z - 1, axis: 1, a: [x,z], b: [nx,z] }); x = nx; ix++;
    } else {
      const nz = z + sz; edges.push({ x: x - 1, z: Math.min(z,nz), axis: 0, a: [x,z], b: [x,nz] }); z = nz; iz++;
    }
  }
  return edges;
}
export function pumpCells(s,N) { const a=cell(s.a,N), b=cell(s.b,N); return {a,b,ai:a[1]*N+a[0],bi:b[1]*N+b[0]}; }
export function makeHydroMaps(items,N) {
  let walls=null, pumps=null; const used=new Set(), active=new Set();
  for (let i=0;i<items.length;i++) {
    const s=items[i];
    if(s.kind==='pump') {
      const {a,ai,bi}=pumpCells(s,N);
      // У двух насосов не может быть общей клетки: один отбор = один выпуск.
      if(ai===bi || used.has(ai)||used.has(bi)) continue;
      used.add(ai);used.add(bi); if(!s.on) continue;
      pumps ||= new Float32Array(N*N*4);
      const q=clamp(s.rate,1,500);
      pumps.set([a[0],a[1],-q,0],ai*4);pumps.set([a[0],a[1],q,0],bi*4);active.add(i);
    } else if(s.kind==='dam'||s.kind==='gate'&&!s.open) {
      const edges=wallEdges(s,N); if(!edges.length)continue;
      walls ||= new Float32Array(N*N*2);
      for(const e of edges){ const k=(e.z*N+e.x)*2+e.axis; walls[k]=Math.max(walls[k],s.crest+512); }
    }
  }
  return {walls,pumps,active};
}
export function validHydro(items,s,N) {
  if(items.length>=MAX_HYDRO) return 'Лимит сооружений: '+MAX_HYDRO;
  const length=Math.hypot(s.a.x-s.b.x,s.a.z-s.b.z);
  if(length>500) return 'Выбери точки не дальше 500 м друг от друга';
  if(s.kind==='pump') {
    const {ai,bi}=pumpCells(s,N); if(ai===bi) return 'Разнеси водозабор и выпуск хотя бы на одну клетку';
    for(const p of items.filter(p=>p.kind==='pump')){const v=pumpCells(p,N);if([v.ai,v.bi].some(k=>k===ai||k===bi))return 'Здесь уже есть водозабор или выпуск насоса';}
  } else {
    if (length>250) return 'Длина стены не более 250 м';
    const e=wallEdges(s,N); if(!e.length) return 'Выбери точки хотя бы через одну клетку';
    const keys=new Set(e.map(v=>((v.z*N+v.x)*2+v.axis)));
    for(const p of items.filter(p=>p.kind!=='pump'))if(wallEdges(p,N).some(v=>keys.has((v.z*N+v.x)*2+v.axis)))return 'Стены не должны накладываться друг на друга';
  }
  return '';
}

// Все сооружения – одна геометрия, не отдельная сцена из сотен объектов.
export function hydroMesh(items,N,pending,uniforms) {
  const P=[],C=[],L=WORLD/N, toWorld=v=>v*L-WORLD/2;
  const box=(ax,az,bx,bz,bottom,top,width,color,by=bottom,ty=top)=>{
    const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz)||1,wx=-dz/len*width/2,wz=dx/len*width/2;
    const a=[ax+wx,bottom,az+wz],b=[bx+wx,by,bz+wz],c=[bx-wx,by,bz-wz],d=[ax-wx,bottom,az-wz];
    const e=[a[0],top,a[2]],f=[b[0],ty,b[2]],g=[c[0],ty,c[2]],h=[d[0],top,d[2]];
    const face=(a,b,c,d,k)=>{ P.push(...a,...b,...c,...a,...c,...d);for(let i=0;i<6;i++)C.push(...color.map(x=>x*k));};
    face(a,b,f,e,.78);face(c,d,h,g,.64);face(d,a,e,h,.7);face(b,c,g,f,.85);face(e,f,g,h,1);face(a,d,c,b,.5);
  };
  const marker=(x,y,z,col)=>box(x-1.6,z,x+1.6,z,y-.3,y+3.8,3.2,col);
  for (const s of items) {
    if(s.kind==='pump') {
      const {a,b}=pumpCells(s,N), ax=toWorld(a[0]+.5),az=toWorld(a[1]+.5),bx=toWorld(b[0]+.5),bz=toWorld(b[1]+.5);
      const color=s.on?[.12,.40,.48]:[.25,.26,.27], ay=s.a.y+2,by=s.b.y+2;
      box(ax,az,bx,bz,ay-.35,ay+.35,Math.max(.8,L*.12),color,by-.35,by+.35);
      marker(ax,s.a.y,az,[.08,.55,.72]);marker(bx,s.b.y,bz,[.78,.32,.05]); continue;
    }
    const e=wallEdges(s,N), gate=s.kind==='gate',open=gate&&s.open,col=gate?[.60,.32,.07]:[.36,.40,.43];
    for(const v of e)box(toWorld(v.a[0]),toWorld(v.a[1]),toWorld(v.b[0]),toWorld(v.b[1]),open?s.crest-.9:-70,s.crest,gate?Math.max(.8,L*.22):Math.max(1.5,L*.40),col);
    if(gate&&e.length) for(const v of [e[0].a,e[e.length-1].b]){const x=toWorld(v[0]),z=toWorld(v[1]);box(x-1.2,z,x+1.2,z,-70,s.crest+1.2,2.4,[.32,.35,.37]);}
  }
  if(pending)marker(pending.x,pending.y,pending.z,[.95,.60,.10]);
  if(!P.length)return null;
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(P),3));g.setAttribute('aColor',new T.BufferAttribute(new Float32Array(C),3));
  const m=new T.RawShaderMaterial({glslVersion:T.GLSL3,side:T.DoubleSide,uniforms,
    vertexShader:`precision highp float; uniform mat4 modelViewMatrix,projectionMatrix; in vec3 position,aColor; out vec3 col; out float dist; void main(){vec4 p=modelViewMatrix*vec4(position,1.);dist=length(p.xyz);col=aColor;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`precision highp float; uniform vec3 uSunC,uAmbT; uniform float uNight; in vec3 col; in float dist; out vec4 o; void main(){vec3 c=col*(.25+uAmbT*.55+uSunC*.28);c=mix(c,vec3(.15,.26,.30),1.-exp(-dist*.00012));o=vec4(c,1.);}`
  });
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=2;return mesh;
}
