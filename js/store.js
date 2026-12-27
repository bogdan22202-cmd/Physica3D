// Остров хранится в браузере на этом устройстве (IndexedDB)
const open = () => new Promise((ok, no) => { const r = indexedDB.open('physica3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('s', mode), q = f(t.objectStore('s')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
// Новый большой остров лежит под своим именем: сохранение прежнего маленького не трогаем
export const saveIsland = (d) => run('readwrite', (s) => s.put(d, 'island2'));
// То, что долго придумывать (рельеф, деревья, камни), хранится рядом и берётся готовым при следующем запуске
export const saveMade = (key, m) => run('readwrite', (s) => s.put({ key, ...m }, 'made'));
export async function loadMade(key) { const d = await run('readonly', (s) => s.get('made')); return d?.key === key ? d : null; }
export async function loadIsland(N) { const d = await run('readonly', (s) => s.get('island2')); return d && resample(d, N); }

// Если сменили точность, переносим рельеф и воду на другую сетку
export function resample(d, N) {
  const M = d.N, f = (src, C) => { const o = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = Math.min(M - 1.001, Math.max(0, (i + 0.5) * M / N - 0.5)), y = Math.min(M - 1.001, Math.max(0, (j + 0.5) * M / N - 0.5)), a = x | 0, b = y | 0, u = x - a, v = y - b, k = (b * M + a) * C, t = (j * N + i) * 4;
      for (let c = 0; c < C; c++) o[t + c] = (src[k + c] * (1 - u) + src[k + C + c] * u) * (1 - v) + (src[k + M * C + c] * (1 - u) + src[k + M * C + C + c] * u) * v; } return o; };
  const c = f(d.cover || d.veg, d.cover ? 2 : 1), veg = new Float32Array(N * N * 4); for (let i = 0; i < veg.length; i += 4) { veg[i] = c[i] / 255; veg[i + 2] = c[i + 1] / 255; } // cover: трава и поваленные деревья
  return { ...d, N, moved: d.N !== N, data: d.N === N ? d.data : f(d.data, 4), veg };
}
