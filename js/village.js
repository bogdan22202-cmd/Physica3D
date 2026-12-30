// Посёлок в «Выживании»: жители, запасы и летопись года. Числа без картинки, поэтому проверяется в node.
// Цель: трое жителей и больше должны пережить полный год (четыре сезона), паводок, сель и цунами.
export const MAX_FOLK = 8, TOWN = 3, EAT = 340, LOG = 300, HEARTH = 3; // сколько жителей; с какого числа это посёлок; секунд на порцию; секунд горит доска в очаге; досок на очаг
export const NEED = ['winter', 'flood', 'mud', 'wave'], MARK = { winter: 'Зима', flood: 'Паводок', mud: 'Сель', wave: 'Цунами' };
const NAMES = ['Айно', 'Борис', 'Вера', 'Гриша', 'Дана', 'Егор', 'Женя', 'Зоя', 'Илья', 'Кира', 'Лев', 'Майя', 'Нина', 'Олег', 'Паша', 'Рада', 'Саша', 'Тим', 'Уля', 'Федя', 'Юна', 'Яна'];
const GROW = { summer: 0.8, autumn: 0.95, thaw: 0.5, winter: 0.12 }; // еды за один поход
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
const turn = (a, b, k) => { let d = (b - a) % 6.28319; if (d > Math.PI) d -= 6.28319; if (d < -Math.PI) d += 6.28319; return a + clamp(d, -k, k); };
export const places = (n) => clamp(Math.floor(n / 4), 1, 4); // мест в доме: одно на четыре клетки пола
export class Village {
  constructor(old, rand = Math.random) {
    const o = old && typeof old === 'object' ? old : {}; this.rand = rand; this.food = clamp(num(o.food), 0, 999); this.wood = clamp(num(o.wood), 0, 999); this.next = num(o.next, 40); this.lost = num(o.lost); this.won = num(o.won); this.passed = num(o.passed); this.season = o.season || ''; this.marks = { ...(o.marks || {}) }; this.id = num(o.id);
    this.folk = Array.isArray(o.folk) ? o.folk.slice(0, MAX_FOLK).filter((p) => p && Number.isFinite(p.x + p.z)).map((p) => this.make(p)) : [];
  }
  make(p) { return { id: p.id, name: p.name, look: num(p.look), hp: clamp(num(p.hp, 100), 1, 100), meal: num(p.meal, EAT), home: p.home || null, x: p.x, z: p.z, yaw: num(p.yaw), v: 0, phase: 0, state: 'rest', t: 2, path: [], job: '', away: num(p.away), inside: !!p.inside, slow: 0 }; }
  save() { const r = (v) => Math.round(v * 100) / 100; return { food: r(this.food), wood: r(this.wood), next: r(this.next), lost: this.lost, won: this.won, passed: this.passed, season: this.season, marks: this.marks, id: this.id, folk: this.folk.map((p) => ({ id: p.id, name: p.name, look: p.look, hp: r(p.hp), meal: r(p.meal), home: p.home, x: r(p.x), z: r(p.z), yaw: r(p.yaw), away: r(p.away), inside: p.inside })) }; }
  get town() { return this.folk.length >= TOWN; }
  get center() { const n = this.folk.length; if (!n) return null; let x = 0, z = 0, k = 0; for (const p of this.folk) if (p.home) { x += p.home.x; z += p.home.z; k++; } return k ? { x: x / k, z: z / k } : { x: this.folk[0].x, z: this.folk[0].z }; }
  homeOf(p, homes) { return p.home && homes.find((h) => Math.hypot(h.x - p.home.x, h.z - p.home.z) < 2.5 && Math.abs(h.y - p.home.y) < 1.5) || null; }
  free(homes, dry = true) { return homes.find((h) => (!dry || !(h.wet > 0.15)) && this.folk.filter((p) => this.homeOf(p, homes) === h).length < h.cap); }
  // Событие беды пережито: отмечаем, если посёлок уцелел
  survive(kind, how = 1) { if (!this.town || this.marks[kind]) return false; this.marks[kind] = how; return true; }
  get left() { return NEED.filter((k) => !this.marks[k]); }
  // Сезон сменился. Год идёт только у посёлка, четыре смены подряд составляют год
  turnSeason(name, E) {
    const was = this.season; this.season = name; if (!was || was === name) return; if (!this.town) { this.passed = 0; this.marks = {}; return; }
    this.passed++; if (was === 'winter' && this.survive('winter')) E.push({ k: 'mark', what: 'winter' });
  }
  // env: { homes, season, cold, air, hour, danger: беда рядом или предупреждение, list, dead(p) => {why, n} урон }
  step(dt, W, env) {
    const E = [], H = env.homes, night = env.hour < 6 || env.hour > 20.5; this.turnSeason(env.season, E); if (this.town && this.passed >= 4 && !this.left.length) { this.won++; this.passed = 0; this.marks = {}; E.push({ k: 'won' }); }
    // новые жители приходят в сухой дом с крышей, если есть место и посёлку хватает еды
    if (!env.danger && (this.next -= dt) < 0) { this.next = 25; const h = this.free(H); if (h && this.folk.length < MAX_FOLK && (this.folk.length < 2 || this.food >= this.folk.length * 0.7) && !(env.cold && !h.hearth && this.folk.length)) { const p = this.come(h, W); if (p) { this.next = 150 + 120 * this.rand(); E.push({ k: 'come', p, town: this.folk.length === TOWN }); if (this.folk.length === TOWN) { this.passed = 0; this.marks = {}; } } } }
    // очаг: в холод жители топят, а если его нет, складывают сами
    for (const h of H) { const own = this.folk.some((p) => this.homeOf(p, H) === h); if (!own || env.air > 9 || h.wet > 0.1) continue; if (h.hearth) { if (h.fuel < 90 && this.wood >= 1) { this.wood--; E.push({ k: 'fuel', h, sec: LOG }); h.fuel += LOG; } } else if (this.wood >= HEARTH && !h.asked) { h.asked = true; this.wood -= HEARTH; E.push({ k: 'hearth', h }); } }
    for (const p of [...this.folk]) {
      const h = this.homeOf(p, H); if (!h) { const g = this.free(H); if (g) { p.home = { x: g.x, z: g.z, y: g.y }; p.away = 0; p.path = []; } else { p.home = p.home && H.length ? null : p.home; p.inside = false; if ((p.away += dt) > 1200) { this.drop(p); E.push({ k: 'gone', p }); continue; } } } else p.away = 0;
      if ((p.meal -= dt) < 0) { if (this.food >= 1) { this.food--; p.meal = EAT; } else p.meal = 0; }
      const warm = p.inside && h && h.hearth, chill = env.air < 3 && !warm ? (p.inside ? 1.8 : night ? 5 : 1.2) : 0; // холод, процентов в минуту
      let harm = (p.meal <= 0 ? 4.5 : 0) + chill, why = chill > (p.meal <= 0 ? 4.5 : 0) ? 'cold' : 'hunger'; if (harm > 0) p.hp -= harm * dt / 60; else p.hp = Math.min(100, p.hp + 6 * dt / 60);
      const b = env.harm?.(p); if (b) { p.hp -= b.n * dt; why = b.why; } if (p.hp <= 0) { this.drop(p); this.lost++; E.push({ k: 'died', p, why }); if (this.folk.length === TOWN - 1) { this.passed = 0; this.marks = {}; E.push({ k: 'fell' }); } continue; }
      this.act(p, h, dt, W, env, night, E);
    }
    return E;
  }
  drop(p) { this.folk.splice(this.folk.indexOf(p), 1); }
  come(h, W) { const free = NAMES.filter((n) => !this.folk.some((p) => p.name === n)), d = h.door || { x: h.x, z: h.z, nx: 1, nz: 0 }; let at = null; for (let i = 0; i < 12 && !at; i++) { const a = Math.atan2(d.nz, d.nx) + (this.rand() - 0.5) * 2.4, r = 38 - i * 2, x = h.x + r * Math.cos(a), z = h.z + r * Math.sin(a); if (W.y(x, z) > 0.8 && !W.wet(x, z)) at = { x, z }; } if (!at) return null; const p = this.make({ id: ++this.id, name: free[Math.floor(this.rand() * free.length)], look: Math.floor(this.rand() * 6), ...at, home: { x: h.x, z: h.z, y: h.y } }); this.folk.push(p); this.go(p, h, 'home'); return p; }
  // Путь домой ведёт через дверь
  go(p, h, to) { const d = h?.door, out = d && { x: d.x + d.nx * 1.3, z: d.z + d.nz * 1.3 }, a = p.id * 2.4, r = Math.min(1.1, h ? Math.sqrt(h.area) * 0.28 : 0); if (to === 'home') { p.path = p.inside ? [] : [out, d && { x: d.x - d.nx * 0.8, z: d.z - d.nz * 0.8, in: true }].filter(Boolean); p.path.push({ x: h.x + r * Math.cos(a), z: h.z + r * Math.sin(a), in: true }); p.state = 'home'; } else { p.path = p.inside && d ? [{ x: d.x - d.nx * 0.8, z: d.z - d.nz * 0.8, in: true }, out] : []; p.path.push(to); } p.stuck = 0; }
  spot(p, h, W) { for (let i = 0; i < 14; i++) { const a = this.rand() * 6.283, r = 14 + 46 * this.rand(), x = h.x + r * Math.cos(a), z = h.z + r * Math.sin(a), m = { x: (x + h.x) / 2, z: (z + h.z) / 2 }; if (W.y(x, z) > 0.9 && !W.wet(x, z) && !W.wet(m.x, m.z) && Math.abs(W.y(x, z) - W.y(h.x, h.z)) < 14 && W.steep(x, z) < 0.6) return { x, z }; } return null; }
  high(p, W, list) { const hot = list?.find((d) => d.hot || String(d.id).startsWith('mud')); let best = null, top = -1e9; for (const R of [40, 90, 160, 240]) for (let i = 0; i < 12; i++) { const a = i * 0.5236, x = p.x + R * Math.cos(a), z = p.z + R * Math.sin(a), y = W.y(x, z); if (y < 1 || W.wet(x, z) || W.wet((x + p.x) / 2, (z + p.z) / 2) || W.steep(x, z) > 0.9) continue; const s = hot ? Math.min(220, Math.hypot(x - hot.x, z - hot.z)) - R * 0.2 : Math.min(y, 70) * 5 - R * 0.35; if (s > top) { top = s; best = { x, z }; } } return best; }
  act(p, h, dt, W, env, night, E) {
    p.t -= dt;
    if (env.danger) { // услышали беду: бегут наверх. Кто-то медлит, пока не увидит воду
      if (p.state !== 'flee') { if (p.wait === undefined) p.wait = this.rand() < 0.2 ? 25 : 1 + 4 * this.rand(); if ((p.wait -= dt) < 0 || env.danger.now) { p.state = 'flee'; p.path = []; p.t = 0; } }
      if (p.state === 'flee' && !p.path.length && p.t < 0) { const g = this.high(p, W, env.list); p.t = 6; if (g && (W.y(g.x, g.z) > W.y(p.x, p.z) + 1.5 || env.danger.hot)) this.go(p, h, g), p.state = 'flee'; }
    } else { p.wait = undefined; if (p.state === 'flee') { p.state = 'rest'; p.path = []; p.t = 4 + 6 * this.rand(); }
      if (!p.path.length) {
        if (p.state === 'home') { if (p.job) { this[p.job] += p.job === 'food' ? GROW[env.season] || 0.5 : 0.95; p.job = ''; } p.state = 'rest'; p.t = 8 + 10 * this.rand(); }
        else if (p.state === 'go') { p.state = 'work'; p.t = 18 + 12 * this.rand(); }
        else if (p.state === 'work' && p.t < 0) { if (h) this.go(p, h, 'home'); else p.state = 'rest'; }
        else if (p.state === 'rest' && p.t < 0) { p.t = 6; if (h && !p.inside && (night || env.bad)) this.go(p, h, 'home'); else if (!night && !env.bad && p.hp > 25) { const base = h || p, g = this.spot(p, base, W); if (g) { const n = this.folk.length || 1, cold = env.season === 'autumn' || env.cold; p.job = this.wood < n * (cold ? 7 : 2) && (this.food > n * 1.2 || env.season === 'winter' && this.rand() < 0.8) && this.wood / (cold ? 6 : 2) < this.food ? 'wood' : 'food'; this.go(p, h, g); p.state = 'go'; if (!h) p.job = ''; } } }
      } }
    this.walk(p, h, dt, W, env);
  }
  walk(p, h, dt, W, env) {
    const g = p.path[0]; let want = 0, yaw = p.yaw; if (g) { const dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz); if (d < (p.path.length > 1 ? 0.3 : 0.55)) { p.inside = !!g.in; p.path.shift(); p.stuck = 0; } else { want = p.state === 'flee' ? 4.6 : p.hp < 40 ? 0.8 : 1.35; if (p.path.length === 1 && d < 1.5) want *= 0.6; yaw = Math.atan2(-dx, -dz); const strict = p.inside || g.in; if (!strict) { // чужие и свои стены обходим
          for (const q of env.homes) { const R = Math.sqrt(q.area) * 0.72 + 0.7, x = q.x - p.x, z = q.z - p.z, l = Math.hypot(x, z); if (Math.hypot(q.x - g.x, q.z - g.z) < R + 0.2 && d < 2.2 || l > R + 1.5) continue; const f = (x * dx + z * dz) / d; if (f > 0 && Math.abs(x * dz - z * dx) / d < R) { const s = x * dz - z * dx > 0 ? -1 : 1; yaw = Math.atan2(-x, -z) + s * (l < R ? 1.9 : 1.45); } }
          for (const s of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) { const t = yaw + s, x = p.x - Math.sin(t) * 2, z = p.z - Math.cos(t) * 2; if (!W.wet(x, z) || W.wet(p.x, p.z)) { yaw = t; break; } } } if ((p.stuck += dt) > 100) { p.path = []; p.stuck = 0; if (h) { p.x = h.x; p.z = h.z; p.inside = true; } } } }
    p.v += clamp(want - p.v, -dt * 6, dt * 4); if (p.v < 0.02) p.v = 0; p.yaw = turn(p.yaw, yaw, dt * 7); const l = g ? Math.min(p.v * dt, Math.hypot(g.x - p.x, g.z - p.z)) : p.v * dt; if (g || p.v > 0) { p.x -= Math.sin(p.yaw) * l; p.z -= Math.cos(p.yaw) * l; } p.phase += dt * (p.v > 2.5 ? 9 : p.v * 5.2);
  }
  // Что происходит, одной-двумя строками для рюкзака
  text(homes) { const n = this.folk.length; if (!n) return homes.length ? 'Дом готов. Скоро кто-нибудь придёт жить.' : 'Построй дом: стены, дверь и крыша. Люди придут жить сами, и вместе нужно пережить год.'; const L = NEED.map((k) => `${this.marks[k] ? '✓' : '○'} ${MARK[k]}`).join('   '); return `Жителей: ${n}, мест: ${homes.reduce((s, h) => s + h.cap, 0)}. Еда ${Math.floor(this.food)}, дрова ${Math.floor(this.wood)}.` + (this.town ? `\nГод посёлка, сезонов прошло ${Math.min(4, this.passed)} из 4:\n${L}` : `\nНужно ${TOWN} жителя, чтобы начался год посёлка.`) + (this.won ? `\nПережито лет: ${this.won}` : ''); }
}
