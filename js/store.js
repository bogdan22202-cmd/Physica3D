import { WORLD, WORLD_OLD, SEA_DEPTH, stretch } from './island.js';
// Остров хранится в браузере на этом устройстве (IndexedDB)
const open = () => new Promise((ok, no) => { const r = indexedDB.open('physica3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('s', mode), q = f(t.objectStore('s')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
// Новый большой остров лежит под своим именем: сохранение прежнего маленького не трогаем
// У каждого режима свой остров: slot '' это креатив, '.survival' выживание
export const saveIsland = (d, slot = '') => run('readwrite', (s) => s.put(d, 'island2' + slot));
// То, что долго придумывать (рельеф, деревья, камни), хранится рядом и берётся готовым при следующем запуске
export const saveMade = (key, m, slot = '') => run('readwrite', (s) => s.put({ key, ...m }, 'made' + slot));
export async function loadMade(key, slot = '') { const d = await run('readonly', (s) => s.get('made' + slot)); return d?.key === key ? d : null; }
export async function loadIsland(N, slot = '') { const d = await run('readonly', (s) => s.get('island2' + slot)); return d && resample(d, N); }

// Если сменили точность, переносим рельеф и воду на другую сетку
export function resample(d, N) {
  const W = d.world || WORLD_OLD, same = d.N === N && W === WORLD;
  const M = d.N, C = d.cover ? 2 : 1, c = stretch(d.cover || d.veg, C, M, N, W, [0, 0]), veg = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) { veg[i * 4] = c[i * C] / 255; veg[i * 4 + 2] = C > 1 ? c[i * C + 1] / 255 : 0; } // cover: трава и поваленные деревья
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
  const soil = d.soil && d.layer ? W === WORLD ? d.soil : Uint8Array.from(stretch(d.soil, 4, 1024, 1024, W, [0, 0, 0, 0])) : null; /* насыпанный грунт */ return { ...d, mud, soil, N, world: WORLD, moved: !same, data: same ? d.data : stretch(d.data, 4, M, N, W, [-SEA_DEPTH, SEA_DEPTH, 0, 0]), veg };
}
