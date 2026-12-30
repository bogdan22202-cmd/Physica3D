// Животные: node tools/herd-unit.mjs
import assert from 'node:assert/strict';
import { Herd, Flock, Shoal, SENSE } from '../js/herd.js';
let s = 7; const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
// остров: берег при x=0, склон поднимается к востоку, река вдоль z=80
const W = { y: (x) => x * 0.15 + 2, wet: (x, z) => x < -8 || Math.abs(z - 80) < 6, fresh: (x) => x > 0, cover: (x, z) => Math.hypot(x - 90, z + 60) < 30 ? 8 : 0, steep: () => 0.15 }, calm = { list: [], man: null, cold: false, bad: false, night: false };
const run = (h, T, env, seen = new Set()) => { for (let t = 0; t < T; t += 0.1) { const e = h.step(0.1, W, env); if (e) seen.add(e); for (const a of h.all) assert(Number.isFinite(a.x + a.z + a.yaw)); } return seen; };
{ const h = new Herd('deer', 60, 20, rand); h.thirst = 0.95; const e = run(h, 260, calm); assert(e.has('drink'), 'олени ходят на водопой'); assert(h.all.every((a) => !W.wet(a.x, a.z)), 'и не заходят в воду'); }
{ const h = new Herd('deer', 60, 10, rand); h.id = 1; const e = run(h, 200, { ...calm, cold: true }); assert(e.has('hide') && W.cover(h.x, h.z) > 0 && h.all[0].lie > 0.5, 'зимой прячутся под деревьями'); }
// волну чуют заранее и уходят наверх, но не все
let up = 0, stay = 0; for (let i = 0; i < 120; i++) { const h = new Herd('deer', 40, 0, rand), wave = { id: 'w' + i, x: -400, z: 0, r: 2000, high: true, soon: 90 }; run(h, 45, { ...calm, list: [wave] }); h.x > 110 ? up++ : stay++; } assert(Math.abs(up / 120 - SENSE) < 0.13 && stay > 10, `ушли ${up}, остались ${stay}`);
{ const h = new Herd('hare', 40, 0, rand); h.senses = () => false; const fire = { id: 'f', x: 30, z: 0, r: 200, now: true, hot: true, see: 60 }, e = run(h, 20, { ...calm, list: [fire] }); assert(e.has('flee') && Math.hypot(h.x - 30, h.z) > 60, 'от близкого огня бегут все'); }
{ const h = new Herd('deer', 60, 0, rand); run(h, 6, { ...calm, man: { x: 55, z: 0, run: true } }); assert(Math.hypot(h.x - 55, h.z) > 30, 'пугаются человека'); }
{ const f = new Flock(0, 30, 0, rand); f.senses; let e = ''; for (let i = 0; i < 40 && !e; i++) e = f.step(0.1, [{ id: 'v' + i, x: -100, z: 0, r: 900 }]); for (let t = 0; t < 20; t += 0.1) f.step(0.1, []); assert(e === 'sense' && f.x > 200, 'птицы улетают'); }
{ const q = new Shoal(0, 0, rand); let j = 0; for (let t = 0; t < 60; t += 0.1) if (q.step(0.1, null, (x, z) => Math.hypot(x, z) < 20) === 'jump') j++; assert(j > 0 && Math.hypot(q.x, q.z) < 20); const x = q.x, z = q.z; for (let t = 0; t < 2; t += 0.1) q.step(0.1, { x: x + 1, z }, () => true); assert(Math.hypot(q.x - x, q.z - z) > 3, 'рыбы разбегаются'); }
console.log(`OK: животные. Волну почуяли и ушли ${up} стад из 120`);
