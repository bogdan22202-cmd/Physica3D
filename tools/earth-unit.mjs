// Сель, дамбы и предупреждение о цунами: числа без картинки. Запуск: node tools/earth-unit.mjs
import assert from 'node:assert/strict';
import { Soak, pickMud, source, pour, POUR, RIPE, SOAK } from '../js/mudflow.js';
import { pieces, pieceAt, middle, strainPiece, load, repair, worn, strong } from '../js/dike.js';
import { Omen, wave, next, QUAKE, EBB } from '../js/omen.js';
import { DAY, Life } from '../js/life.js';
import { liveEdges, wallEdges, makeHydroMaps, copyHydro } from '../js/hydro.js';
import { wear, hanging, partCost, stoneCost } from '../js/build.js';
let sd = 7; const rand = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
// Склон намокает от ливня, сохнет после него
const s = new Soak(); for (let t = 0; t < SOAK * 0.5; t += 0.5) s.update(0.5, (x) => x > 0 ? 1 : 0); assert(s.at(500, 0) > 0.4 && s.at(500, 0) < RIPE && s.at(-500, 0) === 0);
for (let t = 0; t < SOAK; t += 0.5) s.update(0.5, (x) => x > 0 ? 1 : 0); assert(s.at(500, 0) >= RIPE); const back = new Soak(s.save()); assert(Math.abs(back.at(500, 0) - s.at(500, 0)) < 0.01);
// Гора с ложбиной: сель выбирает мокрый склон и ложбину
const hill = (x, z) => Math.max(0, 90 - Math.hypot(x, z) * 0.45 - 7 * Math.exp(-((z / 25) ** 2)) * (x > 0 ? 1 : 0)), me = { x: 150, z: 0 };
const way = pickMud(hill, () => 3, me, { wet: (x, z) => s.at(x, z), rand }); assert(way && way.x > 0 && way.path.length > 12 && way.path.at(-1).y < way.y - 16);
assert.equal(pickMud(hill, () => 0, me, { rand: () => .25 }), null); // на голой скале нечему сползать
assert.equal(pickMud(hill, () => 3, me, { wet: () => 0, rand }), null); assert.equal(pickMud(() => 20, () => 3, me, { rand }), null); s.spend(way.x, way.z); assert(s.at(way.x, way.z) < RIPE);
const S = source(way); assert(S.a > S.b && Math.abs(Math.hypot(S.dx, S.dz) - 1) < 1e-6 && pour(-1) === 0 && pour(POUR + 1) === 0 && pour(5) === 1);
// Дамба: стоит под рекой, рушится по участкам, чинится
const dam = (mat) => ({ kind: 'dam', mat, a: { x: 0, y: 0, z: 0 }, b: { x: 90, y: 0, z: 0 }, crest: 8 }), wet = (d, v = 0) => ({ g: 0, d, vx: 0, vz: v }), run = (w, a, b, t) => { let n = 0; for (let k = 0; k < t; k += 0.2) if (strainPiece(w, 4, a, b, 0.2)) n++; return n; };
const L = dam('log'), R = dam('stone'); assert(strong(L) && !strong(dam()) && pieces(L) === 10); assert.equal(run(L, wet(3, 1.5), wet(0), 600), 0); assert.equal(run(R, wet(8, 3), wet(0), 600), 0);
assert.equal(run(L, wet(8, 3), wet(0), 60), 1); assert.equal(run(R, wet(12, 12), wet(0), 60), 1); assert(L.gone[0] === 4 && L.hurt[3] > 0.2 && L.hurt[5] > 0.2 && worn(L) > 0.1); assert(load(R, wet(0), wet(0)) === 0);
assert.equal(pieceAt(L, middle(L, 4).x, middle(L, 4).z), 4); const N = 1024, all = wallEdges(L, N).length, live = liveEdges(L, N).length; assert(live < all && live > all * 0.8); assert.equal(makeHydroMaps([L], N).walls.size, live);
const c = copyHydro([L]); repair(L); assert(c[0].gone.length === 1 && c[0].hurt[3] && worn(L) === 0 && liveEdges(L, N).length === all);
// Стены пешком: доски ломает поток, который частокол держит, а камень держит и сель
const wall = (mat) => ({ kind: 'panel', mat, x: 3, z: 4, y: 0, ax: 'x', base: true }), breaks = (mat, v) => { const p = wall(mat); for (let t = 0; t < 40; t += 0.1) if (wear(p, { g: 0, d: 2.2, vx: 0, vz: v }, 0.1)) return true; return false; };
assert(breaks(undefined, 4) && !breaks('log', 4) && breaks('log', 7) && !breaks('rock', 7) && breaks('rock', 12)); assert(partCost(wall('rock')) === 0 && stoneCost(wall('rock')) === 4 && hanging([wall('log')]).length === 0);
// Цунами в «Выживании»: не раньше второго дня, с толчком и отливом, запас времени больше минуты
for (let i = 0; i < 200; i++) { const w = wave(rand); assert(w.height >= 10 && w.height <= 26 && w.safe > w.height && w.waves < 3); assert(next(0, true, rand) > DAY && next(0, false, rand) > 2 * DAY); }
const o = new Omen(wave(rand)), log = []; for (let t = 0; t < 80; t += 0.05) { const e = o.step(0.05); if (e) log.push([e, t]); } assert.deepEqual(log.map((x) => x[0]), ['ebb', 'wave']); assert(Math.abs(log[1][1] - QUAKE - EBB) < 0.2 && log[1][1] > 55);
const l = new Life(); l.wave = 77; assert.equal(new Life(l.save()).wave, 77); l.update(1, { depth: 2, flow: 60, flood: true, hour: 12 }); for (let i = 0; i < 5; i++) l.update(1, { depth: 2, flow: 60, flood: true, hour: 12 }); assert.equal(l.dead, 'wave');
console.log('OK: сель, дамбы, стены, предупреждение о цунами');
