// Погода: ветер, волны, тучи и дождь меняются вместе. Здесь только числа, рисуют и считают другие файлы.
import * as T from '../lib/three.min.js';
// wind: сила ветра, wave: высота волн, rain: пасмурно и дождь (0..1), next: что бывает потом
export const KINDS = {
  calm: { name: 'Штиль', wind: 0.22, wave: 0.7, rain: 0, next: ['clear', 'clear', 'windy'] },
  clear: { name: 'Ясно', wind: 0.75, wave: 2.2, rain: 0, next: ['windy', 'rain', 'calm', 'windy'] },
  windy: { name: 'Ветрено', wind: 1.35, wave: 3.7, rain: 0, next: ['clear', 'rain', 'storm', 'clear'] },
  rain: { name: 'Дождь', wind: 0.95, wave: 2.8, rain: 1, next: ['clear', 'storm', 'windy'] },
  storm: { name: 'Шторм', wind: 2.3, wave: 5.8, rain: 1, next: ['rain', 'windy'] },
};
// Дождевые тучи: круги на карте (x, z, радиус, сила). Их плывёт несколько, и дождь идёт только под ними
export const MAX_CELLS = 4;
export const CELLS = `uniform vec4 uCells[${MAX_CELLS}];
float rainAt(vec2 p){ float r=0.; for(int i=0;i<${MAX_CELLS};i++){ vec4 C=uCells[i]; if(C.w>0.) r=max(r,C.w*(1.-smoothstep(.72,1.,distance(p,C.xy)/C.z))); } return r; }
// сама туча шире дождя, края рваные (n: шум 0..1) и к краям она тоньше
float stormAt(vec2 p, float n){ float r=0.; for(int i=0;i<${MAX_CELLS};i++){ vec4 C=uCells[i]; if(C.w>0.) r=max(r,C.w*(1.-smoothstep(.70,2.1,distance(p,C.xy)/C.z+(n-.5)*1.9))); } return r; }
`;
const HOW = { rain: [3, 330, 560], storm: [4, 520, 900] }; // сколько туч и какого размера
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const advanceHour = (hour, seconds, dayMinutes) => (hour + seconds * 24 / (dayMinutes * 60)) % 24;
const ease = (a, b, k) => a + (b - a) * k;
export class Weather {
  constructor(mode = 'auto', kind = 'clear') {
    this.mode = mode; this.kind = mode === 'auto' ? kind : mode; this.t = Math.random() * 400; this.left = 100; this.angle = 0; this.vec = new T.Vector4(1, 0, 1, 0); this.offset = new T.Vector2(); this.gust = 1;
    const k = KINDS[this.kind]; this.wind = k.wind; this.wave = k.wave; this.wet = k.rain; this.cells = []; this.focus = { x: 0, z: 0 }; this.turn();
  }
  set(mode) { this.mode = mode; if (mode !== 'auto') this.kind = mode; this.left = 60; this.rush = 1; }
  turn() { const t = this.t; this.angle = 3.67 + 0.95 * Math.sin(t * 0.0105) + 0.45 * Math.sin(t * 0.027 + 1.3) + 0.12 * Math.sin(t * 0.09); this.vec.x = Math.cos(this.angle); this.vec.y = Math.sin(this.angle); }
  update(dt) {
    this.t += dt; if (this.mode === 'auto' && (this.left -= dt) < 0) { const n = KINDS[this.kind].next, was = this.kind; this.kind = n[Math.random() * n.length | 0]; const q = Math.random(), S = this.season; if (S === 'summer' && this.kind === 'rain' && was !== 'storm' && q < 0.6) this.kind = 'storm'; /* летом дождь чаще с грозой */ else if ((S === 'autumn' && q < 0.35 || S === 'winter' && q < 0.2) && was !== 'rain' && was !== 'storm') this.kind = 'rain'; this.left = 80 + Math.random() * 110; this.rush = 0; }
    const k = KINDS[this.kind], e = 1 - Math.exp(-dt / (this.rush ? 2.5 : 11)); this.wind = ease(this.wind, k.wind, e); this.wave = ease(this.wave, k.wave, e); this.wet = ease(this.wet, k.rain, e);
    this.turn(); this.gust = 1 + 0.22 * Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17 + 1); this.vec.z = this.wind * this.gust; this.vec.w += dt * (0.8 + 0.7 * this.wind); // фаза копится, поэтому раскачка не прыгает при смене силы
    const v = 5 + 6 * this.wind; this.offset.x += this.vec.x * v * dt; this.offset.y += this.vec.y * v * dt; this.drive(dt, v);
  }
  // Тучи плывут с ветром. Первая приходит туда, где человек, остальные проходят над островом
  drive(dt, v) {
    const how = HOW[this.kind], L = this.cells, D = this.vec, n = Math.hypot(D.x, D.y) || 1, wx = D.x / n, wz = D.y / n, sp = v * 0.55;
    for (const c of L) { c.x += wx * sp * dt; c.z += wz * sp * dt; c.t += dt; const past = (c.x - this.focus.x) * wx + (c.z - this.focus.z) * wz; c.on = !!how && c.t < 420 && past < 1900; c.k += ((c.on ? 1 : 0) - c.k) * (1 - Math.exp(-dt / (this.rush ? 3 : 9))); }
    for (let i = L.length; i--;) if (!L[i].on && L[i].k < 0.02) L.splice(i, 1); if (!how) return;
    const toMe = (c) => { const x = this.focus.x - c.x, z = this.focus.z - c.z; return c.on && x * wx + z * wz > -c.r * 0.6 && Math.abs(x * wz - z * wx) < c.r * 0.8; }; // накроет ли туча человека
    if (L.length >= how[0] && !L.some(toMe) && L.every((c) => c.on)) { let f = L[0]; for (const c of L) if (Math.hypot(c.x - this.focus.x, c.z - this.focus.z) > Math.hypot(f.x - this.focus.x, f.z - this.focus.z)) f = c; f.on = false; } // человек ушёл далеко: дальняя туча тает, новая придёт к нему
 const need = how[0] - L.filter((c) => c.on).length; if (need <= 0 || L.length >= MAX_CELLS) return;
    const r = how[1] + Math.random() * (how[2] - how[1]), near = !L.some(toMe), up = near ? r * (this.rush ? 0.5 : 1.25) : 500 + Math.random() * 1100, side = near ? (Math.random() - 0.5) * r * 0.5 : (Math.random() < 0.5 ? -1 : 1) * (r + 350 + Math.random() * 900);
    L.push({ x: this.focus.x - wx * up - wz * side, z: this.focus.z - wz * up + wx * side, r, k: 0, t: 0, on: true, lead: near });
  }
  // Дождь в точке: 0 сухо, 1 льёт
  at(x, z) { let m = 0; for (const c of this.cells) m = Math.max(m, c.k * (1 - step(0.72, 1, Math.hypot(x - c.x, z - c.z) / c.r))); return m; }
  put(list) { list.forEach((u, i) => { const c = this.cells[i]; c ? u.set(c.x, c.z, c.r, c.k) : u.set(0, 0, 1, 0); }); }
  // Ближайшая туча словами
  tell(x, z) { let b = null, d = 1e9; for (const c of this.cells) if (c.on) { const q = Math.hypot(c.x - x, c.z - z) - c.r * 0.86; if (q < d) { d = q; b = c; } } if (!b) return ''; if (d < 0) return 'Туча над тобой'; const a = ['на востоке', 'на юго-востоке', 'на юге', 'на юго-западе', 'на западе', 'на северо-западе', 'на севере', 'на северо-востоке'][((Math.round(Math.atan2(b.z - z, b.x - x) / (Math.PI / 4)) % 8) + 8) % 8]; return `Туча ${a}, ${Math.max(50, Math.round(d / 50) * 50)} м`; }
  get rain() { const x = Math.min(1, Math.max(0, (this.wet - 0.45) / 0.4)); return x * 0.0026 * (0.75 + 0.3 * this.wind); }
  // Куда дует: словами для меню
  get side() { const a = Math.atan2(-this.vec.x, this.vec.y); return ['северный', 'северо-восточный', 'восточный', 'юго-восточный', 'южный', 'юго-западный', 'западный', 'северо-западный'][((Math.round(-a / (Math.PI / 4)) % 8) + 8) % 8]; }
}
