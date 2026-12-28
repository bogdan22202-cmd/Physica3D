import assert from 'node:assert/strict';
import { fromRock, stepStone, place, support, radius, half, rayStones, throwSpeed, stoneFloor, blockStones, weight } from '../js/stones.js';
import { Winter, ice } from '../js/winter.js';
import { Angler, BITE } from '../js/fish.js';
import { craft, wearTool, CRAFT, feels, Life } from '../js/life.js';
const rock = (o = {}) => ({ ...fromRock({ x: 0, z: 0, s: 0.45, sx: 1, sy: 0.8, sz: 1, r: 0 }, 'a' + Math.random(), 0), ...o }), flat = { g: 0, d: 0, vx: 0, vz: 0, gx: 0, gz: 0, x: 0, z: 0 };
const run = (b, s, t, E = {}) => { for (let i = 0; i < t * 50; i++) stepStone(b, 0.02, s, E); return b; };
// Бросок: летит вперёд, ударяется, останавливается и лежит на земле
const v = throwSpeed(rock()), ev = []; let b = run(rock({ y: 1.6, vx: v, vy: 1.7, state: 'move' }), flat, 6, { on: (e, k) => ev.push([e, k]) });
assert(b.x > 3.5 && b.x < 14, 'дальность ' + b.x); assert.equal(b.state, 'rest'); assert(Math.abs(b.y - half(b) * 0.82) < 0.02); assert(ev.some((e) => e[0] === 'land' && e[1] > 3));
// Кладка: камень на камне лежит, с самого края скатывается
const A = rock({ y: half(rock()) * 0.82 }), up = place(rock(), { x: 0, y: 0, z: 2 }, [A], { x: 0, y: 1.6, z: -2 }, (() => { const d = [0, A.y + half(A) * 0.9 - 1.6, 2], l = Math.hypot(...d); return { x: 0, y: d[1] / l, z: d[2] / l }; })(), 3.6);
assert.equal(up.why, ''); assert(up.y > A.y + half(A) * 1.5); const B = rock({ x: up.x, z: up.z, y: up.y }); run(B, flat, 5, { stones: [A, B] }); assert.equal(B.state, 'rest'); assert(Math.abs(B.y - up.y) < 0.03);
const C = rock({ x: radius(A) * 1.7, y: 1.4, state: 'move' }); run(C, flat, 6, { stones: [A, C] }); assert.equal(C.state, 'rest'); assert(C.y < A.y + 0.1, 'должен скатиться ' + C.y);
A.state = 'carried'; run(B, flat, 4, { stones: [A, B] }); assert(B.y < 0.5, 'без опоры падает'); assert.equal(B.state, 'rest');
// Течение: спокойная река не двигает, бурная уносит
assert.equal(run(rock({ y: 0.3 }), { ...flat, d: 1.5, vx: 2 }, 5).x, 0); assert(run(rock({ y: 0.3 }), { ...flat, d: 1.5, vx: 9 }, 5).x > 2);
// Лёд: целый держит, бросок ломает
{ const w = new Winter(undefined, 7), at = { x: 5, z: 5 }, H = ice(5, 5, 3, 2, 0); assert(H > 0.05); const s = { ...flat, g: 1, d: 2, x: 5, z: 5 }; const q = run(rock({ ...at, y: 3.6, state: 'move' }), s, 3, { winter: w }); assert(q.y > 3, 'лежит на льду ' + q.y);
  w.active = true; const f = rock({ ...at, y: 5, vy: -7, state: 'move' }); let hit = 0; const E = { winter: w, on: (e, k, o) => { if (e === 'land' && o.h) { return hit = Math.max(hit, w.drop({ ax: 5 - 0.2, az: 5, bx: 5.2, bz: 5, mass: weight(f) * 1.6, v: k, r: f.s }, 3, o.h)); } } }; const samples = Array.from({ length: 40 }, () => [1, 2, 0, 0]).flat();
  for (let i = 0; i < 400; i++) { for (const p of w.queue) if (!p.samples) p.samples = samples; w.stress(0.02, () => {}); w.update(0.02); stepStone(f, 0.02, s, E); } assert(hit > 1, 'удар ' + hit); assert(w.holes.length && w.pieces.length, 'полынья'); assert(f.y < 2, 'утонул ' + f.y); }
{ const me = { x: 0.3, z: 0, y: 0 }, L = [rock({ y: 0.25 })]; assert(stoneFloor(L, me, 0) > 0.3); const big = [rock({ s: 0.62, sy: 1.1, y: 0.8 })]; blockStones(big, me); assert(me.x > 0.5); }
assert(rayStones([rock({ y: 0.3 })], { x: 0, y: 0.3, z: -3 }, { x: 0, y: 0, z: 1 }, 5));
// Рыбалка: клюёт сама, подсечка вовремя даёт рыбу, раньше и позже нет
{ const a = new Angler(() => 0.5); a.cast(0, 0, 0, { depth: 2 }); let e = '', t = 0; while (e !== 'bite') { e = a.update(0.1); t += 0.1; assert(t < 40); } assert(a.pull()); assert(!a.pull()); a.cast(0, 0, 0, { depth: 2 }); a.update(1); assert(!a.pull()); a.cast(0, 0, 0, { depth: 2 }); do e = a.update(0.1); while (e !== 'bite'); a.update(BITE + 0.1); assert(!a.pull()); }
{ const stock = { stick: 2, flint: 2 }, tools = {}; assert(craft('axe', stock, tools)); assert.deepEqual(stock, { stick: 0, flint: 0 }); assert(!craft('dig', stock, tools)); let n = 1; while (!wearTool('axe', tools)) n++; assert.equal(n, CRAFT.axe.uses); assert(!tools.axe); }
{ const cold = { winter: true, hour: 2, y: 5, wind: 1.5, rain: 1 }, out = feels(cold), home = feels({ ...cold, roof: true, shelter: 1 }), warm = feels({ ...cold, roof: true, shelter: 1, hearth: true, fire: 8 }); assert(home > out + 10); assert(warm > 20); const l = new Life({ food: 20 }); l.fish(true); assert.equal(l.food, 58); }
console.log('OK: бросок, кладка, течение, лёд под камнем, рыбалка, инструменты, тепло дома.');
