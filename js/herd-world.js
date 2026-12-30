// Животные на острове: где живут, чего боятся, что видит человек. Поведение в js/herd.js, картинка в js/herd-view.js
import { Herd, Flock, Shoal, HERDS, FLOCKS, SHOALS } from './herd.js';
import { HerdView } from './herd-view.js';
import { WORLD } from './island.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), FAR = 430, WARN = 150; // дальше животные не живут; за сколько секунд чуют волну и вулкан
export function herdWorld(C) {
  let sim = null, hv = null, H = [], F = [], Q = [], wait = 0, list = [], listT = 0, askT = 0, told = 0, fill = true, clock = 0;
  const { me, S, sound, tip } = C, cell = (x, z) => { const N = sim.N; return clamp((z / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp((x / WORLD + 0.5) * N | 0, 0, N - 1); };
  const W = { y: C.ground, wet: (x, z) => C.ground(x, z) < 0.5 || (sim.pool ? !!sim.pool[cell(x, z)] : C.island().data[cell(x, z) * 4 + 1] > 0.08), fresh: (x, z) => C.ground(x, z) > 0.6, cover: (x, z) => C.trees(x, z, 11).length, steep: (x, z) => Math.hypot(C.ground(x + 4, z) - C.ground(x - 4, z), C.ground(x, z + 4) - C.ground(x, z - 4)) / 8 };
  const deep = (x, z) => C.ground(x, z) < -0.9 || !!sim.pool?.[cell(x, z)] && C.ground(x, z) > 0.6;
  // Что грозит острову сейчас и вот-вот
  function dangers(P) {
    const L = [], w = sim.tsu, life = C.life(), o = C.omen(), v = C.volcano, E = v.now, m = C.mud();
    if (w) { const s = P.x * w.dx + P.z * w.dz - w.pos; if (s > -200) L.push({ id: 'tsu' + (life ? Math.round(C.waveId || 0) : w.height), x: P.x - w.dx * s, z: P.z - w.dz * s, r: 1e5, see: 420, now: true, high: true }); }
    else if (o || life && !life.dead && life.wave > life.clock && life.wave - life.clock < WARN) { C.waveId = life?.wave || 0; L.push({ id: 'tsu' + Math.round(C.waveId), x: 0, z: 9e4, r: 1e6, high: true, soon: 60 }); }
    if (E) L.push({ id: 'vol' + Math.round(E.x) + v.count, x: E.x, z: E.z, r: 1300, see: E.stage === 'wake' ? 260 : 750, now: true, hot: true }); else if (life && !life.dead && life.vent > life.clock && life.vent - life.clock < WARN) { const p = v.fore(P); if (p) L.push({ id: 'vol' + Math.round(p.x) + (v.count + 1), x: p.x, z: p.z, r: 1300, hot: true, soon: 60 }); }
    if (m) L.push({ id: 'mud' + Math.round(m.x) + Math.round(m.z), x: m.x, z: m.z, r: 340, see: 200, now: !(m.wait > 0) });
    const B = C.wild.blaze; if (B?.cells.size) { let best = null, d = 1e9, k = 0; for (const h of [...H, P]) { best = null; d = 170; for (const c of B.cells.values()) if (c.power > 0.15) { const q = Math.hypot(c.x - h.x, c.z - h.z); if (q < d) { d = q; best = c; } } if (best && k++ < 5) L.push({ id: 'fire' + Math.round(best.x / 90) + '_' + Math.round(best.z / 90), x: best.x, z: best.z, r: 170, see: 75, now: true, hot: true }); } }
    return L;
  }
  function spot(P, a, b, ok) { for (let i = 0; i < 24; i++) { const t = Math.random() * 6.283, r = a + (b - a) * Math.sqrt(Math.random()), x = P.x + r * Math.cos(t), z = P.z + r * Math.sin(t); if (Math.max(Math.abs(x), Math.abs(z)) < WORLD * 0.47 && ok(x, z)) return { x, z }; } return null; }
  function people(P) { // поселить новых там, где человек их не видит, и забыть далёких
    const far = (h) => Math.hypot(h.x - P.x, h.z - P.z) < FAR, near = fill ? 34 : 130, storm = sim.tsu || sim.flood > 0 || C.volcano.now; H = H.filter((h) => far(h) && h.alive); F = F.filter((f) => far(f) && f.away < 45); Q = Q.filter(far); if (storm) return;
    for (let i = 0; i < (fill ? 9 : 1); i++) { if (H.length < HERDS) { const p = spot(P, near, 260, (x, z) => C.ground(x, z) > 2.5 && C.ground(x, z) < 120 && !W.wet(x, z) && W.steep(x, z) < 0.55 && H.every((h) => Math.hypot(h.x - x, h.z - z) > 45)); if (p) H.push(new Herd(H.filter((h) => h.kind === 'hare').length < 2 && Math.random() < 0.5 ? 'hare' : 'deer', p.x, p.z)); }
      if (F.length < FLOCKS && !C.night()) { const p = spot(P, near, 260, (x, z) => C.ground(x, z) > -6); if (p) F.push(new Flock(p.x, Math.max(0, C.ground(p.x, p.z)) + 16 + 16 * Math.random(), p.z)); }
      if (Q.length < SHOALS) { const p = spot(P, 8, 130, (x, z) => { const y = C.ground(x, z); return y < -1.2 && y > -8 || deep(x, z) && y > 0.6; }); if (p) Q.push(new Shoal(p.x, p.z)); } } fill = false;
  }
  function step(dt, real) {
    if (!sim || !S.ready) return; const view = C.view(), cam = view.cam.position, P = S.walk ? me : C.orb; if (!hv || hv.view !== view) hv = view.herds = new HerdView(view);
    if (dt > 0) {
      dt = Math.min(dt, 0.25); clock += dt; if ((wait -= dt) < 0 || fill) { wait = 2.5; people(P); } if ((listT -= dt) < 0) { listT = 0.4; list = dangers(P); }
      const cold = sim.winter.active, w = view.weather, bad = w.kind === 'storm' || cold && w.at(P.x, P.z) > 0.5, env = { list, man: S.walk && !C.life()?.dead ? { x: me.x, z: me.z, run: me.run } : null, cold, bad, night: C.night() };
      for (const h of H) { const e = h.step(dt, W, env), d = Math.hypot(h.x - cam.x, h.z - cam.z); if (e === 'sense' && S.walk && d < 170 && clock > told) { told = clock + 70; tip(h.kind === 'deer' ? 'Олени сорвались с места и уходят. Похоже, они что-то чуют…' : 'Зайцы бросились прочь. Что-то их спугнуло…', 6000); } if (e === 'flee' && d < 60) sound.hit('push', 0.4 * (1 - d / 60)); }
      for (const f of F) if (f.step(dt, list) === 'sense' && S.walk && Math.hypot(f.x - cam.x, f.z - cam.z) < 200 && clock > told) { told = clock + 70; tip('Птицы разом поднялись и улетают. Плохой знак…', 6000); }
      const man = S.walk ? { x: me.x, z: me.z } : null; for (const q of Q) if (q.step(dt, man, deep) === 'jump' && q.depth > 0.5 && !cold) { q.leap = 0.9; const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (d < 60) sound.hit('splash', 0.25 * (1 - d / 60)); }
      // глубина под рыбой и зверем: волна уносит тех, кто не ушёл
      if ((askT -= dt) < 0) { askT = 0.7; const A = H.flatMap((h) => h.all.filter((a) => !a.gone)).slice(0, 36), pts = [...Q, ...A], q = pts.length && sim.ask(pts), s = sim; if (q) q.then((b) => { if (!b || s !== sim) return; pts.forEach((p, i) => { const g = b[i * 4], d = b[i * 4 + 1]; if (i < Q.length) { p.level = g + d; p.depth = d; } else { p.ground = g; p.deep = d; if (d > 1.5) p.gone = true; } }); }); }
    }
    hv.start(); C.folk?.draw((...a) => hv.put(...a), real); {
      for (const h of H) for (const a of h.all) { if (a.gone) continue; const d = Math.hypot(a.x - cam.x, a.z - cam.z); if (d > 420) continue; let y = C.ground(a.x, a.z); if (a.ground !== undefined && Math.abs(a.ground - y) < 1) y = (y + a.ground) / 2; a.y = a.y === undefined ? y : a.y + (y - a.y) * Math.min(1, real * 9); hv.put(a.horn ? 'stag' : h.kind, a.x, a.y - 0.03, a.z, a.yaw, a.size, a.phase, clamp(a.v / (h.k.run * 0.75), 0, 1) * 0.75 + (a.v > 0.1 ? 0.25 : 0), a.lie > 0.02 ? 2 + a.lie : a.eat); }
      for (const f of F) for (const b of f.all) { const p = f.at(b), glide = Math.sin(f.t * 0.5 + b.p) > 0.2 && !f.away; hv.put('bird', p.x, p.y, p.z, p.yaw, 1.5, f.t * (f.away ? 15 : 11) + b.p, glide ? 0.16 : 1, f.away ? 0 : 0.32); }
      for (const q of Q) { if (!(q.depth > 0.35)) continue; const leap = q.leap > 0 ? q.leap -= real : 0, c = Math.cos(q.yaw), s = Math.sin(q.yaw); q.all.forEach((f, i) => { const u = f.ox + 0.35 * Math.sin(q.t * 0.7 + f.p), v = f.oz + 0.3 * Math.cos(q.t * 0.6 + f.p), t = i === 0 && leap > 0 ? 1 - leap / 0.9 : -1, dip = clamp(q.depth * f.h, 0.18, 1.6), y = t >= 0 ? q.level - 0.15 + 3.0 * t * (1 - t) : q.level - dip; hv.put('fish', q.x + u * c + v * s, y, q.z - u * s + v * c, q.yaw + 0.25 * Math.sin(q.t + f.p), f.s * 1.25, q.t * (7 + 12 * q.fast) + f.p, q.fast, t >= 0 ? (0.5 - t) * 1.8 : 0); }); if (leap > 0 && !q.wasLeap) view.held.burst(q.x, q.level + 0.05, q.z, [0.75, 0.86, 0.92], 10, 1.6, 0.02, q.level - 0.1); q.wasLeap = leap > 0; }
    } hv.done();
  }
  return { begin(s) { sim = s; H = []; F = []; Q = []; list = []; fill = true; wait = 0; clock = told = 0; }, step, bite: (x, z) => Q.some((q) => q.depth > 0.35 && Math.hypot(q.x - x, q.z - z) < 7), get herds() { return H; }, get flocks() { return F; }, get shoals() { return Q; }, get list() { return list; } };
}
