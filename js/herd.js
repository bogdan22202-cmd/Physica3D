// Животные и рыба: что делает стадо. Числа без картинки, поэтому проверяется в node.
// Беду чуют заранее, но не всегда: у каждого стада на каждую беду свой жребий SENSE.
export const SENSE = 0.72, HERDS = 5, FLOCKS = 3, SHOALS = 4;
export const KIND = { deer: { n: [3, 5], walk: 1.1, run: 9.5, shy: 20, size: 1 }, hare: { n: [2, 3], walk: 0.9, run: 8, shy: 10, size: 1 } };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a, b, k) => { let d = (b - a) % 6.28319; if (d > Math.PI) d -= 6.28319; if (d < -Math.PI) d += 6.28319; return a + clamp(d, -k, k); };
let made = 0;
// world: y(x,z) высота; wet(x,z) вода; cover(x,z) сколько деревьев рядом; steep(x,z) уклон
export class Herd {
  constructor(kind, x, z, rand = Math.random) { this.id = ++made; this.kind = kind; this.k = KIND[kind]; this.rand = rand; this.x = x; this.z = z; this.state = 'graze'; this.t = 6 + 14 * rand(); this.thirst = rand() * 0.6; this.knows = new Map(); this.goal = null; const [a, b] = this.k.n, n = a + Math.floor(rand() * (b - a + 1)); this.all = Array.from({ length: n }, (_, i) => ({ i, x: x + (rand() - 0.5) * 12, z: z + (rand() - 0.5) * 12, yaw: rand() * 6.28, v: 0, phase: rand() * 6, size: (i === n - 1 && n > 2 ? 0.62 : 0.88 + 0.2 * rand()) * this.k.size, horn: kind === 'deer' && i === 0, ox: (rand() - 0.5) * 9, oz: (rand() - 0.5) * 9, eat: 0, lie: 0, wait: rand() * 5 })); }
  // Чует ли стадо эту беду заранее: решается один раз и больше не меняется
  senses(id) { if (!this.knows.has(id)) { if (this.knows.size > 12) this.knows.clear(); this.knows.set(id, this.rand() < SENSE); } return this.knows.get(id); }
  // Беды: { id, x, z, r, soon секунд до начала, high: спасаться наверх, now: уже идёт }
  fear(list) {
    let best = null, m = -1; for (const d of list) { const far = Math.hypot(this.x - d.x, this.z - d.z); if (far > d.r) continue; const seen = d.now && far < (d.see || d.r * 0.45); if (!seen && !this.senses(d.id)) continue; const w = (d.now ? 2 : 1) + 1 - far / d.r; if (w > m) { m = w; best = d; } } return best;
  }
  flee(d, W) { // куда бежать: от волны наверх, от огня и лавы прочь и не вниз по склону
    let best = null, top = -1e9; const y0 = W.y(this.x, this.z); for (const R of d.high ? [70, 140, 230] : [80, 150]) for (let a = 0; a < 12; a++) { const x = this.x + R * Math.cos(a * 0.5236), z = this.z + R * Math.sin(a * 0.5236), y = W.y(x, z); if (y < 1.2 || W.wet(x, z) || W.steep(x, z) > 1.1) continue; let mid = 0; /* через реку не бегут, пока есть другой путь */ for (let q = 12; q < R; q += 12) if (W.wet(this.x + (x - this.x) * q / R, this.z + (z - this.z) * q / R)) mid += 90; const off = Math.hypot(x - d.x, z - d.z) - Math.hypot(this.x - d.x, this.z - d.z), s = (d.high ? (Math.min(y, 70) - y0) * 3 - R * 0.05 : off * 1.4 + (y - y0) * (d.hot ? 0.2 : 0.8)) - mid + this.rand() * 4; if (s > top) { top = s; best = { x, z }; } } return best;
  }
  water(W, R = 260) { for (let r = 14; r < R; r += 14) for (let a = 0; a < 10; a++) { const q = a * 0.628 + r, x = this.x + r * Math.cos(q), z = this.z + r * Math.sin(q); if (W.wet(x, z) && W.fresh(x, z)) { const l = Math.hypot(x - this.x, z - this.z), k = Math.max(0, l - 9) / l; return { x: this.x + (x - this.x) * k, z: this.z + (z - this.z) * k, wx: x, wz: z }; } } return null; }
  shade(W, R = 170) { let best = null, m = 1; for (let r = 20; r < R; r += 25) for (let a = 0; a < 8; a++) { const x = this.x + r * Math.cos(a * 0.785), z = this.z + r * Math.sin(a * 0.785), c = W.cover(x, z) - r * 0.012; if (c > m && !W.wet(x, z)) { m = c; best = { x, z }; } } return best; }
  // env: { list беды, man {x,z,run}, cold зима, bad метель или ливень, night }. Возвращает событие: flee, drink, hide
  step(dt, W, env) {
    this.t -= dt; this.thirst += dt / (env.cold ? 420 : 240); let e = ''; const d = this.fear(env.list), m = env.man, near = m ? Math.hypot(m.x - this.x, m.z - this.z) : 1e9, scared = near < this.k.shy * (m?.run ? 1.8 : 1);
    if (d && (this.state !== 'flee' || this.from !== d.id || this.t < 0)) { const g = this.flee(d, W); if (this.state !== 'flee') e = d.now ? 'flee' : 'sense'; this.state = 'flee'; this.from = d.id; this.goal = g || this.goal; this.t = g ? 9 : 3; }
    else if (!d && scared && this.state !== 'flee') { const g = this.flee({ x: m.x, z: m.z, r: 90 }, W); this.state = 'flee'; this.from = 'man'; this.goal = g; this.t = 6; }
    else if (this.state === 'flee' && !d && this.t < 0) { this.state = 'graze'; this.t = 12; this.goal = null; }
    else if (this.state !== 'flee' && this.t < 0) {
      const hide = env.cold ? this.id % 4 !== 0 || env.bad : env.bad || env.night;
      if (this.thirst > 1 && this.state !== 'drink') { const g = this.water(W); if (g) { this.state = 'drink'; this.goal = g; this.t = 60; e = 'drink'; } else { this.thirst = 0.4; this.t = 8; } }
      else if (hide) { if (this.state !== 'hide' && W.cover(this.x, this.z) < 3) this.goal = this.shade(W); if (this.state !== 'hide') e = 'hide'; this.state = 'hide'; this.t = 25 + 25 * this.rand(); if (this.thirst > 1.3) this.thirst = 1.01; }
      else { this.state = 'graze'; this.t = 10 + 18 * this.rand(); for (let i = 0; i < 8; i++) { const a = this.rand() * 6.283, r = 15 + 35 * this.rand(), x = this.x + r * Math.cos(a), z = this.z + r * Math.sin(a); if (W.y(x, z) > 1.5 && !W.wet(x, z) && W.steep(x, z) < 0.7) { this.goal = { x, z }; break; } } }
    }
    const g = this.goal, L = g ? Math.hypot(g.x - this.x, g.z - this.z) : 0; if (this.state === 'drink' && L < 4) { this.thirst -= dt * 0.13; if (this.thirst < 0.05) { this.thirst = 0; this.t = Math.min(this.t, 0); this.state = 'graze'; } }
    if (g && L > 1.5) { const v = (this.state === 'flee' ? this.k.run : this.k.walk) * Math.min(1, L / 4), k = Math.min(1, v * dt / L); this.x += (g.x - this.x) * k; this.z += (g.z - this.z) * k; } else if (this.state === 'flee' && d) this.t = Math.min(this.t, 0.5);
    for (const a of this.all) this.one(a, dt, W); return e;
  }
  one(a, dt, W) {
    if (a.gone) return; a.phase += dt * (1.2 + a.v * (this.kind === 'hare' ? 2.6 : 1.7)); const run = this.state === 'flee', g = this.goal, tight = this.state === 'drink' ? 0.55 : run ? 0.8 : 1; let x = this.x + a.ox * tight - a.x, z = this.z + a.oz * tight - a.z; let l = Math.hypot(x, z), want = 0;
    if (run) want = clamp(l * 1.2, 0, this.k.run * (0.92 + 0.02 * a.i)); else if (l > (a.v > 0.1 ? 1 : 3.5)) want = l > 14 ? this.k.run * 0.45 : this.k.walk; if ((a.wait -= dt) < 0) { a.wait = 4 + 8 * this.rand(); if (this.state === 'graze') { a.ox = clamp(a.ox + (this.rand() - 0.5) * 5, -8, 8); a.oz = clamp(a.oz + (this.rand() - 0.5) * 5, -8, 8); } a.head = this.rand() < 0.7; }
    let yaw = want > 0.05 ? Math.atan2(-x, -z) : a.yaw; // голова смотрит в сторону -z, как у человека
    let ok = want < 0.05 || W.wet(a.x, a.z); if (!ok) for (const s of [0, 0.7, -0.7, 1.4, -1.4]) { const t = yaw + s, q = 2.5 + a.v * 0.35, px = a.x - Math.sin(t) * q, pz = a.z - Math.cos(t) * q; if (!W.wet(px, pz) && W.y(px, pz) > 0.6 && Math.abs(W.y(px, pz) - W.y(a.x, a.z)) < q * 1.2) { yaw = t; ok = true; break; } }
    if (!ok) { want = 0; a.v *= Math.exp(-dt * 6); } // кругом вода: стоит на берегу
    if (this.state === 'drink' && want < 0.05 && g) yaw = Math.atan2(-(g.wx - a.x), -(g.wz - a.z));
    a.v += clamp(want - a.v, -dt * 9, dt * (run ? 7 : 2.2)); if (a.v < 0.04 && !want) a.v = 0; a.yaw = turn(a.yaw, yaw, dt * (run ? 5 : 2.2)); a.x -= Math.sin(a.yaw) * a.v * dt; a.z -= Math.cos(a.yaw) * a.v * dt;
    const still = a.v < 0.2; a.eat += ((still && (this.state === 'drink' || this.state === 'graze' && a.head) ? 1 : 0) - a.eat) * Math.min(1, dt * 2); a.lie += ((still && this.state === 'hide' ? 1 : 0) - a.lie) * Math.min(1, dt * 1.2);
  }
  get alive() { return this.all.some((a) => !a.gone); }
}
// Птицы кружат и садятся, а перед бедой поднимаются и улетают
export class Flock {
  constructor(x, y, z, rand = Math.random) { this.id = ++made; this.x = x; this.z = z; this.y = y; this.rand = rand; this.t = rand() * 9; this.away = 0; this.knows = new Map(); this.all = Array.from({ length: 6 + Math.floor(rand() * 5) }, () => ({ a: rand() * 6.28, r: 9 + 16 * rand(), h: rand() * 9, w: 0.32 + 0.16 * rand(), p: rand() * 6 })); }
  step(dt, list) { this.t += dt; let e = ''; const d = Herd.prototype.fear.call({ x: this.x, z: this.z, senses: (i) => Herd.prototype.senses.call(this, i) }, list); if (d && !this.away) { e = 'sense'; this.away = 0.01; const l = Math.hypot(this.x - d.x, this.z - d.z) || 1; this.dx = (this.x - d.x) / l; this.dz = (this.z - d.z) / l; } if (this.away) { this.away += dt; this.x += this.dx * dt * 13; this.z += this.dz * dt * 13; this.y += dt * 1.6; } return e; }
  at(b) { const t = b.a + this.t * b.w; return { x: this.x + b.r * Math.cos(t), y: this.y + b.h + 2 * Math.sin(this.t * 0.4 + b.p), z: this.z + b.r * Math.sin(t), yaw: this.away ? Math.atan2(-this.dx, -this.dz) : Math.atan2(Math.sin(t), -Math.cos(t)) }; }
}
// Стайка рыб: держится места, разбегается от человека и лодки
export class Shoal {
  constructor(x, z, rand = Math.random) { this.id = ++made; this.x = this.hx = x; this.z = this.hz = z; this.rand = rand; this.t = rand() * 9; this.yaw = rand() * 6.28; this.jump = 5 + 20 * rand(); this.fast = 0; this.all = Array.from({ length: 7 + Math.floor(rand() * 6) }, () => ({ ox: (rand() - 0.5) * 3.4, oz: (rand() - 0.5) * 3.4, h: 0.25 + 0.5 * rand(), p: rand() * 6, s: 0.7 + 0.6 * rand() })); }
  step(dt, man, deep) { // deep(x,z): глубже полуметра. Возвращает jump, когда одна рыба выпрыгнула
    this.t += dt; this.fast *= Math.exp(-dt * 0.9); let want = Math.atan2(-(this.hx - this.x), -(this.hz - this.z)) + 1.1; const d = man ? Math.hypot(man.x - this.x, man.z - this.z) : 1e9; if (d < 5) { this.fast = 1; want = Math.atan2(-(this.x - man.x), -(this.z - man.z)); }
    this.yaw = turn(this.yaw, want, dt * (1 + 5 * this.fast)); const v = 0.5 + 4 * this.fast, x = this.x - Math.sin(this.yaw) * v * dt, z = this.z - Math.cos(this.yaw) * v * dt; if (deep(x, z)) { this.x = x; this.z = z; } else this.yaw += dt * 4; if ((this.jump -= dt) < 0) { this.jump = 9 + 26 * this.rand(); return 'jump'; } return '';
  }
}
