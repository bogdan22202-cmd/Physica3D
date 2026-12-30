// Суда в игре: вода и волны под корпусом, пассажир, вёсла, парус, якорь, стройка на плаву и удары. Физика в js/vessel.js
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { PREC } from './fullscreen.js';
import { SEA_WAVES } from './shaders.js';
import { hydroMesh } from './hydro.js';
import { plan, rayParts, floorAt, collideParts, partBox, partBack, T_ } from './build.js';
import { vessel, assemble, groups, step as move, feed, probePoints, smash, world, local, unrot, speedAt, upright, heading, MAX_BODIES, PROBES } from './vessel.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), REACH = 6.2, N0 = MAX_BODIES * PROBES;
// Та же вода, что видна: уровень из расчёта и волны океана. Гребень сдвигает воду вбок, поэтому ищем, откуда пришла точка
const FLOAT = `out vec4 o; uniform sampler2D tA,tV,tPts; uniform sampler2DArray tDisp; uniform int N; ${SEA_WAVES}
vec4 rd(sampler2D t, ivec2 c){ return texelFetch(t,clamp(c,ivec2(0),ivec2(N-1)),0); } vec4 bl(sampler2D t, vec2 q){ ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); return mix(mix(rd(t,i),rd(t,i+ivec2(1,0)),f.x),mix(rd(t,i+ivec2(0,1)),rd(t,i+1),f.x),f.y); }
void main(){ vec2 w=texelFetch(tPts,ivec2(int(gl_FragCoord.x),0),0).xy, q=(w/${WORLD.toFixed(1)}+.5)*float(N)-.5; vec4 a=bl(tA,q), v=bl(tV,q); float h=a.x+a.y; vec3 at=a.y>.1?seaAtt(-a.x,h):vec3(0.), D=vec3(0.); for(int i=0;i<3;i++){ vec2 s=w-D.xz; D=vec3(0.); for(int k=0;k<3;k++){ vec3 e=textureLod(tDisp,vec3(seaUV(s,k),float(k)),0.).xyz; e.xz=unrot(e.xz,k); D+=e*at[k]; } } o=vec4(a.x,h+D.y,v.xy); }`;
const HIDE_V = `${PREC} in vec3 position; uniform mat4 modelViewMatrix,projectionMatrix; uniform float uNear; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); if(uNear>.5) gl_Position.z=-gl_Position.w*.9999; }`, HIDE_F = `${PREC} out vec4 o; void main(){ o=vec4(0.); }`;

const mul = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
export function vesselWorld(C) {
  let sim = null, probe = null, busy = false, clock = 0, tipT = 0, row = null, helm = null, mark = 0, looks = new Map(), seenView = null;
  const { me, S, sound, tip } = C, hide = (near) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: HIDE_V, fragmentShader: HIDE_F, uniforms: { uNear: { value: near } }, colorWrite: false, side: T.DoubleSide }), lid = hide(0), shell = hide(1);
  const bodies = () => sim?.bodies || [];
  function ask() {
    if (busy || !bodies().length) return; const view = C.view(), P = view.P; if (!probe) { const t = new T.DataTexture(new Float32Array(N0 * 4), N0, 1, T.RGBAFormat, T.FloatType), u = { tA: { value: null }, tV: { value: null }, tPts: { value: t }, tDisp: { value: null }, N: { value: 1 } }; probe = { t, u, m: P.mat(FLOAT, u), rt: new T.WebGLRenderTarget(N0, 1, { type: T.FloatType, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), b: new Float32Array(N0 * 4) }; }
    const L = bodies().slice(0, MAX_BODIES), d = probe.t.image.data, at = L.map((b, i) => { probePoints(b).forEach((p, j) => { d[(i * PROBES + j) * 4] = p.x; d[(i * PROBES + j) * 4 + 1] = p.z; }); return { x: b.x, z: b.z, r: b.pr }; }), when = clock, s = sim, u = probe.u;
    probe.t.needsUpdate = true; u.tA.value = s.A; u.tV.value = s.u.tV.value; u.tDisp.value = view.ocean.d.texture; u.N.value = s.N; P.run(probe.m, probe.rt); busy = true; const buf = probe.b;
    s.r.readRenderTargetPixelsAsync(probe.rt, 0, 0, N0, 1, buf).then(() => { busy = false; if (s === sim) L.forEach((b, i) => feed(b, buf.slice(i * PROBES * 4, (i + 1) * PROBES * 4), at[i], at[i].r, when)); }, () => { busy = false; });
  }
  // Деталь в мировых координатах: для обломков
  const outside = (b, p) => { const e = partBox(p), q = world(b, (e.lo.x + e.hi.x) / 2, p.y, (e.lo.z + e.hi.z) / 2); return p.kind === 'beam' ? { ...p, x: q.x - 1, z: q.z, y: q.y, bx: q.x + 1, bz: q.z, by: q.y } : { ...p, x: q.x, y: q.y, z: q.z }; };
  const lose = (b, p) => { const v = speedAt(b, b.x, b.y, b.z); if (!['oar', 'sail', 'anchor'].includes(p.kind)) sim.wreck(outside(b, p), { vx: v[0], vz: v[2], g: 0, d: 1 }); };
  // После потери деталей: остаток может распасться на несколько тел
  function regroup(b) {
    const L = bodies(), i = L.indexOf(b); if (i < 0) return; L.splice(i, 1); const G = groups(b.parts).sort((a, c) => c.length - a.length), oldHolds = b.holds, pose = { x: b.x, y: b.y, z: b.z, q: [...b.q], v: [...b.v], w: [...b.w], c: [...b.c] };
    G.forEach((g, k) => { if (!g.some((p) => p.kind === 'deck') || L.length >= MAX_BODIES) { for (const p of g) lose(b, p); return; } if (!k) { b.parts = g; assemble(b); L.push(b); } else { const n = vessel(g, { ...pose, q: [...pose.q], v: [...pose.v], w: [...pose.w], holds: oldHolds }); n.env = b.env; L.push(n); } });
    if (helm && !bodies().includes(helm)) release(); sim.markManual();
  }
  function release() { if (helm) helm.anchorAt = null; helm = S.helm = null; row = null; C.info(''); }

  /* ---------- человек на борту ---------- */
  // Пол под ногами: { b, f высота в сетке судна, y высота в мире }
  function under(up = 0.6) {
    let best = null; for (const b of bodies()) { if (Math.hypot(b.x - me.x, b.z - me.z) > b.R + 1 || upright(b) < 0.5) continue; const l = local(b, me), f = floorAt(b.parts, { x: l.x, z: l.z, y: l.y + up - 0.6 }, -1e8); if (f < -1e7 || l.y - f > 2.4) continue; const y = world(b, l.x, f, l.z).y; if (!best || y > best.y) best = { b, f, y, l }; } return best;
  }
  function block(from) { for (const b of bodies()) { if (Math.hypot(b.x - me.x, b.z - me.z) > b.R + 1.5 || upright(b) < 0.5) continue; const a = local(b, { ...from, y: me.y }), p = local(b, me), x = p.x, z = p.z; collideParts(b.parts, a, p); if (p.x !== x || p.z !== z) { const q = world(b, p.x, p.y, p.z); me.x = q.x; me.z = q.z; } } }
  // За вёслами: джойстик ведёт судно, а не ноги
  function steer(dt, f, r) {
    if (!helm) return false; const b = helm, p = b.parts.find((q) => q.kind === 'oar'); if (!bodies().includes(b) || !p || upright(b) < 0.45 || !S.walk || C.life()?.dead) { release(); return false; }
    row = { f, r }; const q = world(b, p.x, p.y, p.z + 0.55); me.x = q.x; me.z = q.z; me.y = q.y; me.vy = 0; me.depth = 0; me.flow = 0; S.wetD = 0; const v = Math.hypot(b.v[0], b.v[2]), c = C.view().cam, k = 0.55, d = [Math.cos(me.yaw), -Math.sin(me.yaw)], up = unrot([-b.q[0], -b.q[1], -b.q[2], b.q[3]], 0, 1, 0);
    C.info(`За веслом · ${Math.round(v * 3.6)} км/ч${b.holds.some((h) => h.water > h.area * 0.12) ? ' · в лодке вода' : ''}`); me.bob += Math.abs(f) * dt * 1.2; c.position.set(me.x, me.y + 1.66 + 0.03 * Math.sin(me.bob * 2.2), me.z); c.rotation.set(me.pitch - k * (up[0] * Math.sin(me.yaw) + up[2] * Math.cos(me.yaw)) * -1, me.yaw, -k * (up[0] * d[0] + up[2] * d[1]));
    const go = Math.max(Math.abs(f), Math.abs(r)), sg = f < -0.1 ? -1 : 1; if (go > 0.1) S.rowP = (S.rowP || 0) + dt * 5.4 * sg; if (go > 0.1 && (S.rowT = (S.rowT || 0) - dt) < 0) { S.rowT = 1.15; sound.hit('splash', 0.32); const s = 1.6 * (p.side || 1), w = world(b, p.x + s, p.y - 0.4, p.z); C.view().held.burst(w.x, w.y, w.z, [0.72, 0.84, 0.90], 8, 1.2, 0.02, w.y - 0.1); } return true;
  }
  // Что сделает кнопка «Взять» рядом с судном
  function deed(O, D, limit) {
    if (helm) return { label: 'Отпустить', say: 'отпустить весло', door: true, act: release }; const on = under(), hit = ray(O, D, Math.min(limit, 3.2)), b = hit?.body || on?.b; if (!b) return null; const p = hit?.p, edge = () => { b.rev++; sim.markManual(); };
    if (p?.kind === 'door') return { door: true, label: p.open ? 'Закрыть' : 'Открыть', say: p.open ? 'закрыть дверь' : 'открыть дверь', act: () => { p.open = !p.open; assemble(b); sound.hit('build', 0.7); sim.markManual(); } };
    if (!on || on.b !== b) { if (!hit || upright(b) < 0.5) return null; if (b.ground && b.wet < 0.35 && !(me.depth > 0.9)) return { door: true, label: 'Столкнуть', say: 'столкнуть на воду', act: () => { const v = Math.min(2.6, 3800 / b.m), l = Math.hypot(D.x, D.z) || 1; b.v[0] += D.x / l * v; b.v[2] += D.z / l * v; b.v[1] += 0.9; sound.hit('push'); sim.markManual(); } }; return { door: true, label: 'Залезть', say: 'залезть на борт', act: () => climb(b) }; }
    if (p?.kind === 'oar') return { door: true, label: 'Грести', say: 'взяться за весло', act: () => { helm = S.helm = b; me.yaw = heading(b); sound.hit('push', 0.6); tip(C.touch ? 'Джойстик: вперёд грести, вбок поворачивать. Кнопка «Отпустить» возвращает на палубу' : 'W грести, A и D поворачивать, E отпустить весло', 6000); } };
    if (p?.kind === 'sail') return { door: true, label: p.down ? 'Поднять' : 'Спустить', say: p.down ? 'поднять парус' : 'спустить парус', act: () => { p.down = !p.down; edge(); sound.hit('flump', 0.6); } };
    if (p?.kind === 'anchor') return { door: true, label: b.anchor ? 'Поднять' : 'Бросить', say: b.anchor ? 'поднять якорь' : 'бросить якорь', act: () => { b.anchor = b.anchor ? null : { x: b.x, z: b.z }; edge(); sound.hit('splash', 0.7); sound.hit('stone', 0.4, 0.1); } };
    const h = b.holds.find((h) => h.water > 0.25); if (h) return { door: true, label: 'Вычерпать', say: `вычерпать воду, ${h.water.toFixed(1).replace('.', ',')} м³`, act: () => { h.water = Math.max(0, h.water - Math.max(0.5, h.water * 0.18)); sound.hit('splash', 0.6); } }; return null;
  }
  function climb(b) { const l = local(b, me); let best = null, d = 1e9; for (const p of b.parts) if (p.kind === 'deck') { const q = (p.x - l.x) ** 2 + (p.z - l.z) ** 2; if (q < d) { d = q; best = p; } } if (!best) return; const x = best.x + clamp(l.x - best.x, -0.45, 0.45), z = best.z + clamp(l.z - best.z, -0.45, 0.45), q = world(b, x, best.y + T_ + 0.05, z); me.x = q.x; me.y = q.y; me.z = q.z; me.vy = 0; C.still(); sound.hit('splash', 0.5); sound.hit('push', 0.6, 0.15); }

  /* ---------- стройка на плаву ---------- */
  function ray(O, D, reach) { let best = null; for (const b of bodies()) { if (Math.hypot(b.x - O.x, b.z - O.z) > b.R + reach) continue; const d = unrot(b.q, D.x, D.y, D.z), h = rayParts(b.parts, local(b, O), { x: d[0], y: d[1], z: d[2] }, best ? best.d : reach); if (h) best = { p: h.p, d: h.t, body: b }; } return best; }
  // Куда встанет деталь: на судно под прицелом или новым плотом на воду. water: { y уровень, depth } под прицелом
  function build(kind, O, D, limit, water, low) {
    for (const b of bodies()) { if (Math.hypot(b.x - O.x, b.z - O.z) > b.R + REACH) continue; const d = unrot(b.q, D.x, D.y, D.z), R = plan(kind, null, b.parts, local(b, O), { x: d[0], y: d[1], z: d[2] }, local(b, me), low); if (R.part && kind !== 'fire') return { ...R, body: b }; }
    if (kind !== 'deck' || !water || water.depth < 0.45 || D.y > -0.05) return null; const t = (water.y - O.y) / D.y; if (!(t > 0) || t > limit) return null; const q = (v) => Math.round(v * 4) / 4, a = Math.round(me.yaw / 0.2618) * 0.2618, x = O.x + D.x * t, z = O.z + D.z * t, far = t > REACH;
    return { part: { kind: 'deck', x: 0, y: 0, z: 0 }, say: 'на воду, будет плот', why: far ? 'Подойди ближе' : bodies().length >= MAX_BODIES ? `Больше ${MAX_BODIES} судов не поместится` : '', pose: { x: q(x), y: water.y + 0.05, z: q(z), q: [0, Math.sin(a / 2), 0, Math.cos(a / 2)] } };
  }
  function add(T0) { const p = { ...T0.part }; delete p.base; if (T0.body) { if (!bodies().includes(T0.body) || !sim.pay(p)) return false; T0.body.parts.push(p); assemble(T0.body); } else { if (bodies().length >= MAX_BODIES || !sim.pay(p)) return false; sim.bodies.push(vessel([p], T0.pose)); if (!S.raftTip) { S.raftTip = true; tip('Плот на воде! Добавь полы вокруг, борта, весло или парус: всё решает физика', 7000); } } sim.markManual(); return true; }
  function remove(b, p) { const i = b.parts.indexOf(p); if (i < 0) return 0; b.parts.splice(i, 1); if (!b.parts.length) { bodies().splice(bodies().indexOf(b), 1); release(); } else regroup(b); sim.markManual(); return partBack(p); }

  /* ---------- время идёт ---------- */
  function step(dt, real) {
    if (!sim) return; const L = bodies(); if (!L.length) return; clock += dt; ask(); if (!(dt > 0)) return; tipT -= dt; const on = S.walk ? helm ? { b: helm, l: local(helm, me) } : under(0.6) : null, W = C.view().weather.vec, wind = { x: W.x, z: W.y, v: 3 + 4.2 * W.z }, w = sim.winter, walk = on && !helm && me.y - (on.y ?? me.y) < 0.35, was = on && heading(on.b), T1 = Math.min(dt, 0.5);
    for (const b of L.slice()) {
      if (!b.env) continue; const mine = on?.b === b, e = b.env.raw, mid = 16, ice = w.active && !sim.tsu && !(sim.flood > 0) && e[mid + 1] - e[mid] > 0.1 ? w.iceAt(b.x, b.z, e[mid + 1], e[mid + 1] - e[mid], Math.hypot(e[mid + 2], e[mid + 3])) : 0; b.oars = b.parts.filter((p) => p.kind === 'oar').length;
      const hit = move(b, T1, { load: mine && (walk || helm) ? [{ x: me.x, y: me.y, z: me.z, m: 80 }] : [], row: helm === b ? row : null, wind, ice }); trees(b); let gone = [];
      if (hit.hit > 2.2) { const near = clamp(1 - Math.hypot(b.x - me.x, b.z - me.z) / 60, 0, 1); if (near && (b.knock = (b.knock || 0) - dt) < 0) { b.knock = 0.4; sound.hit('thud', near * clamp(hit.hit / 9, 0.1, 1)); sound.hit('creak', near * 0.5); } gone = smash(b, hit.hit, hit.at); }
      if (gone.length) { b.parts = b.parts.filter((p) => !gone.includes(p)); for (const p of gone) lose(b, p); sound.hit('crack', clamp(1 - Math.hypot(b.x - me.x, b.z - me.z) / 80, 0, 1)); if (b.parts.length) regroup(b); else L.splice(L.indexOf(b), 1); }
      if (mine && tipT < 0) { const h = b.holds.find((q) => q.pour > 0.05 || q.water > q.area * 0.3); if (h) { tipT = 9; tip(h.water > h.area * 0.55 ? 'Лодка тонет! Вычерпывай воду' : 'Борт захлёстывает: вычерпывай воду и держись носом к волне'); } }
      const v = Math.hypot(b.v[0], b.v[2]); if (v > 1.6 && b.wet > 0.05 && (b.foam = (b.foam || 0) - dt * v) < 0 && Math.hypot(b.x - me.x, b.z - me.z) < 90) { b.foam = 1.1; const k = Math.random() - 0.5, x = b.x + b.v[0] / v * b.R * 0.75 - b.v[2] / v * k * b.R, z = b.z + b.v[2] / v * b.R * 0.75 + b.v[0] / v * k * b.R; C.view().held.burst(x, e[mid + 1] + 0.05, z, [0.75, 0.86, 0.92], 5, 0.8 + v * 0.25, 0.03, e[mid + 1] - 0.1); }
      if (Math.max(Math.abs(b.x), Math.abs(b.z)) > WORLD * 0.485) { b.x = clamp(b.x, -WORLD * 0.485, WORLD * 0.485); b.z = clamp(b.z, -WORLD * 0.485, WORLD * 0.485); b.v[0] = b.v[2] = 0; }
    }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], x = b.x - a.x, z = b.z - a.z, d = Math.hypot(x, z) || 1, o = (a.R + b.R) * 0.72 - d; if (o <= 0) continue; const m = a.m + b.m, p = Math.min(o, 0.05); a.x -= x / d * p * b.m / m; a.z -= z / d * p * b.m / m; b.x += x / d * p * a.m / m; b.z += z / d * p * a.m / m; const u = ((b.v[0] - a.v[0]) * x + (b.v[2] - a.v[2]) * z) / d; if (u < 0) { a.v[0] += u * x / d * b.m / m; a.v[2] += u * z / d * b.m / m; b.v[0] -= u * x / d * a.m / m; b.v[2] -= u * z / d * a.m / m; } }
    if (on && L.includes(on.b)) { if (helm || walk || me.y < on.y + 1.3) { const q = world(on.b, on.l.x, on.l.y, on.l.z); me.x = q.x; me.z = q.z; if (walk || helm) me.y = q.y; let t = heading(on.b) - was; if (t > Math.PI) t -= 6.28318; if (t < -Math.PI) t += 6.28318; me.yaw += t; } if (upright(on.b) < 0.5 && helm) { release(); tip('Перевернуло! Плыви и держись за обломки'); } }
    if ((mark += dt) > 5) { mark = 0; if (L.some((b) => Math.hypot(...b.v) > 0.1)) sim.edited = true; }
  }
  // Стволы не пропускают корпус: он упирается, а на большой скорости ломается сам
  function trees(b) {
    if (b.wet <= 0 && !b.ground) return; for (const t of C.trees(b.x, b.z, b.R + 0.6)) { const y = C.base(t), l = local(b, { x: t.x, y: clamp(b.y, y, y + 5), z: t.z }); if (b.y > y + 6 * t.s || b.y < y - 1) continue; const k = 0.22 * t.s, a = [l.x - b.lo[0] + k, b.hi[0] - l.x + k, l.z - b.lo[1] + k, b.hi[1] - l.z + k], m = Math.min(...a); if (m <= 0) continue; const i = a.indexOf(m), n = [[1, 0], [-1, 0], [0, 1], [0, -1]][i], q = world(b, b.c[0] + n[0], b.c[1], b.c[2] + n[1]), x = q.x - b.x, z = q.z - b.z, v = b.v[0] * x + b.v[2] * z; b.x += x * Math.min(m, 0.12); b.z += z * Math.min(m, 0.12); if (v < 0) { b.v[0] -= v * x * 1.15; b.v[2] -= v * z * 1.15; if (v < -4.2) { const gone = smash(b, -v, [l.x, b.c[1], l.z]); if (gone.length) { b.parts = b.parts.filter((p) => !gone.includes(p)); for (const p of gone) lose(b, p); if (b.parts.length) regroup(b); else bodies().splice(bodies().indexOf(b), 1); return; } } } }
  }

  /* ---------- картинка ---------- */
  function draw(view, guide) {
    if (view !== seenView) { looks = new Map(); seenView = view; probe = null; } const eye = view.cam.position;
    for (const [id, o] of looks) if (!bodies().some((b) => b.id === id)) { drop(view, o); looks.delete(id); }
    for (const b of bodies()) {
      let o = looks.get(b.id); if (!o || o.rev !== b.rev || o.sim !== sim) { if (o) drop(view, o); o = { rev: b.rev, sim, all: [] }; const put = (scene, mesh, order) => { mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh); o.all.push([scene, mesh]); return mesh; };
        const m = hydroMesh([], sim.N, null, view.u, false, b.parts.filter((p) => p.kind !== 'oar')); if (m) { m.own = true; put(view.scene, m, 2); }
        o.oars = b.parts.filter((p) => p.kind === 'oar').map((p) => { const k = hydroMesh([], sim.N, null, view.u, false, [{ ...p, x: 0, y: 0, z: 0 }]); k.own = true; put(view.scene, k, 2); return { p, k }; });
        const G = (L) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(L), 3)); return g; }, quad = (L, a, c, d, e) => L.push(...a, ...c, ...d, ...a, ...d, ...e);
        o.holds = b.holds.map((h) => { const A = [], B = [], P = [], C1 = new Set(h.list.map((c) => c.join())); for (const [x, z] of h.list) { const y = h.top - 0.02, f = h.floor - 0.1; quad(A, [x, y, z], [x, y, z + 1], [x + 1, y, z + 1], [x + 1, y, z]); quad(B, [x, f, z], [x, f, z + 1], [x + 1, f, z + 1], [x + 1, f, z]); quad(P, [x, 0, z], [x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z]); for (const [i, j, p, q] of [[-1, 0, [x, z], [x, z + 1]], [1, 0, [x + 1, z], [x + 1, z + 1]], [0, -1, [x, z], [x + 1, z]], [0, 1, [x, z + 1], [x + 1, z + 1]]]) if (!C1.has([x + i, z + j].join())) quad(B, [p[0], f, p[1]], [q[0], f, q[1]], [q[0], y, q[1]], [p[0], y, p[1]]); }
          return { h, lid: put(view.wet, new T.Mesh(G(A), lid), -8), shell: put(view.wet, new T.Mesh(G(B), shell), -8), pool: put(view.wet, new T.Mesh(G(P), view.house.pool.material), -9) }; }); looks.set(b.id, o); }
      const q = world(b, 0, 0, 0); for (const [, m] of o.all) { m.position.set(q.x, q.y, q.z); m.quaternion.set(...b.q); }
      const pull = helm === b && row ? clamp(Math.abs(row.f) + Math.abs(row.r), 0, 1) : 0; o.pull = (o.pull || 0) + (pull - (o.pull || 0)) * 0.12; for (const { p, k } of o.oars) { const c = world(b, p.x, p.y, p.z), t = (S.rowP || 0) + (row?.r > 0.3 && Math.abs(row.f) < 0.3 && p.side > 0 ? Math.PI : 0), a = Math.sin(t) * 0.5 * o.pull * -(p.side || 1), z = (Math.cos(t) * 0.10 + 0.13) * o.pull * (p.side || 1); k.position.set(c.x, c.y, c.z); k.quaternion.set(...mul(mul(b.q, [0, Math.sin(a / 2), 0, Math.cos(a / 2)]), [0, 0, Math.sin(z / 2), Math.cos(z / 2)])); }
      const l = local(b, eye); for (const k of o.holds) { const h = b.holds.find((x) => x.list === k.h.list) || k.h, deep = h.water / h.area, inside = l.y < h.top && l.y > h.floor - 0.2 && h.list.some(([x, z]) => l.x >= x && l.x < x + 1 && l.z >= z && l.z < z + 1), dry = upright(b) > 0.3 && deep < h.top - h.floor - 0.05; k.lid.visible = dry && !inside; k.shell.visible = dry && inside; k.pool.visible = deep > 0.03 && upright(b) > 0.3; if (k.pool.visible) { const p = world(b, 0, h.floor + deep, 0); k.pool.position.set(p.x, p.y, p.z); } }
    }
    const g = view.partsGuide; if (g && guide) { const b = guide.body || guide.pose; if (b) { const q = guide.body ? world(b, 0, 0, 0) : b; g.position.set(q.x, q.y, q.z); g.quaternion.set(...b.q); } }
  }
  function drop(view, o) { for (const [s, m] of o.all) { s.remove(m); m.geometry.dispose(); if (m.own) m.material.dispose(); } }
  return { get busy() { return busy; }, begin(s) { sim = s; busy = false; clock = 0; release(); }, step, draw, under, block, steer, deed, ray, build, add, remove, release, climb, get list() { return bodies(); }, get helm() { return helm; } };
}
