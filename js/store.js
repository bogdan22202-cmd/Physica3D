import { WORLD, WORLD_OLD, SEA_DEPTH, stretch } from './island.js';
// Остров хранится в браузере на этом устройстве (IndexedDB)
const open = () => new Promise((ok, no) => { const r = indexedDB.open('physica3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('s', mode), q = f(t.objectStore('s')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
// Новый большой остров лежит под своим именем: сохранение прежнего маленького не трогаем
// У каждого режима свой остров: slot '' это креатив, '.survival' выживание
export const saveIsland = (d, slot = '') => run('readwrite', (s) => s.put(d, 'island2' + slot));
export const hasIsland = async (slot = '') => !!await run('readonly', (s) => s.count('island2' + slot));
// То, что долго придумывать (рельеф, деревья, камни), хранится рядом и берётся готовым при следующем запуске
export const saveMade = (key, m, slot = '') => run('readwrite', (s) => s.put({ key, ...m }, 'made' + slot));
export async function loadMade(key, slot = '') { const d = await run('readonly', (s) => s.get('made' + slot)); return d?.key === key ? d : null; }
export async function loadIsland(N, slot = '') { const d = await run('readonly', (s) => s.get('island2' + slot)); return d && resample(d, N ?? d.N); }

// Метаданные собираются перед асинхронным чтением GPU. Пустой или устаревший снимок нельзя записывать.
export async function captureCheckpoint(sim, metadata, freeze, current) {
  const d = await sim.save();
  if (!d || !current()) throw Error('Снимок острова недоступен');
  await freeze(d);
  if (!current() || sim.r.getContext().isContextLost()) throw Error('Снимок острова недоступен');
  return { ...d, ...metadata };
}

// Средние по площади ячеек. A = высота, глубина воды, взвесь, слой почвы.
// В отличие от выборки по центрам, интеграл каждого канала сохраняется.
function overlapAxes(M,N,from){
  const ratio = WORLD / from * M / N, offset = (M - N * ratio) / 2;
  const axes = Array.from({length:N}, (_, i) => {
    const lo = offset + i * ratio, hi = lo + ratio, bins = [];
    for (let k = Math.max(0, Math.floor(lo)); k < Math.min(M, Math.ceil(hi)); k++) {
      const w = Math.max(0, Math.min(hi, k+1) - Math.max(lo, k)) / ratio;
      if (w > 0) bins.push(k,w);
    }
    let cover=0;for(let k=1;k<bins.length;k+=2)cover+=bins[k];
    return {bins, cover};
  });
  return axes;
}

// Два байта на узел: возраст плиты и доля смытого снега.
// Среднее по площади сохраняет узкую полосу смыва при смене детализации.
export function frostGrid(src,M,N,from=WORLD){
  if(!(src instanceof Uint8Array)||src.length!==2*M*M)return null;
  if(M===N&&from===WORLD)return src;
  const axes=overlapAxes(M,N,from),out=new Uint8Array(N*N*2);
  for(let j=0,t=0;j<N;j++)for(let i=0;i<N;i++,t+=2){
    const X=axes[i].bins,Z=axes[j].bins;
    let age=0,wash=0;
    for(let z=0;z<Z.length;z+=2)for(let x=0;x<X.length;x+=2){
      const k=2*(Z[z]*M+X[x]),w=Z[z+1]*X[x+1];
      age+=src[k]*w;wash+=src[k+1]*w;
    }
    out[t]=Math.round(age);out[t+1]=Math.round(wash);
  }
  return out;
}
export function conserveGrid(src, M, N, from = WORLD) {
  if (M === N && from === WORLD) return src;
  const axes=overlapAxes(M,N,from);
  const out = new Float32Array(N*N*4);
  for (let j=0,t=0;j<N;j++) for (let i=0;i<N;i++,t+=4) {
    const X=axes[i], Z=axes[j], sea=SEA_DEPTH*Math.max(0,1-X.cover*Z.cover);
    let h=-sea,d=sea,m=0,l=0;
    for (let z=0;z<Z.bins.length;z+=2) {
      const base=Z.bins[z]*M,wz=Z.bins[z+1];
      for(let x=0;x<X.bins.length;x+=2) {
        const k=(base+X.bins[x])*4,w=X.bins[x+1]*wz;
        h+=src[k]*w; d+=src[k+1]*w; m+=src[k+2]*w; l+=src[k+3]*w;
      }
    }
    out[t]=h;out[t+1]=d;out[t+2]=m;out[t+3]=l;
  }
  return out;
}

// Если сменили точность, переносим рельеф и воду на другую сетку
export function resample(d, N) {
  const W = d.world || WORLD_OLD, same = d.N === N && W === WORLD;
  const M = d.N, C = d.cover ? 2 : 1, c = same ? (d.cover || d.veg) : stretch(d.cover || d.veg, C, M, N, W, [0, 0]), veg = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) { veg[i * 4] = c[i * C] / 255; veg[i * 4 + 2] = C > 1 ? c[i * C + 1] / 255 : 0; } // cover: трава и поваленные деревья
  // RGBA16F: копируем все каналы одной ячейки, без интерполяции битов half.
  let mud=d.mud instanceof Uint16Array&&d.mud.length===M*M*4?d.mud:null;
  if(mud&&!same){
    const source=mud;mud=new Uint16Array(N*N*4);
    const at=i=>Math.floor(((i+.5)/N-.5)*WORLD/W*M+M*.5);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const x=at(i),z=at(j);
      if(x<0||z<0||x>=M||z>=M)continue;
      const k=(z*M+x)*4;
      for(let c=0;c<4;c++)mud[(j*N+i)*4+c]=source[k+c];
    }
  }
  const soil = d.soil && d.layer ? W === WORLD ? d.soil : Uint8Array.from(stretch(d.soil, 4, 1024, 1024, W, [0, 0, 0, 0])) : null; /* насыпанный грунт */ return { ...d, flow:same?d.flow:undefined, frost: frostGrid(d.frost,M,N,W), mud, soil, N, world: WORLD, moved: !same, data: conserveGrid(d.data, M, N, W), veg };
}
