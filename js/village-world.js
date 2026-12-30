// Посёлок на острове: дома, очаги, беды года, разговоры. Правила жизни в js/village.js, фигуры рисует js/herd-view.js
import { Village, NEED, MARK, TOWN } from './village.js';
import { places } from './village.js';
import { shelter, bottom } from './house.js';
import { FUEL, FUEL_MAX } from './life.js';
const key = (x, z) => x + ',' + z, near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const WHY = { hunger: 'от голода', cold: 'от холода', wave: 'в потоке', fire: 'в огне' };
export function villageWorld(C) {
  let sim = null, life = null, V = null, homes = [], homeT = 0, asked = new Map(), askT = 0.3, storm = null, mudOn = false, waveOn = false, tries = 0, quiet = 0; const { S, me, tip, sound } = C, W = C.world;
  const at = (h) => Math.round(h.x) + ',' + Math.round(h.z) + ',' + Math.round(h.y);
  function survey() { // какие комнаты годятся для жизни: стены замкнуты, есть дверь и крыша
    homes = []; for (const r of sim.rooms || []) { if (r.breach || !r.doors.length || r.area < 4 || !(shelter(r) > 0)) continue; const low = bottom(r), h = { x: r.x, z: r.z, y: r.y, area: r.area, cap: places(r.area), floor: r.floor ?? null, wet: r.level === null ? 0 : Math.max(0, r.level - low), room: r }; const d = r.doors[0]; h.door = d.ax === 'x' ? { x: d.x, z: d.z, nx: 0, nz: r.cells.has(key(Math.floor(d.x), d.z)) || r.cells.has(key(Math.floor(d.x) - 1, d.z)) ? -1 : 1, p: d } : { x: d.x, z: d.z, nz: 0, nx: r.cells.has(key(d.x, Math.floor(d.z))) || r.cells.has(key(d.x, Math.floor(d.z) - 1)) ? -1 : 1, p: d };
      const f = C.fires().find((p) => p.fuel > 0 && sim.room(p.x, p.z, p.y) === r); h.fire = f; h.hearth = !!f; h.fuel = f?.fuel || 0; const k = at(h); if (f) asked.delete(k); h.asked = asked.has(k) && life.clock - asked.get(k) < 90; homes.push(h); }
  }
  function build(h) { // жители складывают очаг посреди комнаты
    asked.set(at(h), life.clock); const p = { kind: 'fire', x: Math.round(h.x * 4) / 4, z: Math.round(h.z * 4) / 4, y: Math.round((h.floor ?? C.ground(h.x, h.z)) * 20) / 20, base: true, fuel: 3 * FUEL }; sim.parts.push(p); sim.partsVersion++; sim.markManual(); homeT = 0;
  }
  // Чего бояться прямо сейчас
  function danger(c) {
    const o = C.omen(), E = C.volcano.now, m = C.mud(), L = []; if (sim.tsu || sim.flood > 0) return { high: true, now: !!sim.tsu, list: L }; if (o) return { high: true, now: false, list: L };
    if (m && near(m, c) < 420) { const P = m.way.path; let b = m, d = 1e9; for (const q of P) { const k = near(q, c); if (k < d) { d = k; b = q; } } if (d < 90) L.push({ id: 'mud', x: b.x, z: b.z }); }
    if (E && near(E, c) < 380) L.push({ id: 'vol', hot: true, x: E.x, z: E.z }); const B = C.wild.blaze; if (B?.cells.size) { let b = null, d = 28; for (const q of B.cells.values()) if (q.power > 0.2 && near(q, c) < d) { d = near(q, c); b = q; } if (b) L.push({ id: 'fire', hot: true, x: b.x, z: b.z }); }
    return L.length ? { hot: true, now: true, list: L } : null;
  }
  function harm(p) {
    if (p.inside) { const h = V.homeOf(p, homes); return h?.wet > 1.3 ? { n: 5, why: 'wave' } : null; } if (C.volcano.dist(p.x, p.z) < 2) return { n: 40, why: 'fire' }; if (C.wild.dist(p.x, p.z) < 1.2) return { n: 9, why: 'fire' };
    return p.deep > 1 && p.flow > 1.2 ? { n: 16, why: 'wave' } : p.deep > 1.7 ? { n: 4, why: 'wave' } : null;
  }
  const passed = (k, how, t) => { if (V.survive(k, how)) { tip(`${t} Осталось: ${V.left.map((q) => MARK[q].toLowerCase()).join(', ') || 'дождаться конца года'}`, 7000); C.save(); } };
  // Беды года приходят сами, но если посёлку не выпало какой-то, она всё равно случится в свой сезон
  function fate(dt, c) {
    const y = C.year(), w = C.view().weather, busy = C.omen() || sim.tsu || sim.flood > 0;
    if (C.mud() && !C.mud().rockfall && !mudOn && near(C.mud(), c) < 450) mudOn = true; else if (mudOn && !C.mud()) { mudOn = false; passed('mud', 1, 'Сель сошёл, посёлок стоит.'); }
    if (sim.tsu && !waveOn) waveOn = true; else if (waveOn && !sim.tsu && !(sim.flood > 0)) { waveOn = false; passed('wave', 1, 'Посёлок пережил цунами!'); }
    if (storm) { storm.t += dt; if (w.kind !== 'storm' && w.kind !== 'rain') { w.kind = 'storm'; w.left = 60; } if (storm.t > 330) { storm = null; w.kind = 'windy'; w.left = 60; passed('flood', 1, 'Паводок спадает, посёлок выстоял.'); } return; }
    if (busy || !V.town) return;
    if (y.name === 'thaw' && !V.marks.flood && y.t > 420) { storm = { t: 0 }; w.kind = 'storm'; w.left = 300; tip('Снег сошёл, и начались ливни. Реки поднимаются: идёт паводок!', 7000); }
    if (y.name === 'summer' && !V.marks.mud && !mudOn && y.t > 500 && (tries -= dt) < 0) { tries = 40; if (C.slide(c)) tip('Склон над посёлком размок и трещит. Сейчас сойдёт сель!', 7000); else if (y.t > 1200) passed('mud', 2, 'Рядом нет крутых склонов, сель обошёл посёлок.'); }
    if (y.name === 'autumn' && !V.marks.wave && y.t > 500 && life.wave > life.clock + 60) life.wave = life.clock + 60 * Math.random();
  }
  function doors() { for (const h of homes) { const d = h.door.p, by = V.folk.some((p) => p.path.length && near(p, d) < 1.4); if (by && !d.open) { d.open = d.folk = true; sim.partsVersion++; } else if (!by && d.open && d.folk && Math.hypot(me.x - d.x, me.z - d.z) > 1.5) { d.open = false; delete d.folk; sim.partsVersion++; } } }
  function tell(e) {
    const n = e.p?.name; if (e.k === 'come') { tip(e.town ? `${n} приходит жить в дом. Теперь вас ${V.folk.length}: это посёлок. Проведи его через целый год` : `${n} приходит жить в твой дом`, 7000); sound.hit('push', 0.5); }
    else if (e.k === 'gone') tip(`${n} уходит: нет дома, где жить`, 6000); else if (e.k === 'died') { tip(`${n} погибает ${WHY[e.why] || ''}`, 7000); sound.hit('thud', 0.6); } else if (e.k === 'fell') tip(`Жителей меньше ${TOWN}. Год посёлка придётся начать заново`, 8000);
    else if (e.k === 'fuel') { if (e.h.fire) e.h.fire.fuel = Math.min(FUEL_MAX, e.h.fire.fuel + e.sec); } else if (e.k === 'hearth') build(e.h); else if (e.k === 'mark') tip('Зима позади: посёлок её пережил', 7000);
    else if (e.k === 'won') { tip('Год прожит! Посёлок пережил зиму, паводок, сель и цунами. Ты сделал это', 14000); for (const i of [0, 0.35, 0.7]) sound.hit('build', 1, i); C.save(); }
  }
  function step(dt) {
    if (!sim || !S.ready) return; const L = C.life(); if (!L) { life = V = null; homes = []; return; } if (L !== life) { life = L; V = new Village(L.village); homes = []; homeT = 0; asked.clear(); storm = null; mudOn = waveOn = false; } if (!(dt > 0) || L.dead) return;
    dt = Math.min(dt, 0.5); if ((homeT -= dt) < 0) { homeT = 1; survey(); } if (!homes.length && !V.folk.length) return;
    const c = V.center || homes[0], y = C.year(), d = V.folk.length ? danger(c) : null, w = C.view().weather;
    if (d) quiet = 6; else quiet -= dt; const env = { homes, season: y.name, cold: sim.winter.active, air: C.air(), hour: C.hour(), danger: d || (quiet > 0 ? { high: true } : null), list: d?.list || [], bad: w.at(c.x, c.z) > 0.75 && sim.winter.active, harm };
    for (const e of V.step(dt, W, env)) tell(e); if (V.folk.length) { fate(dt, c); doors(); }
    if ((askT -= dt) < 0 && V.folk.length) { askT = 0.45; const A = V.folk.slice(), q = sim.ask(A), s = sim; if (q) q.then((b) => { if (b && s === sim) A.forEach((p, i) => { p.gy = b[i * 4]; p.deep = b[i * 4 + 1]; p.flow = Math.hypot(b[i * 4 + 2], b[i * 4 + 3]); }); }); else askT = 0.05; }
  }
  const draw = (put, real) => { if (!V) return; for (const p of V.folk) { const h = p.inside && V.homeOf(p, homes); let y = h ? h.floor ?? C.ground(p.x, p.z) : C.ground(p.x, p.z); if (!h && p.gy !== undefined && Math.abs(p.gy - y) < 1.2) y = p.gy; if (!h && p.deep > 1.1) y += p.deep - 1.1; p.y = p.y === undefined || Math.abs(y - p.y) > 4 ? y : p.y + (y - p.y) * Math.min(1, real * 10); put('man', p.x, p.y, p.z, p.yaw, 0.94 + (p.id % 4) * 0.025, p.phase, p.v > 2.4 ? 0.85 : Math.min(0.5, p.v * 0.36), -1 - p.look); } };
  function say(p) {
    const h = V.homeOf(p, homes); if (C.omen() || sim.tsu) return 'Море уходит, все наверх!'; if (!h) return 'Мне негде жить. Построй дом с дверью и крышей'; if (p.hp < 45) return p.meal <= 0 ? 'Я давно не ел. Поделись рыбой' : 'Я замерзаю, нужны дрова';
    if (p.meal <= 0 || V.food < V.folk.length) return 'Запасы на исходе. Рыба бы нас выручила'; if (V.wood < V.folk.length * 2 && (C.year().name === 'autumn' || sim.winter.active)) return 'Зимой понадобится много дров. Принеси досок'; if (!V.town) return `Нас пока ${V.folk.length}. Построй ещё места, и придут другие`; return ['Хорошо у нас тут', 'Если птицы вдруг улетят, беги наверх', 'Дом лучше ставить повыше: река весной разольётся', 'Стена из камня удержит и воду, и грязь'][(p.id + Math.floor(life.clock / 60)) % 4];
  }
  function deed() { if (!V?.folk.length) return null; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw); let b = null, m = 3; for (const p of V.folk) { const x = p.x - me.x, z = p.z - me.z, d = Math.hypot(x, z); if (d < m && x * fx + z * fz > d * 0.85 && Math.abs((p.y ?? me.y) - me.y) < 2) { m = d; b = p; } } return b && { label: 'Говорить', say: `${b.name}: поговорить`, act: () => { b.t = Math.max(b.t, 3); tip(`${b.name}: «${say(b)}»`, 5000); sound.hit('push', 0.25); } }; }
  const by = () => !!V?.folk.length && near(me, V.center) < 70;
  return { begin(s) { sim = s; life = V = null; homes = []; }, step, draw, deed, save: () => V?.save() || null, text: () => V ? V.text(homes) : '', by, get V() { return V; }, get homes() { return homes; }, get storm() { return storm; }, need: NEED,
    give(kind) { if (!by()) return false; const s = sim.stock; if (kind === 'food') { if (s.cooked > 0) { s.cooked--; V.food += 2.5; } else if (s.fish > 0) { s.fish--; V.food += 2; } else return false; } else { const n = Math.min(10, sim.wood); if (n < 2) return false; sim.wood -= n; V.wood += n / 2; } sim.markManual(); C.save(); return true; } };
}
