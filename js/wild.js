// Огонь и гроза в игре: связывает пожар (js/blaze.js) с островом, погодой, человеком и картинкой (js/fire-view.js)
import { Blaze, CELL, index, M as FM } from './blaze.js';
import { WORLD } from './island.js';
import { FireView } from './fire-view.js';
import { shelter } from './house.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), DRY = { summer: 0, autumn: 0.16, thaw: 0.22, winter: 0.5 };
const burns = (p) => p.kind !== 'fire' && p.mat !== 'rock' && p.mat !== 'snow' && p.mat !== 'ice';
export function wildWorld(C) {
  let sim = null, B = new Blaze(), fv = null, seen = new Map(), stormT = 6, askT = 0, partT = 0, sparkT = 0, told = false, scars = [], scarT = 0; const heat = new WeakMap();
  const cellOf = (x, z) => { const N = sim.N; return clamp((z / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp((x / WORLD + 0.5) * N | 0, 0, N - 1); };
  const W = {
    y: (x, z) => C.ground(x, z),
    fuel(x, z) { const k = index(z) * FM + index(x); let f = seen.get(k); if (!f) { const c = cellOf(x, z), g = sim.cover ? sim.cover[c * 2] / 255 : C.island().veg[c * 4]; f = { trees: C.trees(x, z, CELL * 0.55).length, grass: C.ground(x, z) < 1.5 ? 0 : g }; seen.set(k, f); } return f; },
    wet(x, z) { const y = C.year(), w = sim.winter; if (C.ground(x, z) < 1 || (sim.pool ? sim.pool[cellOf(x, z)] : C.island().data[cellOf(x, z) * 4 + 1] > 0.08)) return 1; if (w.active && w.melt < 0.85) return 1; return clamp((y.name === 'thaw' && y.cold ? 0.55 : DRY[y.name]) + 0.8 * C.view().weather.at(x, z) + 0.4 * sim.damp.at(x, z), 0, 1); },
  };
  const wind = () => { const v = C.view().weather.vec; return { x: v.x, z: v.y, v: v.z }; };
  // Дерево или трава рядом с точкой, если оно готово загореться
  function light(x, z, sure = false, R = 14) { if(W.wet(x,z)>=.95)return null; for (const r of [0, 7, R]) for (let a = 0; a < (r ? 6 : 1); a++) { const c = B.light(x + r * Math.cos(a * 1.05), z + r * Math.sin(a * 1.05), W, sure); if (c) { sim.edited = true; return c; } } return null; }
  function strike(x, z, sure = false) {
    const y = C.ground(x, z), e = C.view().cam.position, d = Math.hypot(x - e.x, z - e.z, Math.max(0,y)-e.y); fv.strike(x, Math.max(0, y), z); const k = clamp(1.15 - d / 2600, 0.08, 1), late = Math.min(6, d / 340); C.sound.hit('roar', k, late); if (d < 500) C.sound.hit('crack', 1 - d / 500, late); C.sound.hit('roar', k * 0.6, late + 0.7); if (d < 60) C.kick(0.04);
    return y > 1 ? light(x, z, sure) : null;
  }
  function storm(dt) { // молнии бьют из грозовых туч, чаще в высокое. Под самым ливнем огонь не займётся, а у края тучи может
    const w = C.view().weather; if (sim.winter.active || w.kind !== 'storm') { stormT = Math.max(stormT, 5); return; } if ((stormT -= dt) > 0) return; stormT = 5 + 13 * Math.random();
    const L = w.cells.filter((c) => c.p > 0.5); if (!L.length) return; const c = L[Math.random() * L.length | 0]; let best = null; for (let i = 0; i < 5; i++) { const a = Math.random() * 6.283, r = c.r * (0.25 + 0.95 * Math.sqrt(Math.random())), x = c.x + r * Math.cos(a), z = c.z + r * Math.sin(a); if (Math.max(Math.abs(x), Math.abs(z)) > WORLD * 0.47) continue; const h = C.ground(x, z) + 8 * Math.min(1, C.trees(x, z, 6).length) + 15 * Math.random(); if (!best || h > best.h) best = { x, z, h }; } if (best) { const T = C.trees(best.x, best.z, 9)[0]; strike(T ? T.x : best.x, T ? T.z : best.z); }
  }
  function step(dt, real) {
    if (!sim) return; const S = C.S, me = C.me, life = C.life(), view = C.view(); if (!fv || fv.view !== view) fv = view.fires = new FireView(view);
    if (dt > 0) {
      storm(dt); if (B.live && B.count > 1300) B.age += dt * 6; // огромный пожар быстрее выдыхается
      B.step(dt, W, wind(), (e, c) => { if (e === 'light') sim.edited = true; });
      if ((sparkT += dt) > 2) { sparkT = 0; seen.size > 9000 && seen.clear(); const v = wind().v; if (v > 1.1) for (const p of C.fires()) if (p.fuel > 0 && !shelter(sim.room(p.x, p.z, p.y)) && Math.random() < 0.006 * v) { const a = Math.atan2(wind().z, wind().x), c = B.light(p.x + 9 * Math.cos(a), p.z + 9 * Math.sin(a), W); if (c) C.tip('Ветер разнёс искры от костра: трава загорелась!', 5000); } }
      if (B.live) {
        // гарь на земле проступает по мере горения
        for (const c of B.cells.values()) { const want = Math.min(0.5, 0.5 * c.t / 22) * Math.min(1, c.power * 2 + 0.2); if (want > (c.ash || 0) + 0.12) { c.ash = want; scars.push([c.x, c.z, CELL * 1.15, want]); } }
        if ((askT += dt) > 0.6) { const L = [...B.cells.values()], from = Math.random() * L.length | 0, Q = L.slice(from).concat(L.slice(0, from)).slice(0, 120), p = sim.ask(Q); if (p) { askT = 0; const s = sim; p.then((b) => { if (!b || s !== sim) return; Q.forEach((c, i) => { c.y = b[i * 4]; if (b[i * 4 + 1] > 0.07) { c.out = true; steam(c); } }); }); } }
        if ((partT += dt) > 1) { partT = 0; for (const p of sim.parts.slice()) { if (!burns(p) || !sim.parts.includes(p)) continue; const c = B.at(p.x, p.z); if (!(c?.power > 0.3)) continue; const h = (heat.get(p) || 0) + 1; heat.set(p, h); view.held.burst(p.x, p.y + 1, p.z, [2.6, 0.8, 0.15], 5, 2, 0.03, p.y - 1); if (h > 14) { sim.removePart(p, null, true); C.tip('Огонь сжигает постройку!'); } } for (const b of sim.timber.slice()) if (b.state === 'log' && B.at(b.x, b.z)?.power > 0.3) { const h = (heat.get(b) || 0) + 1; heat.set(b, h); if (h > 26) { sim.timber.splice(sim.timber.indexOf(b), 1); sim.markManual(); } } }
        const c = B.at(me.x, me.z), d = fv.near?.d ?? 1e9; if (life && !life.dead && S.walk && c?.power > 0.25 && Math.hypot(c.x - me.x, c.z - me.z) < 5.6 && !(me.depth > 0.6) && me.y < c.y + 5) life.hurt(9 * c.power * dt, 'fire');
        if (S.walk && !told && d < 160) { told = true; C.tip('Рядом пожар! Огонь бежит по ветру, вода его останавливает', 6000); } if (Math.random() < real * 14 * clamp(1 - d / 130, 0, 1)) C.sound.hit('crackle', clamp(1.1 - d / 130, 0, 1)); if ((S.fireT = (S.fireT || 0) - real) < 0 && d < 260) { S.fireT = 1.8; C.sound.hit('roar', 0.35 * (1 - d / 260) * Math.min(1, B.cells.size / 20)); }
      } else told = false;
      if ((scarT += dt) > 0.5 && scars.length) { scarT = 0; sim.scar(scars.splice(0, 48)); seen.clear(); }
    }
    fv.update(dt > 0 ? real : 0, B.cells, C.trees, C.base);
  }
  const steam = (c) => { for (let i = 0; i < 2; i++) C.view().dust.emit({ x: c.x + Math.random() * 6 - 3, y: c.y + 1, z: c.z + Math.random() * 6 - 3, vy: 3, size: 1.5, grow: 1.6, life: 3, alpha: 0.4, sink: -0.6, drag: 0.6 }); };
  return { begin(s) { sim = s; B = new Blaze(); seen = new Map(); scars = []; }, step, light, strike, steam, world: W, clear() { B = new Blaze(); scars = []; seen.clear(); }, get blaze() { return B; }, scar: (l) => scars.push(...l),
    // метры до огня: греет и жжёт
    dist(x, z) { let m = Infinity; for (const c of B.cells.values()) if (c.power > 0.3) m = Math.min(m, Math.max(1, Math.hypot(c.x - x, c.z - z) - 4)); return m; } };
}
