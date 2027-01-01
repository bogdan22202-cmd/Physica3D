// Извержение в игре: толчки, кратер, лава, дым, бомбы, пар и беды вокруг. Числа в js/volcano.js, поток в js/lava.js
import { site, Eruption, bomb, fly, next, CRATER, WAKE } from './volcano.js';
import { Lava } from './lava.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), DARK = [0.055, 0.050, 0.050], ASH = [0.13, 0.12, 0.12], BLACK = [0, 0, 0], STEAM = [1.05, 1.07, 1.1];
export function volcanoWorld(C) {
  let next_ = null, count = 0, sim = null, E = null, lava = null, bombs = [], rest = 0, smoke = 0, jet = 0, steam = 0, act = 0, mudAt = 0, danger = false; const heat = new WeakMap();
  const quiet = () => { lava?.dispose(); lava = null; E = null; bombs = []; danger = false; };
  function start(asked, power = 1) {
    if (E || lava || ((!asked || C.life()) && (sim.tsu || sim.flood > 0))) return null; const S = C.S, P = S.walk ? C.me : C.orb, place = next_ || site(C.ground, P); next_ = null; if (!place) return null; if(asked)C.beforeEruption?.(); count++; E = new Eruption(place, power); E.asked = asked; mudAt = 0; rest = 0;
    lava = new Lava(sim, C.view(), place); sim.edited = true; C.sound.hit('roar', 1); C.sound.hit('thud', 0.8, 0.3); if (S.walk) navigator.vibrate?.([200, 80, 300]); return E;
  }
  const dust = (o) => C.view().dust.emit(o), R = (a) => (Math.random() - 0.5) * 2 * a;
  function step(dt, real) {
    if (!lava || !sim) return; const view = C.view(), S = C.S, me = C.me, c = view.cam.position, life = C.life(); if (lava.view !== view) lava.show(view); if (!(dt > 0)) return;
    const e = E?.step(dt), d = Math.hypot(E ? E.x - c.x : 1e5, E ? E.z - c.z : 1e5), near = clamp(1.15 - d / 2600, 0.12, 1);
    if (e === 'open') { C.tip('Вершина раскололась: вулкан проснулся!', 6000); C.sound.hit('roar', near); C.sound.hit('crack', near); C.sound.hit('roar', near, 0.8); } else if (e === 'flow') { C.tip(S.walk ? 'Лава течёт по склону к морю. Держись выше неё и подальше' : 'Лава пошла по склону к морю', 6000); mudAt = 14; } else if (e === 'cool') C.tip('Извержение стихает, лава застывает камнем', 6000); else if (e === 'done') E = E.stage === 'done' ? null : E;
    // после извержения следим за лавой, пока вся не станет камнем
    lava.step(dt, E ? E.rate : 0, E && E.stage !== 'cool' ? 1 : 9, E ? E.frameDig : 0); lava.read(real); if (!E) { rest += dt; if (rest > 25 && !lava.list.length || rest > 160) { lava.settle(); lava.mark(); quiet(); C.save(); return; } }
    if (E) {
      const q = E.shake, t = performance.now() / 1000, k = S.walk ? q * clamp(1 - d / 650, 0, 1) * 0.002 : 0; if (k > 0.0004) { view.cam.rotation.x += Math.sin(t * 34) * k; view.cam.rotation.y += Math.sin(t * 28 + 1) * k * 0.8; } if ((E.roar = (E.roar || 0) - dt) < 0 && q > 0.05) { E.roar = 1.7; C.sound.hit('roar', near * clamp(q + 0.25, 0, 1)); }
      const top = E.stage === 'wake' ? 0.25 : E.stage === 'open' ? 1.4 : E.stage === 'flow' ? 1 : clamp(1 - (E.t - WAKE - 170) / 120, 0, 0.7), y = E.y - (E.stage === 'wake' ? 0 : 5); // столб дыма
      smoke += dt * 11 * top; while (smoke > 1) { smoke--; const big = 5 + 12 * Math.random(), gust=3+2*Math.sin(E.t*.74), wind=view.weather.vec; dust({ x: E.x + R(CRATER * 0.5), y: y + 4, z: E.z + R(CRATER * 0.5), vx: R(5)+wind.x*wind.z*gust, vz: R(5)+wind.y*wind.z*gust, vy: 10 + 12 * Math.random()+5*q, size: big, grow: 4.5 + 3.5 * Math.random(), life: 11 + 6 * Math.random(), alpha: 0.38+0.23*q, sink: -1.6, drag: 0.22, floor: -1e9, color: Math.random() < 0.3 ? ASH : DARK, glow: E.rate > 0 ? 0.012 : 0 }); }
      const f = E.rate / 720; if (f > 0.05) { jet += dt * 34 * f; while (jet > 1) { jet--; dust({ x: E.x + R(5), y: y + 1, z: E.z + R(5), vx: R(6), vz: R(6), vy: 15 + 15 * Math.random() * f, size: 0.5 + 0.8 * Math.random(), grow: 0.1, life: 2.4, alpha: 1.6, sink: 9.8, drag: 0.05, floor: y - 3, color: BLACK, glow: 3 }); } }
      if (E.stage === 'open' || E.stage === 'flow') if ((E.bombT -= dt) < 0) { E.bombT = (E.stage === 'open' ? 0.35 : 1.8) * (0.5 + Math.random()); if (bombs.length < 9) bombs.push({ ...bomb(E), t: 0, puff: 0 }); if (Math.random() < 0.5) C.sound.hit('thud', near); }
      if (mudAt > 0 && (mudAt -= dt) <= 0) {
        const snowy=C.snowy();
        if(C.mud({x:E.x,z:E.z},!snowy)) C.tip(snowy?'Талая вода и грунт сходят селем':'У кратера обрушился склон',6000);
      }
    }
    for (const b of bombs) { b.t += dt; const hit = fly(b, dt, (x,z)=>Math.max(0,C.ground(x,z))); if ((b.puff += dt) > 0.07) { b.puff = 0; dust({ x: b.x, y: b.y, z: b.z, size: b.r * 1.15, grow: 0.4, life: 0.55, alpha: 1.7, sink: 0, drag: 2, floor: -1e9, color: BLACK, glow: 3 }); if (Math.random() < 0.5) dust({ x: b.x, y: b.y, z: b.z, size: b.r, grow: 1.6, life: 2.2, alpha: 0.4, sink: -0.4, drag: 1.5, floor: -1e9, color: DARK }); }
      if (!hit) continue; b.done = true; const D = Math.hypot(b.x - c.x, b.z - c.z), g = C.ground(b.x, b.z); C.sound.hit(g > 0 ? 'thud' : 'splash', clamp(1 - D / 400, 0, 1)); view.held.burst(b.x, Math.max(g, 0) + 0.4, b.z, [2.6, 0.7, 0.1], 22, 8, 0.12, g); if (g > 0.5) { C.wild.light(b.x, b.z, true); C.wild.scar([[b.x, b.z, 9, 0.45]]); } if (life && !life.dead && S.walk && Math.hypot(b.x - me.x, b.z - me.z) < 5) life.hurt(45, 'lava'); }
    bombs = bombs.filter((b) => !b.done);
    // пар там, где лава вошла в воду
    const L = lava.list, V = lava.steam; if (V.length) { steam += dt * Math.min(10, Math.sqrt(V.length)*1.4); while (steam > 1) { steam--; const q = V[Math.random() * V.length | 0], D = Math.hypot(q.x - c.x, q.z - c.z); dust({ x: q.x + R(5), y: Math.max(q.y, 0) + 1.5, z: q.z + R(5), vy: 5 + 4 * Math.random(), size: 2.5 + D * 0.006, grow: 2.6, life: 4.5 + 2 * Math.random(), alpha: 0.5, sink: -0.8, drag: 0.5, floor: -1e9, color: STEAM, glow: 0.05 * q.heat }); if (D < 200 && Math.random() < 0.25) C.sound.hit('splash', (1 - D / 200) * 0.7); } }
    if ((act += dt) > 0.5 && L.length) { act = 0; let gone = 0;
      for (let i = 0; i < 40; i++) { const q = L[Math.random() * L.length | 0]; if (q.h < 0.15) continue; for (const t of C.trees(q.x, q.z, 6.5)) { sim.felled.add(C.key(t)); gone++; const y = C.base(t); view.held.burst(t.x, y + 2, t.z, [2.4, 0.7, 0.12], 6, 3, 0.05, y); } if (q.heat > 0.35 && i < 14 && !q.steam) C.wild.light(q.x + R(11), q.z + R(11), true, 7); }
      if (gone) { sim.syncFelled(); sim.markManual(); sim.lightDirty = 2; }
      for (const p of sim.parts.slice()) { const q = lava.at(p.x, p.z); if (!q || q.h < 0.12 || !sim.parts.includes(p)) continue; const h = (heat.get(p) || 0) + 1; heat.set(p, h); view.held.burst(p.x, p.y + 1, p.z, [2.6, 0.8, 0.15], 6, 2.5, 0.04, p.y - 1); if (h > (p.mat === 'rock' ? 24 : 4)) sim.removePart(p, null, true); }
      for (const b of sim.timber.slice()) { const q = lava.at(b.x, b.z); if (q?.h > 0.1 && b.state !== 'carried') { sim.timber.splice(sim.timber.indexOf(b), 1); sim.markManual(); } } }
    const mine = lava.at(me.x, me.z); if (S.walk && mine?.h > 0.12 && mine.heat > 0.12 && me.y < mine.y + mine.h + 1.5) { if (life && !life.dead) life.hurt(34 * dt * clamp(mine.heat * 1.6, 0.3, 1), 'lava'); C.kick(0.006); }
    if (S.walk && life && L.length) { const D = dist(me.x, me.z); if (D < 45 && !danger) { danger = true; C.tip('Лава совсем рядом! Уходи вверх и в сторону'); navigator.vibrate?.([120, 60, 120]); } else if (D > 90) danger = false; }
  }
  function dist(x, z) { let m = Infinity; if (lava) for (const q of lava.list) if (q.heat > 0.2) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < m) m = d; } return Math.max(1, Math.sqrt(m) - 4); }
  // «Выживание»: вулкан просыпается сам, но не вместе с цунами
  function fate(life, omen) { if (!life || life.dead || lava) return; if (!life.vent) life.vent = next(life.clock, true); if (life.clock < life.vent || omen || sim.tsu || sim.flood > 0 || life.wave && life.wave - life.clock < 420 && life.wave > life.clock) return; life.vent = next(life.clock, false); if (start(false, 0.85)) C.tip('Земля дрожит, над горой дым: просыпается вулкан!', 8000); }
  return { begin(s) { quiet(); sim = s; next_ = null; }, fore: (P) => next_ ||= site(C.ground, P), get count() { return count; }, clear: quiet, start, step, fate, dist: (x, z) => lava ? dist(x, z) : Infinity, freeze: (d) => lava ? lava.freeze(d) : d, get now() { return E; }, get lava() { return lava; },
    // ближайшая горячая клетка светит вокруг себя
    glow(c) { let b = null, m = 160 ** 2; if (lava) for (const q of lava.list) if (q.heat > 0.4) { const d = (q.x - c.x) ** 2 + (q.z - c.z) ** 2; if (d < m) { m = d; b = q; } } return b && { x: b.x, y: b.y + b.h - 1, z: b.z, k: b.heat * 0.8, d: Math.sqrt(m) }; } };
}
