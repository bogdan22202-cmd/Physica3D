// Вулкан: где откроется кратер, как идёт извержение и куда летят бомбы. Числа без картинки, саму лаву ведёт js/lava.js.
import { WORLD } from './island.js';
import { DAY } from './life.js';
export const WAKE = 16, OPEN = 7, FLOW = 165, COOL = 150; // секунд: дрожит, открывается, льёт, остывает
export const CRATER = 21, DEEP = 9, POWER = 720;           // радиус и глубина кратера в метрах, кубометров лавы в секунду
export const FIRST = [2.6, 3.4], LATER = [5, 8];            // через сколько суток «Выживания» просыпается
export const next = (clock, first, rand = Math.random) => { const [a, b] = first ? FIRST : LATER; return clock + DAY * (a + (b - a) * rand()); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Кратер: высокая вершина, с которой есть спуск к морю. Чем ближе к человеку, тем лучше, но не вплотную
export function site(ground, near) {
  const S = 56, R = WORLD * 0.44, tops = [];
  for (let x = -R; x <= R; x += S) for (let z = -R; z <= R; z += S) {
    if (ground(x, z) < 38) continue; let px = x, pz = z, y = ground(x, z);
    for (let k = 0; k < 14; k++) { let m = null; for (let a = 0; a < 8; a++) { const u = px + 16 * Math.cos(a * 0.785), v = pz + 16 * Math.sin(a * 0.785), h = ground(u, v); if (h > y) { y = h; m = [u, v]; } } if (!m) break; [px, pz] = m; }
    if (tops.some((t) => Math.hypot(px - t.x, pz - t.z) < 26)) continue; let sea = 1e9; for (let a = 0; a < 16; a++) for (let r = 60; r < 960; r += 30) if (ground(px + r * Math.cos(a * 0.3927), pz + r * Math.sin(a * 0.3927)) < 0.3) { sea = Math.min(sea, r); break; }
    if (sea < 960) tops.push({ x: px, z: pz, y, sea });
  }
  // из каждой вершины пускаем струйки вниз: хорош тот склон, по которому лава сама дойдёт до моря, не застряв в котловине
  let best = null; for (const t of tops) { const d = Math.hypot(t.x - near.x, t.z - near.z); for (let a = 0; a < 12; a++) { const q = a * 0.5236, p = flowPath(ground, t.x + CRATER * 1.7 * Math.cos(q), t.z + CRATER * 1.7 * Math.sin(q)), e = p[p.length - 1], wet = e.y < 0.5, score = (wet ? 260 - p.length * 1.4 : -2.2 * e.y - 60) + Math.min(t.y, 150) * 1.1 - 0.09 * d - (d < 190 ? (190 - d) * 3 : 0); if (!best || score > best.score) best = { ...t, d, score, q, path: p }; } }
  return best && { ...best, dx: Math.cos(best.q), dz: Math.sin(best.q) };
}
// Путь вниз с перевалом через мелкие ямы: лава их заполняет и идёт дальше
function flowPath(ground, x, z) {
  const P = [{ x, y: ground(x, z), z }]; let fx = 0, fz = 0;
  for (let i = 0; i < 130; i++) { const a = P[P.length - 1]; if (a.y < 0.2) break; let b = null; for (let k = 0; k < 16; k++) { const c = Math.cos(k * 0.3927), s = Math.sin(k * 0.3927); if (i && c * fx + s * fz < -0.2) continue; const u = a.x + 9 * c, v = a.z + 9 * s, y = Math.min(ground(u, v), ground(a.x + 18 * c, a.z + 18 * s) + 1); if (!b || y < b.y) b = { x: u, y, z: v, c, s }; } if (!b || b.y > a.y + 1.2) break; fx = b.c; fz = b.s; P.push({ x: b.x, y: ground(b.x, b.z), z: b.z }); }
  return P;
}
// Площадь жерла по тем же центрам ячеек и весам, что и на GPU.
export function ventArea(x,z,L) {
  const R=Math.max(.55*CRATER,1.05*L);
  const offset=v=>(Math.floor((v+WORLD/2-R)/L)+.5)*L-WORLD/2-v;
  let sum=0;
  for(let i=offset(x);i<R;i+=L) for(let j=offset(z);j<R;j+=L)
    sum+=Math.max(0,1-(i*i+j*j)/(R*R))**2;
  return sum*L*L;
}
export class Eruption {
  constructor(place, power = 1) { Object.assign(this, place); this.t = 0; this.power = power; this.stage = 'wake'; this.bombT = 3; }
  step(dt) {
    const opened=t=>clamp((t-WAKE)/OPEN,0,1);
    this.frameDig=dt>0?(opened(this.t+dt)-opened(this.t))/dt:0;
    this.t += dt; const t = this.t, now = t < WAKE ? 'wake' : t < WAKE + OPEN ? 'open' : t < WAKE + OPEN + FLOW ? 'flow' : t < WAKE + OPEN + FLOW + COOL ? 'cool' : 'done'; if (now === this.stage) return ''; this.stage = now; return now; }
  // Кубометров лавы в секунду: приходит толчками
  get rate() { const t = this.t - WAKE - OPEN * 0.6; if (t < 0 || t > FLOW) return 0; return POWER * this.power * clamp(t / 12, 0, 1) * clamp((FLOW - t) / 35, 0, 1) * (0.8 + 0.35 * Math.sin(t * 0.37) * Math.sin(t * 0.11)); }
  get digging() { return this.stage === 'open' ? 1 / OPEN : 0; } // какая доля кратера открывается за секунду
  get shake() { const t = this.t; return this.stage === 'wake' ? 0.25 + 0.45 * Math.sin(Math.PI * clamp(t / WAKE, 0, 1)) : this.stage === 'open' ? 1 : this.stage === 'flow' ? 0.22 * Math.min(1, this.rate / POWER) : 0; }
}
// Бомба: летит дугой от кратера, падает на землю и поджигает
export function bomb(E, rand = Math.random) { const a = rand() * 6.2832, v = 22 + 24 * rand(), up = 24 + 18 * rand(); return { x: E.x + 4 * Math.cos(a), y: E.y + 3, z: E.z + 4 * Math.sin(a), vx: Math.cos(a) * v * 0.72, vy: up, vz: Math.sin(a) * v * 0.72, r: 0.5 + 0.9 * rand() }; }
export function fly(b, dt, ground) {
  const n=Math.max(1,Math.ceil(dt/.04)), h=dt/n;
  for(let k=0;k<n;k++){
    b.x+=b.vx*h; b.z+=b.vz*h; b.y+=(b.vy-4.905*h)*h; b.vy-=9.81*h;
    const floor=ground(b.x,b.z);
    if(b.y<=floor){b.y=floor;return true;}
  }
  return false;
}
