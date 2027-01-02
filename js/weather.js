// Погода: ветер, волны, тучи и дождь меняются вместе. Здесь только числа, рисуют и считают другие файлы.
import * as T from '../lib/three.min.js';
// wind: сила ветра, wave: высота волн, rain: пасмурно и дождь (0..1), next: что бывает потом
export const KINDS = {
  calm: { name: 'Штиль', wind: 0.22, wave: 0.7, rain: 0, next: ['clear', 'clear', 'windy'] },
  clear: { name: 'Ясно', wind: 0.75, wave: 2.2, rain: 0, next: ['windy', 'calm', 'windy'] },
  windy: { name: 'Ветрено', wind: 1.35, wave: 3.7, rain: 0, next: ['clear', 'clear', 'calm'] },
  rain: { name: 'Дождь', wind: 0.95, wave: 2.8, rain: 1, next: ['clear', 'storm', 'windy', 'clear'] },
  storm: { name: 'Шторм', wind: 2.3, wave: 5.8, rain: 1, next: ['rain', 'windy'] },
};
// Дождевые тучи: круги на карте (x, z, радиус, сила). Их плывёт несколько, и дождь идёт только под ними
export const MAX_CELLS = 4;
// uCells.w: целая часть это дождь (0..100), дробная насколько видна сама туча
export const CELLS = `uniform vec4 uCells[${MAX_CELLS}];
float rainAt(vec2 p){ float r=0.; for(int i=0;i<${MAX_CELLS};i++){ vec4 C=uCells[i]; if(C.w>0.) r=max(r,floor(C.w)*.01*(1.-smoothstep(.72,1.,distance(p,C.xy)/C.z))); } return r; }
// сама туча шире дождя, края рваные (n: шум 0..1) и к краям она тоньше
float stormAt(vec2 p, float n){ float r=0.; for(int i=0;i<${MAX_CELLS};i++){ vec4 C=uCells[i]; if(C.w>0.) r=max(r,fract(C.w)*1.02*(1.-smoothstep(.70,2.1,distance(p,C.xy)/C.z+(n-.5)*1.9))); } return r; }
`;
const HOW = { rain: [3, 420, 680], storm: [4, 560, 950] }; const VAPOUR = { summer: 1.3, autumn: 1.6, winter: 0.8, thaw: 1.1 }; // испарение по сезонам // сколько туч и какого размера
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const advanceHour = (hour, seconds, dayMinutes) => (hour + seconds * 24 / (dayMinutes * 60)) % 24;
const ease = (a, b, k) => a + (b - a) * k;
// Крупные облака отклоняются у хребта слабее приземного потока.
// Два склона поперёк ветра определяют, с какой стороны проход ниже.
export function driftCloud(c,ground,wx,wz,travel){
  const span=Math.max(80,c.r*.45),x=c.x+span*wx,z=c.z+span*wz;
  const left=ground(x-span*wz,z+span*wx),right=ground(x+span*wz,z-span*wx);
  const rise=Math.max(0,ground(x,z)-ground(c.x,c.z));
  const block=step(5,95,rise);
  const side=block*Math.tanh((right-left)/60)*.38;
  const along=1-.22*block;
  c.x+=travel*(wx*along-wz*side);
  c.z+=travel*(wz*along+wx*side);
}
export class Weather {
  constructor(mode = 'auto', kind = 'clear') {
    this.mode = mode; this.kind = mode === 'auto' ? kind : mode; this.t = Math.random() * 400; this.left = 100; this.angle = 0; this.vec = new T.Vector4(1, 0, 1, 0); this.offset = new T.Vector2(); this.gust = 1;
    const k = KINDS[this.kind]; this.wind = k.wind; this.wave = k.wave; this.wet = k.rain; this.cells = []; this.ground = () => -1; /* высота земли, море ниже нуля */ this.focus = { x: 0, z: 0 }; this.turn();
  }
  set(mode) { this.mode = mode; if (mode !== 'auto') this.kind = mode; this.left = 60; this.rush = 1; }
  turn() { const t = this.t; this.angle = 3.67 + 0.95 * Math.sin(t * 0.0105) + 0.45 * Math.sin(t * 0.027 + 1.3) + 0.12 * Math.sin(t * 0.09); this.vec.x = Math.cos(this.angle); this.vec.y = Math.sin(this.angle); }
  update(dt) {
    this.t += dt; if (this.mode === 'auto' && (this.left -= dt) < 0) { const n = KINDS[this.kind].next; this.kind = n[Math.random() * n.length | 0]; this.left = HOW[this.kind] ? 220 + Math.random() * 260 : 110 + Math.random() * 150; /* ненастье держится 4-8 минут */ this.rush = 0; }
    const k = KINDS[this.kind], e = 1 - Math.exp(-dt / (this.rush ? 2.5 : 11)); this.wind = ease(this.wind, k.wind, e); this.wave = ease(this.wave, k.wave, e); this.wet = ease(this.wet, k.rain, e);
    this.turn(); this.gust = 1 + 0.22 * Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17 + 1); this.vec.z = this.wind * this.gust; this.vec.w += dt * (0.8 + 0.7 * this.wind); // фаза копится, поэтому раскачка не прыгает при смене силы
    const v = 5 + 6 * this.wind; this.offset.x += this.vec.x * v * dt; this.offset.y += this.vec.y * v * dt; this.drive(dt, v);
  }
  // Туча это запас воды w (0..1.3). Над морем она пьёт пар и растёт, на горе воздух поднимается и холодеет, поэтому льёт раньше.
  // Набрала своё, пошёл дождь p. Дождь тратит воду: туча светлеет, k (насколько её видно) падает, и она тает
  drive(dt, v) {
    const how = HOW[this.kind], auto = this.mode === 'auto', L = this.cells, D = this.vec, n = Math.hypot(D.x, D.y) || 1, wx = D.x / n, wz = D.y / n, sp = v * 0.32, air = VAPOUR[this.season] ?? 1;
    const past = (c) => (c.x - this.focus.x) * wx + (c.z - this.focus.z) * wz;
    for (const c of L) {
      driftCloud(c,this.ground,wx,wz,sp*dt); c.t += dt; const h = this.ground(c.x, c.z), lift = step(20, 150, Math.max(h, this.ground(c.x + wx * c.r * 0.7, c.z + wz * c.r * 0.7)));
      if (c.on && !c.wet && h < 0) c.w = Math.min(1.3, c.w + dt * air * (0.5 + 0.5 * this.wind) / 420); // испарение с моря
      if (c.on && !c.wet && c.w > 1 - 0.4 * lift) { c.wet = true; if (auto && !how) { this.kind = c.w > 1.02 || air > 1.2 && Math.random() < 0.4 ? 'storm' : 'rain'; this.left = 200 + Math.random() * 200; this.rush = 0; } }
      if (c.wet) c.w -= dt * (0.7 + 0.6 * lift) * c.p / (this.kind === 'storm' ? 300 : 420); // так долго льёт одна туча
      if (c.w < 0.08 || past(c) > 2300 || !how && !auto || how && c.t > 900) c.on = false;
      const fast = this.rush ? 3 : 1, to = c.on && c.wet ? Math.min(1, 0.25 + c.w * 1.6) : 0, see = c.on ? c.wet ? Math.min(1, 0.35 + c.w) : 0.75 * step(0.15, 1, c.w) : 0;
      c.p += (to - c.p) * (1 - Math.exp(-dt / ((to > c.p ? 22 : 14) / (fast * fast)))); c.k += (Math.max(see, c.p * 0.9) - c.k) * (1 - Math.exp(-dt / (18 / (fast * fast))));
      c.r += (c.R * (0.55 + 0.45 * Math.min(1, c.w)) - c.r) * (1 - Math.exp(-dt / 60));
    }
    for (let i = L.length; i--;) if (!L[i].on && L[i].k < 0.02 && L[i].p < 0.02) L.splice(i, 1);
    if (!how && !auto) return;
    const toMe = (c) => { const x = this.focus.x - c.x, z = this.focus.z - c.z; return c.on && x * wx + z * wz > -c.r * 0.6 && Math.abs(x * wz - z * wx) < c.r * 0.8; }; // накроет ли туча человека
    const N = how ? how[0] : this.kind === 'calm' ? 1 : 2, [, lo, hi] = how || [0, 300, 520], r = lo + Math.random() * (hi - lo);
    if (how && L.length >= N && !L.some(toMe) && L.every((c) => c.on)) { let f = L[0]; for (const c of L) if (Math.hypot(c.x - this.focus.x, c.z - this.focus.z) > Math.hypot(f.x - this.focus.x, f.z - this.focus.z)) f = c; f.on = false; } // человек ушёл далеко: дальняя туча тает, новая придёт к нему
    if (L.filter((c) => c.on).length >= N || L.length >= MAX_CELLS || !how && Math.random() > dt / 25) return;
    // Ненастье приносит уже полные тучи с подветренной стороны, в ясную погоду над морем рождаются маленькие
    const near = !L.some(toMe), up = how ? near ? r * (this.rush ? 0.5 : 1.25) : 500 + Math.random() * 1100 : 1700 + Math.random() * 900, side = near ? (Math.random() - 0.5) * r * 0.5 : (Math.random() < 0.5 ? -1 : 1) * (r + 350 + Math.random() * 900);
    L.push({ x: this.focus.x - wx * up - wz * side, z: this.focus.z - wz * up + wx * side, r: r * (how ? 0.95 : 0.6), R: r, w: how ? 0.95 + 0.35 * Math.random() : 0.12 + 0.3 * Math.random(), wet: !!how, k: 0, p: 0, t: 0, on: true, lead: near });
  }
  // Дождь в точке: 0 сухо, 1 льёт
  at(x, z) { let m = 0; for (const c of this.cells) m = Math.max(m, c.p * (1 - step(0.72, 1, Math.hypot(x - c.x, z - c.z) / c.r))); return m; }
  put(list) { list.forEach((u, i) => { const c = this.cells[i]; c ? u.set(c.x, c.z, c.r, Math.round(c.p * 100) + Math.min(0.98, Math.max(0, c.k) * 0.98)) : u.set(0, 0, 1, 0); }); }
  // Ближайшая туча словами
  tell(x, z) { let b = null, d = 1e9; for (const c of this.cells) if (c.on && (c.wet || c.w > 0.6)) { const q = Math.hypot(c.x - x, c.z - z) - c.r * 0.86; if (q < d) { d = q; b = c; } } if (!b) return ''; if (d < 0) return 'Туча над тобой'; const a = ['на востоке', 'на юго-востоке', 'на юге', 'на юго-западе', 'на западе', 'на северо-западе', 'на севере', 'на северо-востоке'][((Math.round(Math.atan2(b.z - z, b.x - x) / (Math.PI / 4)) % 8) + 8) % 8]; return `Туча ${a}, ${Math.max(50, Math.round(d / 50) * 50)} м`; }
  get rain() { const x = Math.min(1, Math.max(0, (this.wet - 0.45) / 0.4)); return x * 0.0026 * (0.75 + 0.3 * this.wind); }
  // Куда дует: словами для меню
  get side() { const a = Math.atan2(-this.vec.x, this.vec.y); return ['северный', 'северо-восточный', 'восточный', 'юго-восточный', 'южный', 'юго-западный', 'западный', 'северо-западный'][((Math.round(-a / (Math.PI / 4)) % 8) + 8) % 8]; }
}
