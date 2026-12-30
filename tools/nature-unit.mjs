// Сезоны, пожар и вулкан: числа без картинки. Запуск: node tools/nature-unit.mjs
import assert from 'node:assert/strict';
import { Year, SEASONS } from '../js/season.js';
import { Blaze, CELL, MAX_FIRES } from '../js/blaze.js';
import { site, Eruption, bomb, fly, WAKE, OPEN, FLOW, COOL, POWER } from '../js/volcano.js';
let sd = 11; const rand = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
// Год идёт по кругу; весна не кончается, пока лежит снег; закреплённый сезон стоит
const y = new Year(null, 'winter'), seen = []; let melt = 0; for (let t = 0; t < 2600; t++) { if (y.name === 'thaw') melt = Math.min(1, melt + 1 / 250); if (y.name === 'winter') melt = 0; const e = y.step(1, 600, false, melt); if (e) seen.push(e); }
assert.deepEqual(seen.slice(0, 5), ['thaw', 'green', 'summer', 'autumn', 'winter']); assert.equal(y.years, 1); assert(y.cold);
const s = new Year({ name: 'thaw', t: 0 }); for (let t = 0; t < 5000; t++) s.step(1, 600, false, 0.5); assert.equal(s.name, 'thaw'); assert(s.cold);
const h = new Year({ name: 'autumn' }); for (let t = 0; t < 5000; t++) h.step(1, 600, true); assert.equal(h.name, 'autumn'); assert.equal(h.autumn(600), 1); assert.deepEqual(new Year(JSON.parse(JSON.stringify(h.save()))).save(), h.save()); assert.equal(new Year({ name: 'x' }, 'summer').name, 'summer');
assert(new Year(null, 'winter').air(600) < 0 && new Year(null, 'summer').air(600) > 15); assert.equal(SEASONS.length, 4);
// Огонь идёт по ветру, вода и дождь его держат, сам когда-нибудь гаснет
const forest = (x) => ({ trees: Math.abs(x) < 900 ? 2 : 0, grass: 1 }), world = (o = {}) => ({ fuel: forest, wet: () => 0, y: () => 10, ...o });
const burn = (w, wind, T = 900) => { const b = new Blaze(rand); b.light(0, 0, w, true); let mx = 0, x = 0, n = 0, peak = 0; for (let t = 0; t < T; t += 0.25) { b.step(0.25, w, wind, (e, c) => { if (e === 'light') { x += c.x; n++; mx = Math.max(mx, c.x); } }); peak = Math.max(peak, b.cells.size); } return { n, x: x / (n || 1), mx, live: b.live, peak }; };
const runs = (w, wind) => Array.from({ length: 5 }, () => burn(w, wind)), mean = (L, k) => L.reduce((a, b) => a + b[k], 0) / L.length;
const windy = runs(world(), { x: 1, z: 0, v: 1.4 }), calm = runs(world(), { x: 1, z: 0, v: 0.2 }); console.log('клеток сгорело: ветер', windy.map((r) => r.n).join(' '), 'штиль', calm.map((r) => r.n).join(' '), 'горело сразу', windy.map((r) => r.peak).join(' '));
assert(mean(windy, 'x') > 60 && mean(windy, 'n') > mean(calm, 'n')); assert(windy.every((r) => !r.live && r.peak <= MAX_FIRES)); assert(mean(windy, "n") > 150 && mean(windy, "n") < 1900);
const river = runs(world({ wet: (x) => x > 60 && x < 95 ? 1 : 0 }), { x: 1, z: 0, v: 1.4 }); assert(river.every((r) => r.mx < 70)); // река останавливает огонь
const grass = runs(world({ fuel: () => ({ trees: 0, grass: 1 }) }), { x: 1, z: 0, v: 1 }); console.log('трава', grass.map((r) => r.n).join(' ')); assert(mean(grass, 'n') < mean(windy, 'n'));
{ const b = new Blaze(rand), w = world(); b.light(0, 0, w, true); for (let t = 0; t < 20; t += 0.25) b.step(0.25, w, { x: 1, z: 0, v: 1 }); const was = b.cells.size; w.wet = () => 0.9; for (let t = 0; t < 14; t += 0.25) b.step(0.25, w, { x: 1, z: 0, v: 1 }); assert(was > 0 && !b.live); assert.equal(new Blaze().light(0, 0, w), null); } // ливень тушит
{ const b = new Blaze(rand), w = world(); b.light(0, 0, w); b.douse(0, 0, 3); b.step(0.1, w, { x: 0, z: 0, v: 0 }); assert(!b.live); }
// Вулкан встаёт на высокой вершине недалеко от моря, лава начинается после толчков и кончается
const hill = (x, z) => Math.max(-20, 120 - Math.hypot(x - 300, z) * 0.25, 60 - Math.hypot(x + 900, z) * 0.3), v = site(hill, { x: 0, z: 0 }); assert(v && Math.hypot(v.x - 300, v.z) < 30 && v.sea < 600 && v.path.length > 20); assert.equal(site(() => 5, { x: 0, z: 0 }), null);
const E = new Eruption(v), ev = []; let vol = 0; for (let t = 0; t < WAKE + OPEN + FLOW + COOL + 5; t += 0.1) { const e = E.step(0.1); if (e) ev.push(e); vol += E.rate * 0.1; if (E.t < WAKE) assert.equal(E.rate, 0); } assert.deepEqual(ev, ['open', 'flow', 'cool', 'done']); assert(vol > POWER * FLOW * 0.5 && vol < POWER * FLOW); assert.equal(E.rate, 0);
const b = bomb(E, rand); let t = 0; while (!fly(b, 0.05, hill) && t < 60) t += 0.05; assert(t > 2 && t < 20 && Math.hypot(b.x - v.x, b.z - v.z) > 30);
console.log('OK: сезоны, пожар, вулкан');
