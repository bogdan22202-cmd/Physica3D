// Пещеры и шахты: пустоты под картой высот. Числа без картинки, проверяется в node: tools/cave-unit.mjs
// Поле d хранится в узлах через STEP метра кусками 16x16x16: байт 127 это стенка, больше воздух, меньше порода, предел метр в обе стороны.
// Столбики 1x1 м (cols) это тот же воздух, разложенный по этажам: пол f, потолок c, вода w. По ним текут вода и свет и считается обвал.
export const STEP = 0.5, SIZE = 16, SPAN = STEP * SIZE;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hyp = Math.hypot;
const key = (cx, cy, cz) => (cx + 512) * 65536 + (cz + 512) * 64 + cy + 16; // высоты от -128 до 384 м
const ck = (i, k) => (i + 4096) * 8192 + k + 4096;
const enc = (d) => Math.round(127 + 127 * clamp(d, -1, 1));
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y, z) { // гладкий шум -1..1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), m = (a, b, t) => a + (b - a) * t;
  const L = (b, c) => m(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u); return 2 * m(m(L(0, 0), L(1, 0), v), m(L(0, 1), L(1, 1), v), w) - 1;
}
export const SOFT = 1.8, HARD = 4.6; // на сколько метров от стены или крепи держится потолок: земля и камень
export const PROP = 1.6, REACH = 3.4, TORCH = 11, G = 9.81;

export class Cave {
  constructor(saved) { this.chunks = new Map(); this.own = new Set(); this.tall = new Map(); this.cols = new Map(); this.cut = new Set(); this.props = []; this.fangs = []; this.sites = []; this.dirty = new Set(); this.rev = 1; this.propRev = 1; this.spans = []; this.links = []; this.builtRev = 0; if (saved) this.load(saved); }
  get empty() { return !this.chunks.size; }
  raw(ix, iy, iz) { const c = this.chunks.get(key(ix >> 4, iy >> 4, iz >> 4)); return c ? c[((iz & 15) << 8) | ((iy & 15) << 4) | (ix & 15)] : 0; }
  // Сколько метров до стенки: плюс в воздухе, минус в породе
  sd(x, y, z) {
    x /= STEP; y /= STEP; z /= STEP; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    if (!this.chunks.has(key(i >> 4, j >> 4, k >> 4)) && !this.chunks.has(key((i + 1) >> 4, (j + 1) >> 4, (k + 1) >> 4))) { if ((i & 15) < 15 && (j & 15) < 15 && (k & 15) < 15) return -1; }
    const u = x - i, v = y - j, w = z - k, r = (a, b, c) => this.raw(i + a, j + b, k + c), m = (a, b, t) => a + (b - a) * t;
    return m(m(m(r(0, 0, 0), r(1, 0, 0), u), m(r(0, 1, 0), r(1, 1, 0), u), v), m(m(r(0, 0, 1), r(1, 0, 1), u), m(r(0, 1, 1), r(1, 1, 1), u), v), w) / 127 - 1;
  }
  // Вырезать (add) или засыпать фигуру f(x, y, z), заданную расстоянием до поверхности (плюс внутри). Возвращает кубометры
  shape(x0, y0, z0, x1, y1, z1, f, add = true, mark = true) {
    let sum = 0; const lo = (v) => Math.floor((v - 1) / STEP), hi = (v) => Math.ceil((v + 1) / STEP), Y0 = Math.max(lo(y0), -250), Y1 = Math.min(hi(y1), 760);
    for (let cx = lo(x0) >> 4; cx <= hi(x1) >> 4; cx++) for (let cz = lo(z0) >> 4; cz <= hi(z1) >> 4; cz++) for (let cy = Y0 >> 4; cy <= Y1 >> 4; cy++) {
      const K = key(cx, cy, cz); let c = this.chunks.get(K), fresh = !c, hit = false; if (!c) { if (!add) continue; c = new Uint8Array(4096); } else if (!this.own.has(K)) { c = c.slice(); }
      const m0 = [16, 16, 16], m1 = [-1, -1, -1];
      for (let k = Math.max(lo(z0), cz * 16); k <= Math.min(hi(z1), cz * 16 + 15); k++) for (let j = Math.max(Y0, cy * 16); j <= Math.min(Y1, cy * 16 + 15); j++) for (let i = Math.max(lo(x0), cx * 16); i <= Math.min(hi(x1), cx * 16 + 15); i++) {
        const n = ((k & 15) << 8) | ((j & 15) << 4) | (i & 15), was = c[n]; if (was === (add ? 254 : 0)) continue; const d = f(i * STEP, j * STEP, k * STEP), v = add ? Math.max(was, enc(d)) : Math.min(was, enc(-d)); if (v === was) continue;
        c[n] = v; hit = true; const p = i & 15, q = j & 15, r = k & 15; if (p < m0[0]) m0[0] = p; if (q < m0[1]) m0[1] = q; if (r < m0[2]) m0[2] = r; if (p > m1[0]) m1[0] = p; if (q > m1[1]) m1[1] = q; if (r > m1[2]) m1[2] = r; sum += clamp(v / 127 - 0.5, 0, 1) - clamp(was / 127 - 0.5, 0, 1);
      }
      if (!hit) continue; this.chunks.set(K, c); this.own.add(K); if (fresh) { const q = cx * 4096 + cz, l = this.tall.get(q); l ? l.includes(cy) || l.push(cy) : this.tall.set(q, [cy]); }
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const e of [-1, 0, 1]) { const far = (o, t) => o < 0 && m0[t] > 2 || o > 0 && m1[t] < 13; if (!far(a, 0) && !far(b, 1) && !far(e, 2)) this.dirty.add(key(cx + a, cy + b, cz + e)); } // соседей трогаем, только если правка дошла до их края
    }
    if (sum && !this.lazy) { this.columns(Math.floor(x0 - 1), Math.floor(z0 - 1), Math.ceil(x1 + 1), Math.ceil(z1 + 1)); if (mark) for (let i = Math.floor(x0) - 1; i <= x1 + 1; i++) for (let k = Math.floor(z0) - 1; k <= z1 + 1; k++) this.cut.add(ck(i, k)); this.rev++;
      if (this.fangs.length) this.fangs = this.fangs.filter((q) => { const y = q.y + (q.up ? -0.25 : 0.25); return this.sd(q.x, y, q.z) < 0.25; }); }
    return Math.abs(sum) * STEP ** 3;
  }
  ball(x, y, z, r, add = true, mark = true) { return this.shape(x - r, y - r, z - r, x + r, y + r, z + r, (a, b, c) => r - hyp(a - x, b - y, c - z) + 0.10 * noise(a * 0.9, b * 0.9, c * 0.9), add, mark); }
  // Кусок хода: ровный пол на высоте y, свод на высоте tall
  hall(x, y, z, r, tall = 2.1) { const m = y + tall - r; return this.shape(x - r, y, z - r, x + r, y + tall, z + r, (a, b, c) => { const n = 0.09 * noise(a * 0.9, b * 0.9, c * 0.9); return Math.min(r - hyp(a - x, Math.max(0, b - m), c - z) + n, b - y); }); }
  // Этажи столбика заново; вода остаётся на своей высоте
  columns(i0, k0, i1, k1) {
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const K = ck(i, k), old = this.cols.get(K), out = [], x = i + 0.5, z = k + 0.5, ys = this.tall.get((x / STEP >> 4) * 4096 + (z / STEP >> 4));
      if (ys) { ys.sort((a, b) => a - b); let was = -1, wasY = 0, f = null; const put = (y, d) => { if (d > 0 && was <= 0) f = y - STEP * d / (d - was); else if (d <= 0 && was > 0 && f !== null) { const c = wasY + STEP * was / (was - d); if (c - f > 0.35) out.push({ i, k, x, z, f, c, w: 0, n: 0, sky: 0, glow: 0, open: false, crack: 0 }); f = null; } was = d; wasY = y; };
        let last = null; for (const cy of ys) { if (last !== null && cy !== last + 1) { put((last + 1) * SPAN, -1); was = -1; } for (let j = 0; j < 16; j++) { const y = (cy * 16 + j) * STEP; put(y, this.sd(x, y, z)); } last = cy; } if (last !== null) put((last + 1) * SPAN, -1); }
      if (old) for (const o of old) { if (!(o.w > 0) && !o.wet && !o.crack) continue; let best = null, m = 0; for (const s of out) { const v = Math.min(s.c, o.c) - Math.max(s.f, o.f); if (v > m) { m = v; best = s; } } if (best) { best.w += Math.max(0, o.w); if(Math.abs(best.c-o.c)<.4) best.crack = Math.max(best.crack, o.crack); } }
      out.length ? this.cols.set(K, out) : this.cols.delete(K);
    }
  }
  at(x, y, z) { const L = this.cols.get(ck(Math.floor(x), Math.floor(z))); if (!L) return null; for (const s of L) if (y > s.f - 0.6 && y < s.c + 0.3) return s; return null; }
  // Ближайший столбик к точке, если сама точка в стенке
  near(x, y, z) { let s = this.at(x, y, z); if (s) return s; for (const [a, b] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) if ((s = this.at(x + a, y, z + b))) return s; return null; }
  // Рабочая часть: столбики не дальше R от человека и связи между ними. ground(x, z) высота земли сверху
  build(x, z, R, ground) {
    // Перестройка рабочей области не должна останавливать поток в прежних ходах.
    const currents = new Map();
    for (const link of this.links) if (link.q) {
      let row = currents.get(link.a);
      if (!row) currents.set(link.a, row = new Map());
      row.set(link.b, link.q);
    }
    const S = this.spans = [], Q = this.links = []; this.builtRev = this.rev; this.bx = x; this.bz = z;
    for (const L of this.cols.values()) { const a = L[0]; if (Math.abs(a.x - x) > R || Math.abs(a.z - z) > R) { for (const s of L) s.n = -1; continue; } for (const s of L) { s.n = S.length; s.links = 0; s.h = ground(s.x, s.z); s.open = s.c > s.h - 0.05; s.top = s.open ? Math.max(s.h, s.c) : s.c; S.push(s); } }
    for (const s of S) for (const [a, b] of [[1, 0], [0, 1]]) for (const t of this.cols.get(ck(s.i + a, s.k + b)) || []) { if (t.n < 0) continue; const lo = Math.max(s.f, t.f), hi = Math.min(s.top, t.top); if (hi - lo > 0.12) { Q.push({ a: s, b: t, lo, hi, q: currents.get(s)?.get(t) ?? 0 }); s.links++; t.links++; } }
    this.light(); this.ventilate(); return S.length;
  }
  // Свет неба затекает из проёмов, свет факелов расходится по ходам, а не сквозь породу
  light() {
    const S = this.spans, near = S.map(() => []); for (const l of this.links) { near[l.a.n].push(l.b, l); near[l.b.n].push(l.a, l); }
    this.near_ = near; const flow = (src, field, step) => { let Q = src; while (Q.length) { const next = []; for (const s of Q) { const N = near[s.n]; for (let i = 0; i < N.length; i += 2) { const t = N[i], v = step(s, t, N[i + 1]); if (v > t[field] + 0.01) { t[field] = v; next.push(t); } } } Q = next; } };
    for (const s of S) { s.sky = s.open ? 1 : 0; s.glow = 0; }
    flow(S.filter((s) => s.open), 'sky', (s, t, l) => s.sky * (s.open ? this.shaft(s, Math.min(l.hi, l.lo + 1.5)) : 1) * 0.89);
    const T = []; for (const p of this.props) if (p.kind === 'torch' && !this.doused(p)) { const s = this.near(p.x, p.y, p.z); if (s && s.n >= 0) { s.glow = 1; T.push(s); } } flow(T, 'glow', (s) => s.glow - 1 / TORCH);
  }
  doused(p) {
    const s = this.near(p.x, p.y, p.z);
    return !!s && s.w > 0 && this.level(s) >= p.y + 0.32;
  }
  // Воздух проходит только по незатопленным соединениям. Считаем при смене уровня, не каждый кадр.
  ventilate() {
    const queue = [];
    for (const s of this.spans) {
      s.vent = s.open && this.level(s) < s.top - 0.1 ? 1 : 0;
      if (s.vent) queue.push(s);
    }
    for (let i = 0; i < queue.length; i++) {
      const s = queue[i], links = this.near_[s.n];
      for (let j = 0; j < links.length; j += 2) {
        const t = links[j], link = links[j + 1];
        if (t.vent || link.hi - Math.max(this.level(s), this.level(t), link.lo) < 0.1) continue;
        t.vent = s.vent * 0.975;
        queue.push(t);
      }
    }
  }
  shaft(s, y) { return Math.exp(-Math.max(0, s.h - y - 1.5) / 7); }
  skyAt(x, y, z) { const s = this.near(x, y, z); return s ? s.sky * (s.open ? this.shaft(s, y) : 1) : 0; }
  // Вода: трубы между столбиками. env: outside(x, z) -> { h, d } земля и вода сверху, table(x, z) уровень грунтовых вод, soft(s) земля это или камень, give(x, z, м³)
  water(dt, env) {
    if (!(dt > 0) || !this.spans.length) return 0; let wet = 0; const n = Math.min(8, Math.ceil(dt / 0.025)), h = dt / n; for (const s of this.spans) { s.out = s.open ? env.outside(s.x, s.z) : null; s.table = env.table(s.x, s.z); s.soft = env.soft(s); s.seep=env.seep?.(s)??(s.soft?1:.1142857143); s.in_ = 0; }
    const head = (s) => { const r = s.top - s.f, w = s.w; return s.f + (w <= r || s.open ? w : r + (w - r) * 14); };
    for (let step = 0; step < n; step++) {
      for (const s of this.spans) {
        // Поток разгоняется постепенно. Соседние входы делят запас одной ячейки.
        const outside=s.out, level=s.f+s.w, top=outside ? outside.h+outside.d : -Infinity;
        if(outside && outside.d>.03 && level<top){
          const rate=1.7*Math.min(outside.d,top-level)**1.5;
          s.intake=rate+((s.intake||0)-rate)*Math.exp(-h/.65);
          const source=outside.source;
          const v=Math.min(s.intake*h,top-level,source?.left??Infinity);
          if(source)source.left-=v;
          s.w+=v; s.in_+=v;
        }else{
          s.intake=0;
          if(outside && level>top+.02){
            const v=Math.min(s.w,(level-top)*Math.min(1,2*h));
            s.w-=v; s.in_-=v;
          }
        }
        // В заполненном ходе учитываем тот же напор, что и при перетоке между этажами.
        const delta = s.table - head(s);
        if (delta > 0) s.w += h * (.0035*s.seep) * Math.min(1, delta);
        else if (delta < 0 && s.w > 0) s.w = Math.max(0, s.w - h * (s.soft ? 0.0004 : 0.00002) * Math.min(1, -delta));
      }
      for (const l of this.links) { const { a, b } = l; if (a.w <= 0.002 && b.w <= 0.002) { l.q = 0; continue; } const A = head(a), B = head(b), up = A > B ? a : b, H = Math.max(A, B), depth = clamp(Math.min(H, up.f + up.w) - l.lo, 0, l.hi - l.lo); if (depth <= 0) { l.q = 0; continue; }
        const full = !a.open && a.w > a.top - a.f || !b.open && b.w > b.top - b.f; /* в залитом ходе трение сильнее: без него столбы воды качались бы вечно */ l.q = l.q * (1 - (full ? 9 : 0.9) * h) + h * G * depth * (up === a ? 1 : -1) * (H - Math.max(up === a ? B : A, l.lo)); const lim = depth * 7; l.q = clamp(l.q, -lim, lim);
        let v = l.q * h; v = v > 0 ? Math.min(v, a.w * 0.24) : -Math.min(-v, b.w * 0.24); a.w -= v; b.w += v; }
    }
    for (const s of this.spans) { if (s.in_) env.give(s.x, s.z, -s.in_, s.out?.source); s.vx = s.vz = 0; if (s.w > 0.02) wet++; }
    for (const l of this.links) if (l.q) { const v = l.q / Math.max(0.15, Math.min(l.a.w + l.b.w, 2) / 2), f = l.b.i > l.a.i ? 'vx' : 'vz'; l.a[f] += v / 2; l.b[f] += v / 2; }
    return this.wet = wet;
  }
  level(s) { return s.f + (s.open ? s.w : Math.min(s.w, (s.top ?? s.c) - s.f)); }
  volume() { let v = 0; for (const L of this.cols.values()) for (const s of L) v += s.w; return v; }
  // Насколько далеко потолок от опоры. Опора это стена, уступ свода ниже на 0.7 м или крепь
  reach() {
    const S = this.spans; for (const s of S) { s.arm = 99; if (s.open) continue; let side = 0; const N = this.near_[s.n]; for (let i = 0; i < N.length; i += 2) { const t = N[i]; if (!t.open && t.c > s.c - 0.7) side++; else if (t.open) side++; } if (side < 4) s.arm = 0.5; for (const p of this.props) if (p.kind === 'post' && Math.abs(p.y1 - s.c) < 1.2 && hyp(p.x - s.x, p.z - s.z) < PROP) s.arm = 0; }
    let Q = S.filter((s) => s.arm < 9); while (Q.length) { const next = []; for (const s of Q) { const N = this.near_[s.n]; for (let i = 0; i < N.length; i += 2) { const t = N[i]; if (!t.open && s.arm + 1 < t.arm) { t.arm = s.arm + 1; next.push(t); } } } Q = next; }
  }
  // Нетронутые своды проверяем только при подмыве или новой нагрузке сверху.
  strain(dt, soft, dice = Math.random, geology = null) {
    // Вода и нагрузка меняются каждый шаг, расстояния до опор — только при перестройке.
    if (this.supportGrid !== this.spans || this.supportRev !== this.propRev) {
      this.reach();
      this.supportGrid = this.spans;
      this.supportRev = this.propRev;
    }
    let worst = null, warn = null;
    for (const s of this.spans) {
      if (s.open) continue;
      const cut = this.cut.has(ck(s.i, s.k)), earth = soft(s);
      const rock = geology?.(s), load = rock?.load || 0;
      const flow = Math.hypot(s.vx || 0, s.vz || 0);
      const wash = s.w > 0.25 ? clamp((flow - 0.35) / 2, 0, 1) : 0;
      const thin = s.h - s.c < 3;
      if (!cut && !(thin && (wash > 0 || load > 0))) {
        s.crack = Math.max(0, s.crack - dt);
        continue;
      }
      // У тонкого слоя меньше несущая способность. Стойка даёт arm=0.
      const sand = earth && rock?.sand;
      const cover = earth ? clamp((s.h-s.c)/1.25,.58,1) : 1;
      const span = earth ? (rock?.looseSpan ?? (sand ? 1.15 : SOFT))*cover : rock?.span ?? HARD;
      const lim = span * (s.w > 0.5 && earth ? 0.8 : 1) / (1 + load + wash * (earth ? 0.55 : 0.25));
      const over = s.arm - lim;
      if (over <= 0) { s.crack = Math.max(0, s.crack - dt); continue; }
      s.crack += dt * (sand ? 1.25 : 1) * (0.6 + 0.8 * dice()) * Math.min(2.5, 0.8 + over);
      if (!warn || s.crack > warn.crack) warn = s;
      if (s.crack > 6 && (!worst || s.arm > worst.arm)) worst = s;
    }
    return worst ? { fall: worst } : warn ? { warn } : null;
  }
  // Кусок свода падает: сверху пустота, на полу куча, порода никуда не девается
  fall(s, h = Infinity) {
    const { x, z, c, f } = s, r = 1.5; s.crack = 0; const v = this.shape(x - r, c - 0.6, z - r, x + r, c + 0.9, z + r, (a, b, e) => 1 - hyp((a - x) / r, (b - c + 0.3) / 1.15, (e - z) / r) + 0.12 * noise(a, b, e));
    const R = 1.7, H = clamp(1.25 * v / (Math.PI * R * R * 0.5), 0.15, 1.3); this.shape(x - R, f - 0.4, z - R, x + R, f + H, z + R, (a, b, e) => (H * (1 - ((a - x) ** 2 + (e - z) ** 2) / (R * R)) - (b - f)) * 0.8, false);
    this.props = this.props.filter((p) => p.kind !== 'post' || hyp(p.x - x, p.z - z) > 1.0); this.propRev++; return { x, z, y: c, f: f + H, v, open: c + 0.75 > h };
  }
  // Луч до стенки. ground: земля сверху тоже преграда
  ray(o, d, max, ground) { let t = 0.05, p = 0; const F = (t) => { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; return Math.max(this.sd(x, y, z), y - ground(x, z)); }; if (F(t) <= 0) return null; while (t < max) { p = t; t += 0.1; if (F(t) > 0) continue; for (let i = 0; i < 6; i++) { const m = (p + t) / 2; F(m) > 0 ? p = m : t = m; } return { t, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }; } return null; }
  // Гладкая сетка куска (surface nets). null: стенок здесь нет
  mesh(K) {
    const cy = K % 64 - 16, cz = Math.floor(K / 64) % 1024 - 512, cx = Math.floor(K / 65536) - 512, n = 18, D = Mesh_, V = Vert_, P = [], I = []; let any = false, all = true;
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = this.raw(cx * 16 + i - 1, cy * 16 + j - 1, cz * 16 + k - 1); D[(k * n + j) * n + i] = v; if (v > 127) any = true; else all = false; } if (!any || all) return null;
    const at = (i, j, k) => D[(k * n + j) * n + i] / 127 - 1; V.fill(-1);
    for (let k = 0; k < 17; k++) for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) {
      let m = 0, x = 0, y = 0, z = 0, c = 0; const q = E_; for (let e = 0; e < 8; e++) { q[e] = at(i + (e & 1), j + (e >> 1 & 1), k + (e >> 2)); if (q[e] > 0) m |= 1 << e; } if (!m || m === 255) continue;
      for (const [a, b] of EDGES) if ((m >> a & 1) !== (m >> b & 1)) { const t = q[a] / (q[a] - q[b]); x += (a & 1) + t * ((b & 1) - (a & 1)); y += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2)); c++; }
      V[(k * 17 + j) * 17 + i] = P.length / 3; P.push((cx * 16 + i - 1 + x / c) * STEP, (cy * 16 + j - 1 + y / c) * STEP, (cz * 16 + k - 1 + z / c) * STEP);
    }
    const v = (i, j, k) => V[(k * 17 + j) * 17 + i], quad = (a, b, c, d, flip) => flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d);
    for (let k = 1; k < 17; k++) for (let j = 1; j < 17; j++) for (let i = 1; i < 17; i++) { const s = at(i, j, k) > 0;
      if (i < 17 && s !== at(i + 1, j, k) > 0) quad(v(i, j - 1, k - 1), v(i, j, k - 1), v(i, j, k), v(i, j - 1, k), s);
      if (s !== at(i, j + 1, k) > 0) quad(v(i - 1, j, k - 1), v(i - 1, j, k), v(i, j, k), v(i, j, k - 1), s);
      if (s !== at(i, j, k + 1) > 0) quad(v(i - 1, j - 1, k), v(i, j - 1, k), v(i, j, k), v(i - 1, j, k), s); }
    if (!I.length) return null; const N = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]], e = 0.35, a = this.sd(x + e, y, z) - this.sd(x - e, y, z), b = this.sd(x, y + e, z) - this.sd(x, y - e, z), c = this.sd(x, y, z + e) - this.sd(x, y, z - e), l = hyp(a, b, c) || 1; N[i] = a / l; N[i + 1] = b / l; N[i + 2] = c / l; }
    return { P: new Float32Array(P), N, I: new Uint16Array(I) };
  }
  // Отмена: куски общие, пока их не тронули
  snap() { this.own.clear(); return { chunks: new Map(this.chunks), tall: new Map([...this.tall].map(([k, v]) => [k, v.slice()])), cols: new Map([...this.cols].map(([k, L]) => [k, L.map((s) => ({ ...s }))])), cut: new Set(this.cut), props: this.props.map((p) => ({ ...p })), fangs: this.fangs.slice() }; }
  restore(q) { if (!q) return; for (const K of [...this.chunks.keys(), ...q.chunks.keys()]) if (this.chunks.get(K) !== q.chunks.get(K)) { const cy = K % 64, r = K - cy; for (const a of [-65536, 0, 65536]) for (const b of [-64, 0, 64]) for (const c of [-1, 0, 1]) this.dirty.add(r + a + b + cy + c); } Object.assign(this, q); this.own = new Set(); this.rev++; this.propRev++; }
  save() {
    if (this.packed?.chunks !== this.chunks || this.packed.rev !== this.rev) { const K = [...this.chunks.keys()], out = []; for (const k of K) { const c = this.chunks.get(k); for (let i = 0; i < 4096;) { let n = 1; while (n < 255 && i + n < 4096 && c[i + n] === c[i]) n++; out.push(n, c[i]); i += n; } } this.packed = { chunks: this.chunks, rev: this.rev, keys: Float64Array.from(K), data: Uint8Array.from(out) }; } // стены меняются редко, вода всегда
    const W = [], cracks = [];
    for (const L of this.cols.values()) for (const s of L) {
      if (s.w > 0) W.push(s.x,s.f,s.z,s.w);
      if (s.crack>0) cracks.push(s.x,s.c,s.z,s.crack);
    }
    return { v: 1, cracks:Float32Array.from(cracks), keys: this.packed.keys, data: this.packed.data, water: Float32Array.from(W), cut: Float64Array.from(this.cut), props: this.props.map((p) => ({ ...p })), fangs: this.fangs.map((q) => ({ ...q })), sites: this.sites };
  }
  load(s) {
    if (s?.v !== 1 || !s.keys || !s.data) return; let p = 0; for (const k of s.keys) { const c = new Uint8Array(4096); for (let i = 0; i < 4096 && p < s.data.length; p += 2) { c.fill(s.data[p + 1], i, i += s.data[p] || 4096); } this.chunks.set(k, c); const cy = k % 64 - 16, cz = Math.floor(k / 64) % 1024 - 512, cx = Math.floor(k / 65536) - 512, q = cx * 4096 + cz, l = this.tall.get(q); l ? l.push(cy) : this.tall.set(q, [cy]); this.dirty.add(k); }
    for (const q of this.tall.keys()) { const cz = ((q % 4096) + 6144) % 4096 - 2048, cx = Math.round((q - cz) / 4096); this.columns(cx * 8, cz * 8, cx * 8 + 7, cz * 8 + 7); }
    // at() допускает погрешность для ходьбы. В сохранении высота пола однозначно задаёт этаж.
    const W = s.water || [];
    for (let i = 0; i + 3 < W.length; i += 4) {
      const floors = this.cols.get(ck(Math.floor(W[i]), Math.floor(W[i + 2])));
      const t = floors?.find(q => Math.abs(q.f - W[i + 1]) < 0.001) ?? this.at(W[i], W[i + 1] + 0.05, W[i + 2]);
      if (t && Number.isFinite(W[i + 3])) t.w += Math.max(0, W[i + 3]);
    }
    const cracks=s.cracks||[];
    for(let i=0;i+3<cracks.length;i+=4){
      const col=this.cols.get(ck(Math.floor(cracks[i]),Math.floor(cracks[i+2])));
      const roof=col?.find(q=>Math.abs(q.c-cracks[i+1])<.001);
      if(roof && Number.isFinite(cracks[i+3]))roof.crack=Math.max(0,cracks[i+3]);
    }
    this.cut = new Set(s.cut || []); this.props = (s.props || []).slice(); this.fangs = (s.fangs || []).slice(); this.sites = s.sites || []; this.rev++; this.propRev++;
  }
}
const Mesh_ = new Uint8Array(18 ** 3), Vert_ = new Int32Array(17 ** 3), E_ = new Float32Array(8), EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

// Кирка: какой кусок вырубит удар. o глаза, feet высота ног, p куда попали. Ход держит пол вровень с ногами, вверх и вниз идёт пандусом
export function bite(cave, o, d, feet, p, hard, strong, surface=false) {
  // Грани скола ориентированы по направлению удара. Неровности привязаны
  // к породе, поэтому повторный удар не меняет уже открывшиеся стенки.
  const shaft = Math.abs(d.y) > .82 || d.y<-.65 && p.y<feet-.25, flat = hyp(d.x,d.z);
  const dx = flat > .01 ? d.x/flat : 1, dz = flat > .01 ? d.z/flat : 0;
  const tilt = d.y/Math.max(.01,flat);
  const slope = Math.abs(tilt)<.35 ? 0 : clamp(tilt*.75,-.6,.6);
  const reach = strong ? 1.12 : hard ? .91 : .99;
  // Начинаем с неглубокой зарубки, чтобы первый удар не уводил забой за пределы руки.
  if(surface && d.y<-.35){
    return cave.shape(p.x-1,p.y-1,p.z-1,p.x+1,p.y+1,p.z+1,(x,y,z)=>{
      const u=(x-p.x)*dx+(z-p.z)*dz, v=(z-p.z)*dx-(x-p.x)*dz;
      const h=y-p.y, chip=.14*noise(x*2.4,y*2,z*2.4);
      const edge=Math.min(.59-Math.abs(v+.19*u),.74-Math.abs(u),.78-.65*Math.abs(u)-.74*Math.abs(v));
      return Math.min(edge+.26*Math.min(0,h),h+.58-.24*u,.82-h)+chip;
    });
  }
  const base = shaft ? p.y+d.y*.25 : feet+slope*hyp(p.x-o.x,p.z-o.z);
  return cave.shape(p.x-1.8,base-1.7,p.z-1.8,p.x+1.8,base+3.2,p.z+1.8,(x,y,z)=>{
    const a=x-p.x,b=z-p.z;
    const u=a*dx+b*dz, v=b*dx-a*dz;
    const seam=.19*noise(x*1.45,y*.9,z*1.45)+.075*noise(x*3,y*3,z*3);
    const h=y-base;
    if(shaft){
      const w=Math.abs(v+.12*h), l=Math.abs(u-.14*d.y);
      return Math.min(.79-w,.88-l,1.32-.82*w-.84*l,reach-Math.abs(h),
        1.28-.68*Math.abs(h)-.65*w-.33*l)+seam;
    }
    const up=h-slope*u, side=Math.abs(v+.10*(up-1));
    const wall=Math.min(.85-side,reach+.17-u,.99+u,1.40-.75*side-.77*Math.abs(u));
    return Math.min(up, Math.min(wall,2.23-up,2.56-up-.76*side)+seam);
  });
}

// Природные пещеры: вход в склоне, извилистый ход, залы, иногда озеро. env: ground(x, z), soil(x, z) толщина рыхлого слоя, dry(x, z), free(x, z) нет ли тут деревьев и построек, half
export function grow(...a) { const g = growing(...a); let r; while (!(r = g.next()).done); return r.value; }
// То же по одной пещере за раз, чтобы загрузка не замирала
export function* growing(cave, seed, env, want = 12) {
  let s = (seed ^ 0x5bd1e995) >>> 0; const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), H = env.ground, half = env.half; let made = 0;
  for (let t = 0; t < 9000 && made < want; t++) {
    const x = (R() * 2 - 1) * half, z = (R() * 2 - 1) * half, y = H(x, z), a0 = R() * 6.283; if (y < 7 || y > 120 || !env.dry(x, z)) continue; const gx = (H(x + 6, z) - H(x - 6, z)) / 12, gz = (H(x, z + 6) - H(x, z - 6)) / 12, g = hyp(gx, gz); if (g < 0.32 || g > 2) continue;
    const dx = gx / g, dz = gz / g; if (H(x + dx * 14, z + dz * 14) < y + 5 || H(x + dx * 32, z + dz * 32) < y + 8 || H(x - dx * 6, z - dz * 6) < 3) continue; if (cave.sites.some((q) => hyp(q.x - x, q.z - z) < 260)) continue; let ok = true; for (let i = -2; i <= 5 && ok; i++) for (let j = -1; j <= 1; j++) { const X = x + dx * i * 1.6 - dz * j * 2, Z = z + dz * i * 1.6 + dx * j * 2; if (!env.free(X, Z) || !env.dry(X, Z)) { ok = false; break; } } if (!ok) continue;
    const ops = [], dig = (...q) => ops.push(q), real = (x, y, z, r, tall) => cave.shape(x - r - 1, y - 0.5, z - r - 1, x + r + 1, y + tall + 1, z + r + 1, (a, b, c) => { const far = r - Math.max(Math.abs(a - x), Math.abs(c - z)); if (far < -1.7 || b < y - 1.3 || b > y + tall + 1.8 || (a - x) ** 2 + (c - z) ** 2 > (r + 1.65) ** 2) return -1; const n = 0.42 * noise(a * 0.42, b * 0.42, c * 0.42) + 0.16 * noise(a * 1.3, b * 1.3, c * 1.3), m = y + tall - r, e = (b - Math.max(m, y)) / Math.max(1, tall / r); // В залах слоистые уступы выступают из боковых стен. Проходы
      // остаются свободными, пол и столкновения используют то же поле.
      let rim=0, shelf=0;
      if(r>3){
        const t=Math.hypot(a-x,c-z)/r;
        const fold=noise(a*.39,1,c*.39);
        const edge=clamp((t-.52)*2.35,0,1);
        rim=edge*(.29*Math.sin(b*4.1+fold*3)+.43*fold+.14*Math.sin(b*8.6+a*.45));
        shelf=edge*edge*(.36+.27*fold+.13*Math.sin(a*2+c*1.5));
      }
      return Math.min(r+n+rim-hyp(a-x,Math.max(0,e),c-z),b-y-shelf-.12*noise(a*.7,3,c*.7)); }, true, false);
    const path = [], halls = []; let px = x - dx * 1.5, pz = z - dz * 1.5, py = y - 0.35, h = Math.atan2(dz, dx), bend = 0, len = 45 + R() * 75; const next = 18 + R() * 12;
    let grand=false;
    const walk = (px, py, pz, h, len, base, side) => { let hall = side ? 9 + R() * 8 : next; for (let i = 0; i < len; i++) {
      const cover = H(px, pz) - py; if (i > 7 && cover < 3.4 + Math.min(2.2, (i - 8) * 0.2) || py < -14) break; const mouth = !side && i < 6; bend = clamp(bend + (R() - 0.5) * 0.16, -0.11, 0.11); if (cover < 13 && !mouth) { const e = 7, l = H(px + Math.cos(h - 0.6) * e, pz + Math.sin(h - 0.6) * e), r = H(px + Math.cos(h + 0.6) * e, pz + Math.sin(h + 0.6) * e); bend = clamp(bend + (r > l ? 0.09 : -0.09), -0.13, 0.13); } /* держимся вглубь горы */ if (!mouth) h += bend; const fall = mouth ? 0.02 : -0.10 - 0.16 * R() * (i > 14 ? 1.6 : 1); px += Math.cos(h); pz += Math.sin(h); py += fall;
      if (!env.dry(px, pz) && H(px, pz) - py < 9) break; // Ширина трещины и высота свода меняются независимо.
      // Дополнительная полость у одной стены сохраняет центральный проход.
      const phase=x*.47+z*.31, swell=.5+.5*Math.sin(phase+i*.38);
      const r=Math.max(1.18,base*(.78+.22*R()+.48*swell));
      const tall=Math.max(2.45,2.8+.76*Math.cos(phase-i*.29)+.36*swell);
      dig(px,py,pz,r,tall);
      const pocket=.5+.5*Math.cos(phase*.7+i*.31);
      if(pocket>.45 && (mouth || cover>5)){
        const offset=(.6+1.25*pocket)*(Math.sin(phase*.7+i*.155)>0?1:-1);
        dig(px-Math.sin(h)*offset,py+.24,pz+Math.cos(h)*offset,
          1.05+.65*pocket,1.6+1.3*pocket);
      } path.push({ x: px, y: py, z: pz, r });
      if (i > hall && H(px, pz) - py > 11) { hall = i + 24 + R() * 20; let q = 3.4 + R() * 2.2, height=3.6+R()*2.2;
        // Один просторный зал на основном пути. Проверяем толщину кровли
        // по всей площади, чтобы не срезать склон и дно водоёма.
        if(!side&&!grand&&cover>16){
          const radius=8.5+3.5*(q-3.4)/2.2;
          let roof=cover;
          for(let a=-Math.ceil(radius);a<=radius;a+=2)
            for(let b=-Math.ceil(radius);b<=radius;b+=2)
              if(a*a+b*b<=(radius+1)**2)roof=Math.min(roof,H(px+a,pz+b)-py);
          if(roof>radius+4){
            q=radius;height=Math.min(roof-3,radius+1.5);grand=true;
            // Слепой вертикальный ствол у боковой стены.
            const ax=px-Math.sin(h)*q*.66,az=pz+Math.cos(h)*q*.66;
            dig(ax,py-6,az,2.1,8);
          }
        }
        dig(px, py - 0.5, pz, q, height); halls.push({ x: px, y: py - 0.5, z: pz, r: q }); if (!side && R() < 0.75) walk(px, py - 0.2, pz, h + (R() < 0.5 ? 1 : -1) * (0.9 + R() * 0.7), 16 + R() * 26, 1.25, true); }
    } return [px, py, pz]; };
    walk(px, py, pz, h, len, 1.45, false); if (path.length < 38) continue; cave.lazy = true; let A = 1e9, B = -1e9, C = 1e9, D = -1e9; for (const q of ops) { real(...q); A = Math.min(A, q[0] - q[3]); B = Math.max(B, q[0] + q[3]); C = Math.min(C, q[2] - q[3]); D = Math.max(D, q[2] + q[3]); } cave.lazy = false; cave.columns(Math.floor(A - 2), Math.floor(C - 2), Math.ceil(B + 2), Math.ceil(D + 2)); const low = halls.length ? halls.reduce((a, b) => b.y < a.y ? b : a) : null;
    if (low && low.y > 1 && R() < 0.7) { const Y = low.y - 1.5; real(low.x, Y, low.z, low.r * 0.72, 2.4); for (let i = Math.floor(low.x - low.r); i <= low.x + low.r; i++) for (let k = Math.floor(low.z - low.r); k <= low.z + low.r; k++) for (const c of cave.cols.get(ck(i, k)) || []) if (c.f < low.y - 0.3 && c.f > Y - 1) { c.w = low.y - 0.25 - c.f; } }
    for (const q of [...path.filter((_, i) => i > 9), ...halls, ...halls, ...halls, ...halls]) for (let n = 0; n < 2; n++) { if (R() < 0.35) continue; const a = R() * 6.283, d = R() * q.r * 0.85, X = q.x + Math.cos(a) * d, Z = q.z + Math.sin(a) * d, c = cave.at(X, q.y + 1.2, Z); if (!c || c.c - c.f < 1.9) continue; const room = c.c - c.f, l = Math.min(room * 0.30, 0.3 + 1.1 * R() ** 2), up = R() < 0.32 && d > 0.9; if (!up && room - l < 1.95 && d < q.r * 0.45) continue; cave.fangs.push({ x: X, y: up ? c.f : c.c, z: Z, l, r: 0.07 + 0.15 * l, up }); }
    cave.sites.push({ x, y, z, dx, dz, len: path.length }); made++; yield made;
  }
  cave.rev++; return made;
}
