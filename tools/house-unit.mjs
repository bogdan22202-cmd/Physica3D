import assert from 'node:assert/strict';
import { WORLD } from '../js/island.js';
import { bars, findRooms, updateRooms, flood, roomAt, outside, shelter } from '../js/house.js';
import { collideParts, wear, partBox } from '../js/build.js';
import { fromRock } from '../js/stones.js';
const wet = (d) => ({ g: 10, d, vx: 0, vz: 0 }), box = (n, d, door) => { const P = []; for (let i = 0; i < n; i++) { const u = i * 2 + 1; for (const at of [0, n * 2]) { P.push({ kind: 'panel', x: u, z: at, y: 10, ax: 'x' }, { kind: 'panel', x: at, z: u, y: 10, ax: 'z' }); } } if (door) P[0].kind = 'door'; for (const p of P) { p.g = 10; p.s = wet(d); } return P; };
const roof = (n) => { const R = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) R.push({ kind: 'deck', x: i * 2 + 1, z: j * 2 + 1, y: 12.3 }); return R; }, run = (R, t) => { for (let i = 0; i < t * 10; i++) R = flood(R, 0.1); return R; };
// Комната есть, только пока стены замкнуты
let P = [...box(2, 0, true), ...roof(2)], R = updateRooms([], P); assert.equal(R.length, 1); assert.equal(R[0].area, 16); assert(R[0].roof); assert.equal(shelter(R[0]), 1); assert.equal(findRooms(P.slice(1)).length, 0);
// Закрытый дом почти не пускает воду, открытая дверь затапливает его, а когда вода ушла, дом сохнет
R = run(R, 1); for (const p of P) if (p.s) p.s = wet(1); R = run(R, 20); assert(R[0].depth < 0.15, 'закрыт: ' + R[0].depth); assert(R[0].walls[0].press > 0.8);
P[0].open = true; assert.equal(shelter(R[0]), 0.55); R = run(R, 6); assert(R[0].depth > 0.6, 'открыт: ' + R[0].depth); R = run(R, 20); assert(Math.abs(R[0].depth - 1) < 0.02); for (const p of P) if (p.s) p.s = wet(0); R = run(R, 40); assert(R[0].depth < 0.1, 'высох: ' + R[0].depth);
// Пролом: вода врывается, потом комната исчезает
P[0].open = false; for (const p of P) if (p.s) p.s = wet(1.5); R = run(R, 1); const broke = P.filter((_, i) => i !== 1); R = updateRooms(R, broke); assert(R[0].breach); const d0 = R[0].level; R = run(R, 1); assert(R[0].level > d0 + 0.2); R = run(R, 30); assert.equal(R.length, 0);
// Перегородка делит дом, внутренняя дверь соединяет комнаты
P = [...box(2, 0, true), { kind: 'door', x: 1, z: 2, y: 10, ax: 'x', g: 10, s: wet(0), open: true }, { kind: 'panel', x: 3, z: 2, y: 10, ax: 'x', g: 10, s: wet(0) }]; R = updateRooms([], P); assert.equal(R.length, 2); R = run(R, 1); for (const p of P) p.s = wet(1); P[0].open = true; R = run(R, 120); assert(R.every((r) => r.depth > 0.9)); assert.equal(outside(R[0]), 11);
assert(roomAt(R, 1.5, 0.5, 10)); assert(!roomAt(R, 1.5, -0.5, 10)); assert(!roomAt(R, 1.5, 0.5, 15));
// Напор ломает стену, если снаружи воды намного больше, чем внутри
const life = (press) => { const p = { ...P[1], press, hurt: 0 }; let t = 0; while (t < 120 && !wear(p, wet(2), 0.1, partBox(p))) t += 0.1; return t; }; assert(life(1) >= 120); assert(life(3.2) < 60);
// Преграды: стена в 12 м закрывает грани целиком, маленький дом частично, дверь открыта: щель
const N = 1024, L = WORLD / N, line = Array.from({ length: 8 }, (_, i) => ({ kind: 'panel', x: i * 2 + 1, z: 0, y: 10, ax: 'x', g: 10 })), B = bars(line, [], N), full = [...B.values()].filter((v) => v[1] === 1); assert(full.length >= 2); assert(Math.abs(full[0][0] - 12.2) < 1e-6);
assert.equal(bars([{ ...line[0], y: 12 }], [], N).size, 0, 'стена на столбах воду не держит'); const two = bars([...line, ...line.map((p) => ({ ...p, y: 12.2 }))], [], N); assert(Math.abs(Math.max(...[...two.values()].map((v) => v[0])) - 14.4) < 1e-6);
const st = Array.from({ length: 16 }, (_, i) => ({ ...fromRock({ x: i * 0.8, z: 0, s: 0.5, sx: 1, sy: 1, sz: 1 }, 's' + i, 10.3), g: 10 })), SB = [...bars([], st, N)].filter(([k]) => k & 1).map(([, v]) => v[1]); assert(Math.max(...SB) > 0.9, 'ряд камней ' + SB);
// В открытую дверь можно войти, в закрытую нет
const door = { kind: 'door', x: 0, z: 0, y: 10, ax: 'x' }, go = (open) => { const p = { x: 0, z: 0.05, y: 10 }; collideParts([{ ...door, open }], { x: 0, z: -0.5 }, p); return p.z; }; assert.equal(go(true), 0.05); assert(go(false) < -0.2);
console.log('OK: комнаты, дверь, пролом, перегородка, напор, преграды для потока, кладка.');
