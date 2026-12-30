import assert from 'node:assert/strict';
import { Life, feels, berryBush, lived, DAY, REGROW, FUEL } from '../js/life.js';
import { Speed } from '../js/speed.js';
import { plan, partBox, partCost, partBack, wear, hanging } from '../js/build.js';
const summer = { winter: false, hour: 14, y: 5, wind: 0.8, depth: 0 }, winter = { ...summer, winter: true }, run = (l, env, min) => { for (let i = 0; i < min * 60 && !l.dead; i++) l.update(1, env); return l; };
// Мороз опаснее голода, костёр спасает, вода зимой убивает быстро
assert(run(new Life(), summer, 15).hp > 95); let l = run(new Life(), winter, 6); assert(l.warm < 60 && !l.dead); l = run(l, { ...winter, fire: 1.5 }, 3); assert(l.warm > 90);
assert(run(new Life(), winter, 60).dead === 'cold'); assert(run(new Life(), { ...winter, depth: 1.5 }, 3).warm < 20); assert(feels({ ...summer, hour: 2, roof: true }) > feels({ ...summer, hour: 2 }));
l = run(new Life(), summer, 60); assert(['thirst', 'hunger'].includes(l.dead)); const t = l.time; l.update(5, summer); assert.equal(l.time, t); l.revive(); assert.equal(l.dead, ''); assert.equal(l.time, 0); assert(l.clock > 0);
// Ягоды не съесть дважды, через сутки отрастают; запись переживает перезапуск
l = new Life({ food: 20 }); assert(l.eat('a')); assert(!l.eat('a')); assert.equal(l.food, 38); l = new Life(JSON.parse(JSON.stringify(l.save()))); assert(!l.ripe('a')); l.clock += REGROW + 1; assert(l.ripe('a'));
l = new Life(); l.land(7.5); assert.equal(l.hp, 100); l.land(14); assert(l.hp < 70 && !l.dead); l.land(25); assert.equal(l.dead, 'fall'); l = run(new Life(), { ...summer, depth: 2, flow: 12 }, 1); assert.equal(l.dead, 'flow');
let n = 0; for (let i = 0; i < 2000; i++) n += berryBush(i * 7.31, i * 3.17); assert(n > 700 && n < 1100); assert.equal(lived(DAY * 2 + DAY / 24 * 3), '2 дня 3 часа');
// Костёр: только на землю, вода его гасит, сгоревшие доски не возвращаются
const o = { x: 0, y: 11.7, z: -2 }, d = { x: 0, y: -0.65, z: 0.76 }, q = plan('fire', { x: 0, y: 10, z: 0 }, [], o, d, { x: 0, y: 10, z: -2 }); assert.equal(q.why, ''); assert.equal(q.part.kind, 'fire'); assert.equal(partCost(q.part), 3); const p = { ...q.part, fuel: 3 * FUEL };
assert.equal(partBack(p), 3); assert.equal(partBack({ ...p, fuel: 50 }), 0); assert(!wear(p, { g: 10, d: 0.05, vx: 0, vz: 0 }, 1)); assert(wear(p, { g: 10, d: 0.5, vx: 0, vz: 0 }, 1)); assert.equal(hanging([p]).length, 0); assert(partBox(p).hi.y > 10.5);
assert(plan('fire', { x: 0.2, y: 10, z: 0 }, [p], o, d, null).why); assert(plan('fire', null, [], o, d, null).why);
// Грязь ранит медленнее потока воды, но и на небольшой скорости; стоячая не трогает
l = new Life(); for (let i = 0; i < 60; i++) l.update(1, { ...summer, depth: 1, flow: 3, mire: 1 }); assert.equal(l.dead, 'mud'); l = new Life(); for (let i = 0; i < 60; i++) l.update(1, { ...summer, depth: 1, flow: 1, mire: 1 }); assert(l.hp > 95);
// Замер скорости: первые секунды не в счёт, запись переживает перезапуск, мусор отбрасывается
let q_ = new Speed(); for (let i = 0; i < 20; i++) q_.add('wave', i < 5 ? 5 : 40, 30); assert.equal(q_.lines.length, 1); assert(q_.lines[0].startsWith('Цунами: в среднем 40, худшая секунда 40')); q_ = new Speed(JSON.parse(JSON.stringify(q_.save()))); assert.equal(q_.d.wave.n, 15); assert.equal(new Speed({ wave: { n: 'x' } }).lines.length, 0); q_.rest(); q_.add('wave', 1, 900); assert.equal(q_.d.wave.low, 40);
console.log('OK: тепло, голод, жажда, падение, поток, ягоды, костёр.');
