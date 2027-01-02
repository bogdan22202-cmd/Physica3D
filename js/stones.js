// Камни в руках: тела на процессоре. Лежачий валун острова живёт на видеокарте (ROCK в sim.js),
// а поднятый человеком навсегда становится отдельным телом: его можно нести, бросить и класть в кладку.
import { WORLD } from './island.js';
import { floorAt, collideParts } from './build.js';
export const MAX_STONES = 160, LIFT = 0.62; // LIFT: самый большой камень, который поднимет человек
const DENS = 2600, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const radius = (b) => b.s * (b.sx + b.sz) * 0.41, half = (b) => b.s * b.sy * [0.86, 0.64, 0.78, 0.94, 0.68][b.k || 0], middle = (b) => b.s * b.sy * [-0.09, 0.02, 0, 0, 0.27][b.k || 0] * Math.cos(b.w || 0); // middle: насколько поднять рисунок, чтобы его середина совпала с телом
// Размеры по граням, а не по выступам
export const weight = (b) => DENS * 3.5 * radius(b) ** 2 * half(b);
export const heavy = (b) => clamp(1 - b.s * 0.75, 0.55, 0.9); // с большим камнем идёшь медленнее
export const fromRock = (t, id, y) => ({ id, x: t.x, y, z: t.z, vx: 0, vy: 0, vz: 0, s: t.s, sx: t.sx, sy: t.sy, sz: t.sz, r: t.r, w: t.w || 0, k: t.k || 0, m: t.m || 0, state: 'rest' });
export const throwSpeed = (b) => 10.5 / (0.62 + b.s * 1.5);

// На чём камень лежит в этой точке: высота его середины и куда его скатывает. Кладка держится, если опора почти под серединой
export function support(b, x, z, stones, ground, under = Infinity) {
  let y = ground + half(b) * 0.82, px = 0, pz = 0; const R = radius(b), H = half(b), on = [];
  for (const o of stones) {
    if (o === b || o.state !== 'rest') continue; const dx = x - o.x, dz = z - o.z, q = Math.hypot(dx, dz) / (R + radius(o)); if (q >= 0.96 || o.y > under + 0.05) continue;
    // верх плоский, поэтому ближе к середине камень лежит ровно
    const top = o.y + (H + half(o)) * 0.94 * Math.sqrt(1 - Math.max(0, (q - 0.35) / 0.65) ** 2); on.push({ top, dx, dz, q }); y = Math.max(y, top);
  }
  for (const o of on) if (o.top > y - 0.12) { const k = Math.max(0, o.q - 0.5) / (Math.hypot(o.dx, o.dz) || 1); px += o.dx * k; pz += o.dz * k; }
  const slip = Math.hypot(px, pz); return { y, px, pz, slip, on: on.length };
}
export function rayStones(stones, o, d, reach) {
  let best = null; for (const b of stones) {
    if (b.state === 'carried' || Math.abs(b.x - o.x) > reach + 1 || Math.abs(b.z - o.z) > reach + 1) continue;
    const R = radius(b) * 1.05, H = half(b) * 1.1, x = (o.x - b.x) / R, y = (o.y - b.y) / H, z = (o.z - b.z) / R, u = d.x / R, v = d.y / H, w = d.z / R, A = u * u + v * v + w * w, B = x * u + y * v + z * w, C = x * x + y * y + z * z - 1, q = B * B - A * C;
    if (q < 0) continue; const t = (-B - Math.sqrt(q)) / A; if (t > 0 && t < reach) { reach = t; best = { b, t, at: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t } }; }
  } return best;
}
// Куда ляжет камень из рук: на землю, вплотную к соседу или на него сверху
export function place(b, hit, stones, o, d, reach) {
  const S = rayStones(stones, o, d, reach), gd = hit ? Math.hypot(hit.x - o.x, hit.y - o.y, hit.z - o.z) : Infinity; let x, z, g, say = 'на землю';
  if (S && S.t < gd + 0.2) {
    const q = S.b; g = q.g ?? q.y - half(q) * 0.82; if (S.at.y > q.y + half(q) * 0.45) { // на верх, а если смотрим на стык двух камней, то между ними
      [x, z, say] = [q.x, q.z, 'сверху']; const n = stones.filter((c) => c !== q && c !== b && c.state === 'rest' && Math.abs(c.y - q.y) < 0.3 && Math.hypot(c.x - q.x, c.z - q.z) < radius(c) + radius(q) + 0.15).sort((a, c) => Math.hypot(a.x - S.at.x, a.z - S.at.z) - Math.hypot(c.x - S.at.x, c.z - S.at.z))[0];
      if (n && Math.hypot(n.x - S.at.x, n.z - S.at.z) < Math.hypot(n.x - q.x, n.z - q.z) * 0.78) { x = (q.x + n.x) / 2; z = (q.z + n.z) / 2; say = 'на стык'; }
    } else { let ax = S.at.x - q.x, az = S.at.z - q.z; const l = Math.hypot(ax, az) || 1, D = (radius(b) + radius(q)) * 0.97; x = q.x + ax / l * D; z = q.z + az / l * D; say = 'вплотную'; }
  } else if (hit && gd <= reach) { x = hit.x; z = hit.z; g = hit.y; } else return null;
  const p = support(b, x, z, stones, g); return { x, z, y: p.y, g, say, why: p.slip > 0.22 ? 'Скатится, выбери место ровнее' : p.y > o.y + 0.9 ? 'Выше не дотянуться' : '' };
}
// Камни на льду бьются, как в кёрлинге: удар делится по весу, оба скользят дальше
function strikeStones(b, stones, s, on) {
  const R = radius(b), H = half(b), m = weight(b);
  for (const o of stones) {
    if (o === b || o.state === 'carried' || Math.abs(o.y - b.y) > (H + half(o)) * 0.7) continue; const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz) || 0.01, D = R + radius(o); if (d >= D) continue;
    const nx = dx / d, nz = dz / d, v = (b.vx - (o.vx || 0)) * nx + (b.vz - (o.vz || 0)) * nz; b.x -= nx * (D - d); b.z -= nz * (D - d); if (v <= 0.05) continue;
    const M = weight(o), j = 1.78 * v * m * M / (m + M); b.vx -= nx * j / m; b.vz -= nz * j / m; o.vx = (o.vx || 0) + nx * j / M; o.vz = (o.vz || 0) + nz * j / M; if (o.state === 'rest') { o.state = 'move'; o.vy = 0; o.q ||= s; } o.still = 0; on?.('hit', Math.min(6, v * 1.6));
  }
}
// Лёд под камнем проломлен: под серединой вода или узкий мостик, который такой вес не держит
function broken(w, x, z, R) { if (!w.holes.length) return false; if (w.open(x, z)) return true; let n = 0; for (let i = 0; i < 8; i++) if (w.open(x + R * Math.cos(i * 0.785 + 0.2), z + R * Math.sin(i * 0.785 + 0.2))) n++; return n >= 3; }
// Один шаг. s: {g земля, d вода, vx, vz, gx, gz наклон, x, z где измерено}. on(событие, сила)
export function stepStone(b, dt, s, { stones = [], parts = [], winter = null, on, contact } = {}) {
  if (b.state === 'carried' || !s || !(dt > 0)) return false;
  const R = radius(b), H = half(b), at = (x, z) => s.g + clamp((s.gx || 0) * (x - (s.x ?? x)) + (s.gz || 0) * (z - (s.z ?? z)), -3, 3);
  const drift=winter&&!s.roof&&s.d<.06?winter.snowAt(b.x,b.z,s.g,s.d):0;
  const lift=Math.max(0,drift-.12);
  const g0 = at(b.x, b.z)+lift, level = s.g + s.d, flow = Math.hypot(s.vx, s.vz); let g = g0, h = 0;
  if (winter && s.d > 0.08) { h = winter.iceAt(b.x, b.z, level, s.d, flow); if (h && !broken(winter, b.x, b.z, R) && b.y > level - 0.05) g = level; else h = 0; } // целый лёд держит камень, как земля
  g = Math.max(g, floorAt(parts, { x: b.x, z: b.z, y: b.y - H - 0.4 }, g));
  if (b.state === 'rest') {
    const p = support(b, b.x, b.z, stones, g, b.y), need = 2.8 + 2.8 * Math.sqrt(b.s), wet = clamp((level - b.y + H) / (2 * H), 0, 1); b.g = g;
    if(winter&&drift>.04&&Math.abs(b.y-g0-H*.82)<.045)winter.stoneMark(b,R,true);
    if (b.y - p.y > 0.06 || p.slip > 0.3) { b.state = 'move'; b.still = 0; } else { if (p.y - b.y > 0.02) b.y += Math.min(p.y - b.y, dt * 2); if (flow * Math.sqrt(wet) <= need) return false; b.state = 'move'; b.still = 0; b.vx += s.vx * 0.3; b.vz += s.vz * 0.3; }
  }
  const was = b.y - H > level, wet = !h && s.d > 0.05 && b.y - H < level, from = { x: b.x, z: b.z };
  b.vy -= (wet ? 6 : 9.8) * dt; if (wet) { const k = 1 - Math.exp(-dt * 2.2 * clamp(1/Math.sqrt(b.s),.42,1.6)); b.vx += ((flow > 2.8 + 2.8 * Math.sqrt(b.s) ? s.vx * 0.6 : 0) - b.vx) * k; b.vz += ((flow > 2.8 + 2.8 * Math.sqrt(b.s) ? s.vz * 0.6 : 0) - b.vz) * k; b.vy *= Math.exp(-dt * 1.6); }
  b.x = clamp(b.x + b.vx * dt, -WORLD * 0.49, WORLD * 0.49); b.z = clamp(b.z + b.vz * dt, -WORLD * 0.49, WORLD * 0.49); b.y += b.vy * dt;
  const q = { x: b.x, z: b.z, y: b.y - H * 0.5 }; collideParts(parts, from, q, R * 0.8, H * 1.3, contact); if (q.x !== b.x) { b.vx *= -0.25; b.x = q.x; on?.('hit', 0.5); } if (q.z !== b.z) { b.vz *= -0.25; b.z = q.z; on?.('hit', 0.5); }
  if (was && !h && s.d > 0.12 && b.y - H <= level) on?.('splash', clamp(-b.vy / 6, 0.2, 1), { ...b, y: level });
  if (!h) g = Math.max(at(b.x, b.z)+lift, floorAt(parts, { x: b.x, z: b.z, y: b.y - H - 0.4 }, -1e3));
  if(b.spin){b.w+=dt*b.spin;b.spin*=Math.exp(-dt*(wet?3:b.y<=g+H?2:.05));}
  if ((h && Math.hypot(b.vx, b.vz) > 0.15 && b.y - H * 0.82 < level + 0.12)||(!h&&Math.hypot(b.vx,b.vz)>2)) strikeStones(b, stones, s, on);
  const p = support(b, b.x, b.z, stones, g, b.y + H * 0.5); b.g = g; const v = Math.hypot(b.vx, b.vz); b.w += v * dt / Math.max(R, 0.1);
  if(winter)winter.stoneMark(b,R,drift>.04&&b.y<=p.y&&Math.abs(p.y-at(b.x,b.z)-lift-H*.82)<.04);
  if (b.y <= p.y) {
    const fall = -b.vy; b.y = p.y; if (fall > 0.9) { if (on?.('land', fall, { level, h, flow: s }) > 1) b.dent = 1.5; b.vy = fall > 2.2 && !h ? fall * 0.16 : 0; } else b.vy = 0;
    const k = Math.exp(-dt * (b.dent > 0 ? 14 : h ? 0.10 + 0.42 / Math.max(0.15, v) : 3.2)), sl = Math.hypot(s.gx || 0, s.gz || 0); b.vx *= k; b.vz *= k; b.dent = h ? Math.max(0, (b.dent || 0) - dt) : 0; // по льду камень скользит далеко, а проломив его, вязнет в проломе
    if (h && winter?.scrape && !(b.dent > 0) && v > 0.5) winter.scrape(b, R); else b.trace = null;
    if (!h && sl > 0.55) { b.vx -= s.gx * dt * 5; b.vz -= s.gz * dt * 5; } if (p.slip > 0.22) { b.vx += p.px * dt * 14; b.vz += p.pz * dt * 14; }
    if (Math.hypot(b.vx, b.vz) < 0.16 && !b.vy && p.slip <= 0.22) { b.still = (b.still || 0) + dt; if (b.still > 0.25) { b.state = 'rest'; b.vx = b.vz = 0; } } else b.still = 0;
  } else b.still = 0;
  return true;
}
// Камни не дают пройти сквозь себя, а на невысокий можно шагнуть
export function stoneFloor(stones, me, ground) { let y = ground; for (const b of stones) if (b.state !== 'carried' && Math.abs(b.x - me.x) < 1 && Math.abs(b.z - me.z) < 1 && Math.hypot(b.x - me.x, b.z - me.z) < radius(b) + 0.1) { const top = b.y + half(b) * 0.9; if (top <= Math.max(me.y, ground) + 0.62) y = Math.max(y, top); } return y; }
export function blockStones(stones, me) { for (const b of stones) { const dx = me.x - b.x, dz = me.z - b.z, R = radius(b) + 0.24; if (b.state === 'carried' || dx > R || dx < -R || dz > R || dz < -R) continue; const d = Math.hypot(dx, dz); if (d >= R || d < 1e-3 || b.y + half(b) * 0.9 <= me.y + 0.62 || b.y - half(b) > me.y + 1.6) continue; me.x = b.x + dx / d * R; me.z = b.z + dz / d * R; } }

// Разлом на три равные по массе части. Радиальные импульсы взаимно
// компенсируются, их энергия берётся из потерянной при ударе.
export function fractureStone(b,speed,slots){
  if(slots<2||b.s<1.05||speed<12||b.state==='carried')return null;
  const s=b.s/Math.cbrt(3),spread=radius(b)*.85;
  const out=[];
  for(let i=0;i<3;i++){
    const a=b.r+i*2*Math.PI/3,x=Math.cos(a),z=Math.sin(a);
    out.push({...b,id:b.id+'.'+i,s,x:b.x+spread*x,z:b.z+spread*z,
      vx:b.vx+speed*.27*x,vz:b.vz+speed*.27*z,
      vy:speed*.25,r:a,spin:(i-1)*speed*.38,state:'move',still:0,trace:null});
  }
  return out;
}
