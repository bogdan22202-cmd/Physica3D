// Остров хранится в браузере на этом устройстве (IndexedDB)
const open = () => new Promise((ok, no) => { const r = indexedDB.open('physica3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('s', mode), q = f(t.objectStore('s')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
export const loadIsland = () => run('readonly', (s) => s.get('island'));
export const saveIsland = (d) => run('readwrite', (s) => s.put(d, 'island'));

// Если сменили качество, переносим рельеф и воду на другую сетку
export function resample(d, N) {
  if (d.N === N) return d;
  const M = d.N, f = (src) => { const o = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = Math.min(M - 1.001, Math.max(0, (i + 0.5) * M / N - 0.5)), y = Math.min(M - 1.001, Math.max(0, (j + 0.5) * M / N - 0.5)), a = x | 0, b = y | 0, u = x - a, v = y - b, k = (b * M + a) * 4, t = (j * N + i) * 4;
      for (let c = 0; c < 4; c++) o[t + c] = (src[k + c] * (1 - u) + src[k + 4 + c] * u) * (1 - v) + (src[k + M * 4 + c] * (1 - u) + src[k + M * 4 + 4 + c] * u) * v; } return o; };
  return { ...d, N, data: f(d.data), veg: f(d.veg) };
}
