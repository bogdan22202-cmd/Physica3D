// Посёлок: node tools/village-unit.mjs
import assert from 'node:assert/strict';
import { Village, NEED, places } from '../js/village.js';
const mk = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const W = { y: (x) => 3 + Math.max(0, x) * 0.12, wet: (x) => x < -70, steep: () => 0.1 }, AIR = { winter: -7, thaw: 8, summer: 18, autumn: 8 }, S = ['summer', 'autumn', 'winter', 'thaw'];
const home = (x, z, area = 9) => ({ x, z, y: 3, area, cap: places(area), wet: 0, hearth: false, fuel: 0, door: { x, z: z + 1.5, nx: 0, nz: 1 } });
function year(seed, { homes = [home(0, 0), home(14, 3)], gift = 0, days = 5, wave = false, from = 0 } = {}) {
  const v = new Village(null, mk(seed)), log = []; let low = 1e9; for (let t = 0; t < days * 1800; t += 0.25) { const season = S[(Math.floor(t / 1800) + from) % 4], hour = (9 + t / 75) % 24, d = wave && t > 2500 && t < 2700 ? { high: true, now: t > 2600 } : null; for (const h of homes) if (h.hearth && (h.fuel -= 0.25) <= 0) h.hearth = false, h.asked = false; if (gift && t % 300 < 0.25 && v.folk.length) v.food += gift;
    for (const e of v.step(0.25, W, { homes, season, cold: season === 'winter', air: AIR[season], hour, danger: d, list: [], harm: wave && t > 2620 && t < 2690 ? (p) => W.y(p.x) < 9 ? { why: 'wave', n: 5 } : null : null })) { log.push({ t, ...e }); if (process.env.D && e.k === 'died') console.log(t, e.why, e.p.state, e.p.x.toFixed(1), e.p.z.toFixed(1), JSON.stringify(e.p.path), e.p.inside, e.p.v.toFixed(1), e.p.wait); if (e.k === 'fuel') e.h.fuel += 0; if (e.k === 'hearth') { e.h.hearth = true; e.h.fuel = 360; } }
    for (const p of v.folk) assert(Number.isFinite(p.x + p.z + p.yaw + p.hp)); if (t > 1800) low = Math.min(low, v.folk.length); }
  return { v, log, low };
}
{ const { v, log } = year(3); const c = log.filter((e) => e.k === 'come').length; assert(c >= 3, 'люди приходят в дома'); assert(v.folk.length <= 4 + 0, 'не больше мест'); }
let ok = 0, dead = 0, runs = 12; for (let i = 0; i < runs; i++) { const { v, log } = year(11 + i * 7); dead += log.filter((e) => e.k === 'died').length; if (v.folk.length >= 3) ok++; if (i < 2) console.log('без помощи:', v.folk.length, 'еда', v.food.toFixed(1), 'дрова', v.wood.toFixed(1), log.filter((e) => e.k !== 'fuel').map((e) => e.k + Math.round(e.t / 180) / 10).join(' ')); } console.log(`без помощи уцелели ${ok} из ${runs}, погибло ${dead}`);
let help = 0; for (let i = 0; i < runs; i++) if (year(11 + i * 7, { gift: 2 }).v.folk.length >= 3) help++; assert(help >= runs - 1, 'с помощью игрока посёлок живёт: ' + help);
{ const { log } = year(5, { wave: true, days: 2 }); const d = log.filter((e) => e.why === 'wave').length; assert(d <= 1, 'от волны убегают наверх: погибло ' + d); }
{ const v = new Village(null, mk(1)); v.folk = [1, 2, 3].map((id) => v.make({ id, name: 'a', x: 0, z: 0 })); v.season = 'summer'; const E = []; v.survive('flood'); v.survive('mud'); v.survive('wave'); for (const s of ['autumn', 'winter', 'thaw']) v.turnSeason(s, E); assert.equal(v.passed, 3); assert(v.marks.winter); assert(!E.some((e) => e.k === 'won')); v.turnSeason('summer', E); E.push(...v.step(0.1, W, { homes: [], season: 'summer', air: 18, hour: 12, list: [] })); assert(E.some((e) => e.k === 'won') && v.won === 1 && !v.passed, 'год пережит');
  const u = new Village(JSON.parse(JSON.stringify(v.save()))); assert.equal(u.folk.length, 3); assert.equal(u.won, 1); new Village({ folk: [null, {}, 5], food: 'x' }); }
{ const v = year(9, { days: 1 }).v; const n = v.folk.length; let gone = 0; for (let t = 0; t < 1400; t += 0.25) gone += v.step(0.25, W, { homes: [], season: 'summer', air: 18, hour: 12, list: [] }).filter((e) => e.k === 'gone').length; assert.equal(gone, n, 'без дома уходят'); }
console.log('OK: посёлок');
