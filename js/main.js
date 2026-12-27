import * as T from '../lib/three.min.js';
import { generateIsland, WORLD } from './island.js';
import { Sim, MAX_SPRINGS } from './sim.js';
import { View, TIERS } from './render.js';
import { Sound } from './sound.js';
import { loadIsland, saveIsland, loadMade, saveMade, resample } from './store.js';
import { KINDS, advanceHour } from './weather.js';
import { validHydro, planHydro, wallEdges, wallWidth } from './hydro.js';
import { MAX_TIMBER, MAX_PARTS, timberRay, planPart, partID, partName, partCost, floorAt, collideParts } from './timber.js';
import { REACH, MAX_HAND_CELL, treeKey, treeRay, nearPoint, planHandWall, wallCost, segmentDistance, collideWall, wallRay } from './manual.js';

const $ = (id) => document.getElementById(id), canvas = $('c');
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer:coarse)').matches;
const store = { get: (k) => { try { return localStorage.getItem('physica3d.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('physica3d.' + k, v); } catch { /* хранилище закрыто */ } } };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const fail = (t) => { $('load').classList.remove('off'); $('msg').textContent = t; $('bar').hidden = true; };
const sound = new Sound(store.get('snd') !== '0');
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

let N = +(params.get('n') || store.get('n3') || 1024); if (![256, 384, 512, 768, 1024, 1536].includes(N)) N = 1024;
let tier = +(params.get('g') ?? store.get('g2') ?? (touch ? 1 : 2)); if (![0, 1, 2, 3].includes(tier)) tier = 1;
let renderer, view, sim, island, hour = +(params.get('hour') || store.get('hour') || 9.5), clock = !params.has('hour') && store.get('clock') !== '0';
let dayMinutes=+(store.get('dayMinutes')||90); if(![30,60,90,120,180].includes(dayMinutes))dayMinutes=90;
const S = { tool: 0, hand:'dig', buildKind:'post', handDown:false, handProgress:0, handPreview:null, size: 7, speed: 1, walk: false, down: false, fresh: true, px: innerWidth / 2, py: innerHeight / 2, hover: !touch, springTap: false, ready: false, paused: false };
// Камера: облёт вокруг точки или вид от первого лица
const orb = { x: 0, y: 8, z: 0, yaw: 0.7, pitch: 0.24, dist: 1900, dt: 1900 }, LIM = WORLD * 0.47, FAR = 3800;
const me = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: -0.12, mx: 0, my: 0, bob: 0, water: 0 };
const keys = new Set(), ndc = new T.Vector2(), O = new T.Vector3(), D = new T.Vector3();

/* ---------- запуск ---------- */
function boot() {
  try { renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch { return fail('Этот браузер не поддерживает WebGL 2. Обнови браузер или открой игру на другом устройстве.'), false; }
  const gl = renderer.getContext();
  if (!gl.getExtension('EXT_color_buffer_float')) return fail('Видеокарта этого устройства не умеет считать физику воды (нет EXT_color_buffer_float). Попробуй другой браузер или устройство.'), false;
  renderer.autoClear = false; renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.toneMapping = T.NoToneMapping;
  // телефон может отобрать видеокарту у свёрнутой игры: возвращаемся сами, остров берётся из сохранения
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); S.ready = false; fail('Видеокарта сбросила игру. Сейчас запущу её заново.'); const t = Date.now(), often = t - +(store.get('lost') || 0) < 60000; store.set('lost', t);
    if (often) return tier > 0 && !params.has('g') && store.set('g2', tier - 1), fail('Видеокарта сбросила игру. Обнови страницу: качество графики я снизил.'); // второй сброс подряд: игре не хватает памяти
    const again = () => { if (document.hidden) document.addEventListener('visibilitychange', again, { once: true }); else setTimeout(() => location.reload(), 600); }; again(); });
  // если видеокарта не осилила шейдеры, один раз опускаемся на уровень ниже
  renderer.debug.onShaderError = (g, p, vs, fs) => { console.error('Шейдер не собрался', g.getProgramInfoLog(p), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)); if (tier > 0 && !params.has('g')) { store.set('g2', tier - 1); location.reload(); } else if (!broken) { broken = true; fail('Видеокарта не смогла собрать картинку. Обнови браузер или открой игру на другом устройстве.'); } }; let broken = false;
  view = new View(renderer, tier); const mode = params.get('weather') || (params.has('seed') ? 'clear' : store.get('weather') || 'auto'); view.weather.set(KINDS[mode] ? mode : 'auto'); $('sky').value = view.weather.mode; view.setHour(hour); hourUI(); resize(); return true;
}
// Увеличь GEN, если поменялась генерация: нетронутые острова тогда создаются заново, а не берутся из сохранения
const GEN = 6;
function make(n, seed, ver) { // в отдельном потоке, а если браузер его не даёт, то здесь же
  return new Promise((ok) => { let w; const here = () => { w?.terminate(); ok(generateIsland(n, seed, ver)); }; try { w = new Worker(new URL('./maker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { w.terminate(); ok(e.data); }; w.onerror = here; w.postMessage({ N: n, seed, ver }); } catch { here(); } });
}
// Реки сперва добегают до моря на грубой сетке: она в 8 раз дешевле, потом вода переносится на точную
async function flow(progress) {
  const M = N / 2, half = (src) => { const o = new Float32Array(M * M * 4); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = (j * 2 * N + i * 2) * 4, t = (j * M + i) * 4; for (let c = 0; c < 4; c++) o[t + c] = (src[k + c] + src[k + 4 + c] + src[k + N * 4 + c] + src[k + N * 4 + 4 + c]) / 4; } return o; };
  const rough = new Sim(renderer, M, { ...island, data: half(island.data), veg: half(island.veg) }); rough.erosion = 0; rough.springs = island.springs.map((s) => s.lake ? { ...s, q: 60 } : s); /* озеро сразу полное, из него течёт река */ rough.setSprings(); for (let i = 0; i < 420; i++) { rough.step(); if (i % 30 === 29) { progress(i / 420); await nextFrame(); } }
  const got = await rough.save(); rough.dispose(); if (!got) return; const R = got.data, D = island.data, top = (i, j) => { const k = (clamp(j, 0, M - 1) * M + clamp(i, 0, M - 1)) * 4; return R[k + 1] > 0.02 ? R[k] + R[k + 1] : -1e9; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 4; if (D[k] < -0.5) continue; const a = i >> 1, b = j >> 1, u = i & 1 ? 1 : -1, v = j & 1 ? 1 : -1; let s = 0, w = 0; for (const [x, y, q] of [[a, b, 9], [a + u, b, 3], [a, b + v, 3], [a + u, b + v, 1]]) { const t = top(x, y); if (t > -1e8) { s += t * q; w += q; } } D[k + 1] = Math.max(D[k + 1], w > 5 ? Math.min(s / w - D[k], 6) : 0); }
}
async function newIsland(seed, saved) {
  stopHand(); S.seed = seed; S.hydroFirst=null; S.hydroTap=null; S.hydroAim=null; S.hydroPreview=null; S.hydroPreviewKey=null;
  S.ready = false; $('load').classList.remove('off'); const bar = $('bar').firstElementChild;
  $('msg').textContent = 'Поднимаю остров со дна'; bar.style.width = '5%'; await nextFrame(); await nextFrame();
  const ver = !saved || saved.gen >= 6 ? 4 : saved.gen >= 4 ? 3 : saved.gen >= 3 ? 2 : 1; S.gen = [0, 1, 3, 5, GEN][ver]; /* перекопанный старый остров остаётся прежним */ const key = `${GEN}.${ver}:${N}:${seed}`, cache = !params.has('seed'); let made = cache ? await loadMade(key).catch(() => null) : null; const old = sim; sim = null;
  if (made) island = made; else { const job = make(N, seed, ver); view.compile(); island = await job; }
  old?.dispose(); if (!saved) { $('msg').textContent = 'Пускаю реки к морю'; if (N >= 512) await flow((k) => { bar.style.width = 15 + 45 * k + '%'; }); }
  sim = new Sim(renderer, N, island, saved); if (saved?.moved || saved?.changed === false) sim.ground = saved.data; /* сменилась точность: деревья встают на новую сетку */ sim.plant(island.trees); sim.boulders(island.rocks, saved?.rocks); indexTrees(); sim.onPick = onProbe; view.setIsland(sim, island);
  if (saved) { sim.springs.forEach((s) => { s.q = s.own ? 9 : S.gen < 3 ? 14 : s.q; }); sim.setSprings(); } applyEro(); weather(0);
  $('msg').textContent = saved ? 'Возвращаю твой остров' : 'Пускаю реки к морю';
  const total = saved ? 24 : +(params.get('warm') || (N >= 512 ? 140 : 700)), ero = sim.erosion; sim.erosion = 0.15; let t0 = performance.now();
  for (let i = 0; i < total; i++) { sim.step(); if (i % 5 === 4) { renderer.getContext().flush(); if (performance.now() - t0 > 12 || i % 20 === 19) { bar.style.width = 60 + 40 * i / total + '%'; await nextFrame(); t0 = performance.now(); } } }
  if (!saved) { const d = await sim.save(); if (d) { sim.ground = island.data = d.data; view.setIsland(sim, island); } } /* камни и деревья встают на землю, которая уже улеглась */
  if (cache && !made) { const { ver: _, soil, data, veg, trees, bushes, rocks, springs, start, shore } = island; saveMade(key, { ver, soil, data: data.slice(), veg, trees: trees.map(({ h, d, ...t }) => t), bushes, rocks, springs, start, shore }).catch(() => {}); }
  sim.erosion = ero; sim.show(); sim.show(); sim.changed = !!saved && saved.changed !== false; sim.edited = !saved; sim.readWet(); $('msg').textContent = 'Навожу красоту'; await nextFrame(); await nextFrame();
  me.x = island.start.x; me.z = island.start.z; me.look = Math.atan2(-me.x, -me.z); sim.stale(); fly = null; tick(0.016); renderer.getContext().finish(); await nextFrame(); last = saveT = performance.now(); S.ready = true; showUndo(); hydroUI(); handUI(); $('load').classList.add('off'); doSave();
}

/* ---------- кадр ---------- */
let last = 0, ema = 16, slow = 0, scale = clamp(+(store.get('sc') || 1) || 1, 0.6, 1), scaleT = 0;
function resize() { const w = innerWidth, h = innerHeight, base = Math.min(devicePixelRatio || 1, TIERS[tier].dpr); renderer.setDrawingBufferSize(w, h, base * scale); view.post.u.uSharp.value = (1 - scale) * 1.3; /* мельче картинка, сильнее резкость: мыла нет */ view.cam.aspect = w / h; view.cam.fov = w < h ? 68 : 58; view.cam.updateProjectionMatrix(); }
let bad = 1, badT = -1e9, goal = 16.7, cuts = [], rest = 25000, degT = 0;
const floor = () => view.spent ? 0.6 : 0.8; // сперва снимаем незаметные эффекты, чёткость ниже 80% только когда снимать больше нечего
function adapt(ms, now) { // цель 60 кадров: при просадке снижаем разрешение картинки, потом осторожно возвращаем
  slow = ms < 100 ? 0 : slow + 1; if (!slow || slow > 3) ema += (ms - ema) * 0.06; /* одиночный рывок не в счёт */ if (now - scaleT < 1000) return; let s = scale;
  if (ema > goal * 1.12) {
    cuts.push(ema); const n = cuts.length;
    // три раза облегчили картинку, а кадров не прибавилось: телефон сам держит 30 (экономия заряда), портить картинку незачем
    if (n >= 4 && ema > 30 && ema < 36 && Math.abs(cuts[n - 4] - ema) < 1.2) { goal = 33.4; s = Math.max(scale, 0.9); cuts = []; }
    else { if (n === 1) rest = now - badT < rest * 2 ? Math.min(rest * 2, 300000) : 25000; /* не вышло вернуть чёткость: следующую попытку откладываем */ bad = scale; badT = now; s = Math.max(floor(), scale * clamp(Math.sqrt(goal * 0.98 / ema), 0.78, 0.95)); if (scale <= 0.82 && n > 3) view.degrade(); }
  } else { cuts = []; if (goal > 20 && ema < 25) goal = 16.7;
    if (scale < 0.78 && now - degT > 8000 && now - badT > 3000 && view.degrade()) { degT = now; rest = 25000; badT = Math.min(badT, now - 15000); } // кадров хватает, но картинка мельче нужного: меняем дорогой эффект на чёткость
    if (ema < goal * 1.04 && now - badT > 6000) { s = Math.min(1, scale * 1.06); if (s > bad * 0.97 && now - badT < rest) s = scale; } }
  if (Math.abs(s - scale) > 0.01) { scale = s; resize(); } scaleT = now;
}
// Ровность: 120 кадров с рывками выглядят хуже ровных 60. Кадр не начинаем, пока видеокарта не доделала два прошлых
const pace = { prev: 0, vs: 16.7, raw: [], div: 1, n: 0, miss: 0, back: 20000, tryT: 0, gl: [], shown: 0, worst: 0, from: 0, fps: 0, gap: 0 };
function gpuBusy() { const gl = renderer.getContext(), Q = pace.gl; while (Q.length && gl.getSyncParameter(Q[0], gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(Q.shift()); return Q.length >= 2; }
function refresh(d) { const p = pace; if (d > 3 && d < 45) p.raw.push(d); if (p.raw.length >= 50) { p.raw.sort((a, b) => a - b); p.vs = p.raw[12]; p.raw = []; } } // как часто обновляется экран
function even(ms, now) { // на быстрых экранах: либо каждый кадр, либо ровно через один
  const p = pace; p.n++; if (ms > p.vs * (p.div + 0.6)) p.miss++; if (p.vs > 10) { p.div = 1; p.n = p.miss = 0; return; }
  if (p.n < 90) return; const k = p.miss / p.n; p.n = p.miss = 0;
  if (p.div === 1 && k > 0.1) { p.div = 2; if (now - p.tryT < 15000) p.back = Math.min(p.back * 2, 600000); p.tryT = now; } else if (p.div === 2 && k < 0.03 && now - p.tryT > p.back) { p.div = 1; p.tryT = now; }
}
function frame(now) {
  requestAnimationFrame(frame); const p = pace, d = now - p.prev; p.prev = now; if (!S.ready || S.paused) return; refresh(d); let ms = now - last; if (ms < p.vs * (p.div - 0.5)) return; if (gpuBusy() && ms < 250) return;
  last = now; p.shown++; p.worst = Math.max(p.worst, ms); if (now - p.from > 1000) { p.fps = Math.round(p.shown * 1000 / (now - p.from)); p.gap = Math.round(p.worst); p.shown = p.worst = 0; p.from = now; $('menu').hidden || fpsUI(); }
  ms = Math.min(200, ms); even(ms, now); adapt(ms, now); autosave(now); const k = Math.round(ms / p.vs); tick(Math.min((k > 0 && k < 5 ? k * p.vs : ms) / 1000, 0.066),ms/1000); // шаг кратен обновлению экрана: движение без дрожи
  const gl = renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (f) p.gl.push(f); gl.flush();
}
let clockT = 0;
function weather(dt) { // погода, время суток и всё, что от них зависит
  const w = view.weather, k = S.speed ? 1 : 0; w.update(dt * k); view.waves = w.wave; view.u.uRainy.value = w.wet; sim.wave = 0.35 + w.wave * 0.42; sim.rain = w.rain;
  if (!clock || !S.speed) return; hour = advanceHour(hour,dt,dayMinutes); clockT += dt; if (clockT < 1) return; clockT = 0; view.setHour(hour, true); $('menu').hidden || hourUI();
}
function tick(dt, elapsed=dt) {
  flight(dt); S.walk ? moveWalk(dt) : moveOrbit(dt); rumble(dt); view.cam.updateMatrixWorld();
  aim(); sim.pick(O, D, S.tool === 3);
  manualTick(dt);
  if (S.down && S.tool >= 1 && S.tool <= 3) { sim.brush(S.tool, S.size, dt * power(), S.fresh, S.tool === 2 ? MATS[S.mat] : null); S.fresh = false; if (S.tap) use(false); }
  sim.advance(elapsed * S.speed);
  const yaw=Math.atan2(D.z,D.x),carryPose=S.walk?{x:O.x+Math.cos(yaw)*1.05,z:O.z+Math.sin(yaw)*1.05,y:O.y-.84,yaw:yaw+Math.PI/2,pitch:.02}:null;
  sim.updateTimber(elapsed,S.speed,carryPose,getWalls());view.calm = Math.min(S.speed, 1.5);
  if (S.walk) sim.readProbe(me.x, me.z, me.x, me.z, me.x, me.z,handActive()&&S.hand==='axe'?S.handTree:null); else sim.readProbe(me.x, me.z, view.cam.position.x, view.cam.position.z, orb.x, orb.z);
  view.u.uTool.value = S.tool <= 4 && S.tool && (S.hover || S.down || S.walk) ? (S.tool === 4 ? 3 : S.tool) : 0; view.u.uR.value = S.tool === 4 ? 4 : Math.max(S.size, sim.L * 1.35); if(handActive()&&S.hand==='dig'&&$('cross').classList.contains('handOK')){view.u.uTool.value=1;view.u.uR.value=sim.L*1.05;}
  weather(elapsed);
  view.updateHydro(sim,S.hydroFirst,handActive()?S.handPreview:S.hydroPreview);view.updateManualObjects(sim,handActive()?S.partGuide:null); view.render(sim, dt); sound.update(sim, S, view, dt);
}
function rumble(dt) { // земля дрожит, когда стена воды рядом с камерой
  const w = sim.tsu; S.roar = 0; if (!w || !S.speed) return; const c = view.cam, d = Math.abs(c.position.x * w.dx + c.position.z * w.dz - w.pos), n = clamp(1 - d / (300 + w.height * 9), 0, 1) * clamp((w.pos - w.from) / 120, 0, 1); S.roar = n * n; const t = performance.now() / 1000, k = S.roar * (0.004 + w.height * 0.0001);
  c.rotation.x += Math.sin(t * 31) * k; c.rotation.y += Math.sin(t * 27 + 2) * k * 0.7;
}
function aim() {
  if (S.walk) ndc.set(0, 0); else ndc.set((S.hydroTap?.px ?? S.px) / innerWidth * 2 - 1, 1 - (S.hydroTap?.py ?? S.py) / innerHeight * 2);
  O.copy(view.cam.position); D.set(ndc.x, ndc.y, 0.5).unproject(view.cam).sub(O).normalize();
}
const groundAt = (x, z) => island.data[(clamp((z / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp((x / WORLD + 0.5) * N | 0, 0, N - 1)) * 4];
function moveOrbit(dt) {
  const v = orb.dt * 0.8 * dt, f = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')), r = (keys.has('KeyD') || keys.has('ArrowRight')) - (keys.has('KeyA') || keys.has('ArrowLeft'));
  pan(r * v, f * v); if (keys.has('KeyQ')) orb.yaw -= dt * 1.4; if (keys.has('KeyE')) orb.yaw += dt * 1.4;
  orb.dist += (orb.dt - orb.dist) * Math.min(1, dt * 10); const c = view.cam, k = Math.cos(orb.pitch);
  if (sim.ready) { const a = sim.vals; orb.y += (Math.max(a[12] + a[13], 0) + 2 - orb.y) * Math.min(1, dt * 3); }
  c.position.set(orb.x + Math.sin(orb.yaw) * k * orb.dist, orb.y + Math.sin(orb.pitch) * orb.dist, orb.z + Math.cos(orb.yaw) * k * orb.dist);
  const g = Math.max(sim.ready ? sim.vals[8] + sim.vals[9] : 0, sim.changed ? -99 : groundAt(c.position.x, c.position.z)), m = WORLD / 2, inside = Math.max(Math.abs(c.position.x), Math.abs(c.position.z)) < m;
  orb.lift = Math.max(0, (orb.lift || 0) + (Math.max(inside ? g : 0, 0) + 2.2 + view.waves * 0.5 * (inside && sim.ready ? clamp((sim.vals[9] - 3) / 6, 0, 1) : 1) - c.position.y - (orb.lift || 0)) * Math.min(1, dt * 12)); c.position.y += orb.lift;
  c.rotation.set(-Math.atan2(c.position.y - orb.y, k * orb.dist), orb.yaw, 0);
}
function pan(r, f) { const s = Math.sin(orb.yaw), c = Math.cos(orb.yaw); orb.x = clamp(orb.x + c * r - s * f, -LIM, LIM); orb.z = clamp(orb.z - s * r - c * f, -LIM, LIM); }
function moveWalk(dt) {
  const a = sim.vals, ground = a[0], depth = Math.max(0, a[1]), vx = a[4], vz = a[5], swim = clamp((depth - 0.5) / 0.9, 0, 1);
  let f = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')) - me.my, r = (keys.has('KeyD') || keys.has('ArrowRight')) - (keys.has('KeyA') || keys.has('ArrowLeft')) + me.mx;
  const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; }
  const sp = (keys.has('ShiftLeft') ? 11 : 5.5) * (1 - swim * 0.55) * (sim.carried ? .7 : 1), s = Math.sin(me.yaw), c = Math.cos(me.yaw), push = clamp(depth / 0.9, 0, 1) * 0.85;
  const from={x:me.x,z:me.z};
  me.x = clamp(me.x + ((c * r - s * f) * sp + vx * push) * dt, -LIM, LIM); me.z = clamp(me.z + ((-s * r - c * f) * sp + vz * push) * dt, -LIM, LIM);
  if (depth < 1 && a[22] < 0.4) blockTrees(ground); if (depth < 1.5) blockRocks(); blockWalls(from);collideParts(sim.parts,from,me); // поваленное дерево не мешает
  if (!sim.ready) return;
  if (me.y === 0) me.y = ground;
  const foot = Math.max(floorAt(sim.parts,me,ground), ground + depth - 1.35); // в глубокой воде плывём
  if (me.y <= foot + 0.05) { const up = (foot - me.y) * Math.min(1, dt * 14); me.y += me.y >= ground - 0.05 ? Math.min(up, 5 * dt) : up; /* накрыло водой: всплываем, а не выскакиваем */ me.vy = keys.has('Space') || me.jump ? 5.2 : 0; if (me.vy) me.y += 0.07; me.jump = false; } else me.vy -= 14 * dt;
  me.y = Math.max(me.y + me.vy * dt, Math.min(foot, me.y + 6 * dt)); if (me.y < ground - 0.5) me.y = ground;
  me.bob += Math.min(1, l) * sp * dt * (me.y < foot + 0.1 ? 1 : 0);
  view.cam.position.set(me.x, me.y + 1.72 + Math.sin(me.bob * 1.6) * 0.045 + swim * view.waves * 0.4 * clamp((depth - 3) / 6, 0, 1), me.z); view.cam.rotation.set(me.pitch, me.yaw, 0);
}

/* ---------- стволы деревьев не пускают сквозь себя ---------- */
let grid = new Map(); const gk = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
function indexTrees() { grid = new Map(); for (const t of island.trees) { const k = gk(t.x, t.z); grid.has(k) ? grid.get(k).push(t) : grid.set(k, [t]); } }
function blockRocks() { for (const t of view.rocks.L) { const dx = me.x - t.x, dz = me.z - t.z, R = t.s * Math.min(t.sx, t.sz) * 0.85 + 0.25; if (t.s < 0.7 || dx > R || dx < -R || dz > R || dz < -R) continue; const d = Math.hypot(dx, dz); if (d < R && d > 1e-3 && me.y < t.h + t.s * t.sy * 0.9) { me.x = t.x + dx / d * R; me.z = t.z + dz / d * R; } } }
function blockTrees(ground) {
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of grid.get(gk(me.x + i * 4, me.z + j * 4)) || []) {
    if(sim.felled.has(treeKey(t)))continue; const dx = me.x - t.x, dz = me.z - t.z, d = Math.hypot(dx, dz), R = 0.55; if (d < R && d > 1e-3 && Math.abs(ground - t.b) < 1.5) { me.x = t.x + dx / d * R; me.z = t.z + dz / d * R; } }
}

// Стены совпадают с физическими гранями сетки; открытый шлюз не мешает проходу.
let wallCache={sim:null,version:-1,segments:[]};
function getWalls(){
  if(wallCache.sim!==sim||wallCache.version!==sim.hydroVersion){
    const L=sim.L,w=x=>x*L-WORLD/2,segments=[];
    for(const item of sim.hydro){if(item.kind==='pump'||(item.kind==='gate'&&item.open))continue;
      const radius=wallWidth(item,L)*.5+.30;
      for(const e of wallEdges(item,sim.N))segments.push({a:{x:w(e.a[0]),z:w(e.a[1])},b:{x:w(e.b[0]),z:w(e.b[1])},crest:item.crest,radius});
    }
    wallCache={sim,version:sim.hydroVersion,segments};
  }
  return wallCache.segments;
}
function blockWalls(from){for(const seg of getWalls())collideWall(from,me,seg);}

/* ---------- ручные инструменты ---------- */
const HAND_NAMES={dig:'Копать',axe:'Рубить',log:'Бревно',wall:'Строить'};
const handActive=()=>S.walk&&!$('dock').classList.contains('open')&&!S.tool;
function stopHand(){S.handDown=false;S.handProgress=0;S.handKey=null;S.handSnapshot=false;S.handPreview=null;S.handPreviewKey=null;S.handTree=null;S.partGuide=null;S.partGuideKey=null;}
function handUI(){
  const active=handActive();$('hands').hidden=!active;document.body.classList.toggle('handMode',active);$('handBuild').hidden=!(active&&S.hand==='wall');document.body.classList.toggle('handBuildMode',active&&S.hand==='wall');
  for(const b of document.querySelectorAll('#handTools button')){const on=b.dataset.hand===S.hand;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);}
  $('act').hidden=!(S.walk&&touch&&(active||S.tool>0&&S.tool<8));$('act').textContent=active?HAND_NAMES[S.hand]:NAMES[S.tool];
  if(!active)$('cross').classList.remove('handOK');
  if(sim)$('woodStock').textContent='Дерево: '+sim.wood+(sim.carried?' · Бревно':'');
}
function selectHand(kind){if(!HAND_NAMES[kind]||!S.walk)return;stopHand();S.hand=kind;editor(false);handUI();}
function handHUD(message,ok=false,progress=0){
  if($('handHint').textContent!==message)$('handHint').textContent=message;
  const wood='Дерево: '+sim.wood+(sim.carried?' · Бревно':'');if($('woodStock').textContent!==wood)$('woodStock').textContent=wood;
  const percent=Math.round(clamp(progress,0,1)*100);$('handProgress').firstElementChild.style.width=percent+'%';$('handProgress').setAttribute('aria-valuenow',percent);
  $('cross').classList.toggle('handOK',ok);
}
function treeBase(t){const k=(clamp((t.z/WORLD+.5)*N|0,0,N-1)*N+clamp((t.x/WORLD+.5)*N|0,0,N-1))*4;return (sim.ground||island.data)[k];}
function candidateTree(groundHit,wallHit){
  let best=null,dist=REACH;
  const block=Math.min(wallHit,groundHit?Math.hypot(groundHit.x-O.x,groundHit.y-O.y,groundHit.z-O.z):Infinity);
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)for(const t of grid.get(gk(me.x+i*4,me.z+j*4))||[]){
    if(sim.felled.has(treeKey(t)))continue;
    const h=treeRay(t,O,D,treeBase(t));if(h<dist&&h<block+.15){dist=h;best=t;}
  }
  return best;
}
function manualTick(dt){
  if(!S.ready||!handActive()||!$('menu').hidden){S.handTree=null;S.handPreview=null;S.handPreviewKey=null;S.partGuide=null;S.partGuideKey=null;return;}
  const v=sim.vals,p={x:v[16],y:v[17],z:v[18]};let wallHit=Infinity;for(const seg of getWalls())wallHit=Math.min(wallHit,wallRay(seg,O,D));
  const hit=sim.ready&&v[19]>.5&&nearPoint(p,O,D)&&Math.hypot(p.x-O.x,p.y-O.y,p.z-O.z)<wallHit?p:null;
  const groundHit=hit?Math.hypot(p.x-O.x,p.y-O.y,p.z-O.z):Infinity;
  let target=null,key='',seconds=1,label='',reason='',action=S.hand,guide=null;
  const aimedBody=state=>{let body=null,dist=Math.min(wallHit,groundHit+.15);for(const b of sim.timber){if(b.state!==state)continue;const q=timberRay(b,O,D);if(q<dist){dist=q;body=b;}}return body;};
  if(S.hand==='axe'){
    if(sim.carried){S.handTree=null;target=sim.carried;key=target.id;seconds=1.25;label='Распилить бревно в руках';action='saw';}
    else {
      const trunk=aimedBody('fallen'),t=S.handTree=trunk?null:candidateTree(hit,wallHit);
      if(trunk){if(sim.timber.length>=MAX_TIMBER)reason='Освободи место для брёвен';else{target=trunk;key=trunk.id;seconds=1.3;label='Разделить ствол на брёвна';action='split';}}
      else if(!t)reason='Наведи на ствол дерева';
      else if(sim.timber.length>=MAX_TIMBER)reason='Слишком много брёвен в мире';
      else if(Math.hypot(v[24]-t.x,v[25]-t.z)>.05)reason='Проверяю дерево…';
      else if(v[27]>.40||Math.abs(v[26]-treeBase(t))>3.2)reason='Дерево уже повалено или подмыто';
      else {target=t;key=treeKey(t);seconds=2.4*t.s;label='Рубить ствол';action='fell';}
    }
  }else if(S.hand==='log'){
    S.handTree=null;
    if(sim.carried){target=sim.carried;key=target.id;seconds=.3;label='Положить бревно';action='drop';}
    else{const log=aimedBody('log');if(log){target=log;key=log.id;seconds=.45;label='Взять бревно';action='take';}else reason='Наведи на обрезанное бревно';}
  }else if(S.hand==='dig'){
    S.handTree=null;if(!hit)reason='Наведи на грунт в пределах 4,5 м';
    else if(hit.y<-3)reason='Слишком глубоко';
    else {target=hit;key='dig';seconds=.65;label='Копать грунт';}
  }else if(S.hand==='wall'){
    S.handTree=null;
    if(S.buildKind!=='wall'){
      const part=planPart(S.buildKind,hit,sim.parts,O,D);
      if(!part)reason=S.buildKind==='beam'?'Наведи между верхами двух соседних стоек':'Выбери свободное место на грунте';
      else if(part.kind==='post'&&Math.hypot(part.x-me.x,part.z-me.z)<.65)reason='Не под ногами';
      else if(sim.parts.length>=MAX_PARTS)reason='Лимит деревянных деталей';
      else{guide=part;key=partID(part);const cost=partCost(part);
        if(sim.wood<cost)reason='Нужно дерева: '+cost;else {target=part;seconds=1.45;label=partName[part.kind]+' · '+cost+' дерева';action='part';}
      }
    }else if(sim.L>MAX_HAND_CELL)reason='Для стенки повысь точность воды';
    else if(!hit||hit.y<-2)reason='Наведи на землю или мелководье';
    else{
      const s=planHandWall(hit,D,sim.L),d=segmentDistance(me,s.a,s.b),cost=wallCost(sim.L),err=validHydro(sim.hydro,s,sim.N);
      key=[s.a.x,s.a.z,s.b.x,s.b.z,s.crest].join(':');
      if(err){reason=err;key='';}else if(d<.85||d>REACH){reason='Подбери место рядом, не под ногами';key='';}
      else {if(S.handPreviewKey!==key){S.handPreview=s;S.handPreviewKey=key;}
        if(sim.wood<cost)reason='Нужно дерева: '+cost;else{target=s;seconds=2;label='Стенка · '+cost+' дерева';action='wall';}
      }
    }
  }
  if(!guide){S.partGuide=null;S.partGuideKey=null;}else if(S.partGuideKey!==key){S.partGuide=guide;S.partGuideKey=key;}
  if(S.hand!=='wall'||S.buildKind!=='wall'||!key||S.handPreviewKey!==key){S.handPreview=null;S.handPreviewKey=null;}
  if(!target||!S.handDown){S.handProgress=0;S.handKey=null;handHUD(reason||label,!!target);return;}
  if(key!==S.handKey){S.handKey=key;S.handProgress=0;}
  S.handProgress+=dt/seconds;handHUD(label,true,S.handProgress);
  if(S.handProgress<1)return;
  if(!S.handSnapshot){sim.snapshot();showUndo();S.handSnapshot=true;}
  if(action==='dig'){sim.brush(1,sim.L*1.05,.18,true,null,REACH);S.handProgress=0;return;}
  if(action==='fell'){if(sim.fellTree(target,v[26],Math.atan2(target.z-me.z,target.x-me.x))){sim.lightDirty=2;tip('Дерево падает');}}
  else if(action==='split'){if(sim.cutTrunk(target))tip('Получено два бревна');}
  else if(action==='take'){if(sim.takeLog(target))tip('Бревно в руках. Рубить — распилить; Бревно — положить');}
  else if(action==='drop'){if(sim.dropLog())tip('Бревно положено');}
  else if(action==='saw'){const count=sim.sawLog();if(count)tip('Доски в запас: +'+count);}
  else if(action==='part'){if(sim.createPart(target))tip(partName[target.kind]+' установлена');}
  else {const cost=wallCost(sim.L);if(sim.wood>=cost&&!validHydro(sim.hydro,target,sim.N)){sim.wood-=cost;sim.hydro.push(target);hydroChanged();tip('Деревянная стенка построена');}}
  stopHand();handUI();doSave();
}

/* ---------- сохранение на устройстве ---------- */
let saveT = 0, saving = false, noSave = false;
async function doSave() {
  if (saving || !S.ready || !sim.edited || params.has('seed')) return; saving = true; const s = sim, seed = S.seed; s.edited = false; // правки во время записи попадут в следующее сохранение
  try { const d = await s.save(); if (d && s === sim) await saveIsland({ ...d, seed, changed: s.changed, gen: S.gen }); else s.edited = true; } catch (e) { s.edited = true; console.warn('Не сохранилось', e); if (!noSave) { noSave = true; tip('Остров не сохраняется: в браузере нет места или включён режим инкогнито'); } } saving = false;
}
function autosave(now) { if (now - saveT > 45000 && !S.down) { saveT = now; doSave(); if (clock) store.set('hour', hour.toFixed(2)); } }

/* ---------- родники ---------- */
// Какой грунт под прицелом
const SOIL = ['глина', 'песок', 'галька'];
const MATS = { dirt: { mix: [0, 0, 0] }, sand: { mix: [0, 1, 0] }, clay: { mix: [1, 0, 0] }, gravel: { mix: [0, 0, 1] }, stone: { mix: [0, 0, 0], stone: true } }; // чем насыпать
function soilUI(v) { if ((S.tool !== 1 && S.tool !== 2) || v[19] < 0.5) return; let b = -1; for (let i = 0; i < 3; i++) if (v[24 + i] > 0.5 && (b < 0 || v[24 + i] > v[24 + b])) b = i; const t = 'тут: ' + (v[27] < 0.12 ? 'камень' : b < 0 ? 'земля' : SOIL[b]); if (t !== soilUI.t) $('soilV').textContent = soilUI.t = t; }
function onProbe(v) {
  soilUI(v);
  if(S.hydroFirst&&S.tool>=5&&S.tool<=6){S.hydroAim=v[19]>=.5?{x:v[16],y:v[17],z:v[18]}:null;updateHydroPreview();}
  if(S.hydroTap && --S.hydroTap.wait <= 0){const tap=S.hydroTap;S.hydroTap=null;if(tap.tool===S.tool && S.ready)hydroPoint(v);}
  if (!S.springTap || S.springTap-- > 1) return; S.springTap = 0;
  if (v[19] < 0.5) return; const x = v[16], z = v[18], near = sim.springs.findIndex((s) => Math.hypot(s.x - x, s.z - z) < 7);
  sim.snapshot(); showUndo(); if (near >= 0) { sim.springs.splice(near, 1); sim.setSprings(); sim.edited = true; return tip('Родник закрыт'); }
  if (sim.springs.length >= MAX_SPRINGS) return tip('Больше родников не поместится. Нажми на старый, чтобы закрыть его');
  sim.dent(); sim.springs.push({ x, z, r: 3, q: 9, own: true }); sim.setSprings(); sim.edited = true; tip('Родник забил. Нажми на него ещё раз, чтобы закрыть');
}
const placeSpring = () => { S.springTap = 3; };

/* ---------- управление ---------- */
const ptr = new Map(); let gest = null, joy = null;
const isUse = () => S.tool > 0 && S.tool < 8;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (!$('menu').hidden) { $('menu').hidden = true; if (!S.walk) return; } // касание закрывает меню, а не копает
  try { canvas.setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ }
  const p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, type: e.pointerType, moved: 0, t: performance.now() }; ptr.set(e.pointerId, p);
  if (S.walk) {
    if (e.pointerType === 'mouse') { if (document.pointerLockElement !== canvas) { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* без захвата тоже можно */ } } else if (e.button === 0) use(true); return; }
    if (!joy && e.clientX < innerWidth * 0.45) { joy = p; p.joy = true; } return;
  }
  S.px = e.clientX; S.py = e.clientY;
  if (ptr.size >= 2) { for(const v of ptr.values())v.multi=true; use(false); gest = null; return; }
  if (e.button === 0 && isUse() && !e.shiftKey) { if(S.tool>=5){p.hydro=true;return;} if (e.pointerType === 'mouse') use(true); else p.wait = setTimeout(() => { p.wait = 0; if (ptr.size === 1) use(true); }, 70); }
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptr.get(e.pointerId);
  if (S.walk) {
    if (document.pointerLockElement === canvas) { look(e.movementX * 0.0023, e.movementY * 0.0023); return; }
    if (!p) return; if (p.joy) { const dx = e.clientX - p.x0, dy = e.clientY - p.y0, l = Math.max(1, Math.hypot(dx, dy) / 46); me.mx = dx / 46 / l; me.my = dy / 46 / l; $('stick').firstElementChild.style.transform = `translate(${me.mx * 40}px,${me.my * 40}px)`; }
    else look((e.clientX - p.x) * 0.0055, (e.clientY - p.y) * 0.0055); p.x = e.clientX; p.y = e.clientY; return;
  }
  if (!p) { S.px = e.clientX; S.py = e.clientY; return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.moved += Math.abs(dx) + Math.abs(dy);
  if (ptr.size === 1) {
    S.px = e.clientX; S.py = e.clientY;
    if (!S.down && !p.wait && (p.b !== 0 || !isUse() || e.shiftKey)) { if (p.b === 1 || e.shiftKey) { const k = orb.dt * 0.0016; pan(-dx * k, dy * k); } else turn(dx, dy); }
  } else if (ptr.size === 2) {
    const [a, b] = [...ptr.values()], bef = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
    p.x = e.clientX; p.y = e.clientY; const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, d = Math.hypot(a.x - b.x, a.y - b.y), an = Math.atan2(b.y - a.y, b.x - a.x);
    orb.dt = clamp(orb.dt * bef.d / Math.max(d, 1), 12, FAR); orb.dist = orb.dt; let t = an - bef.a; if (t > Math.PI) t -= 6.2832; if (t < -Math.PI) t += 6.2832;
    if (S.tool === 0) { const k = orb.dt * 0.0018; pan(-(x - bef.x) * k, (y - bef.y) * k); orb.yaw += t; } else { turn((x - bef.x) * 1.3, (y - bef.y) * 1.3); orb.yaw += t; }
  }
  p.x = e.clientX; p.y = e.clientY;
});
const up = (e) => {
  const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId);
  if (p.hydro && e.type==='pointerup' && !ptr.size && p.moved<16 && !p.multi) { S.px=e.clientX;S.py=e.clientY;use(true); }
  if (p.joy) { joy = null; me.mx = me.my = 0; $('stick').firstElementChild.style.transform = ''; }
  if (p.wait) { clearTimeout(p.wait); p.wait = 0; if (!ptr.size && e.type === 'pointerup') { use(true); S.tap = S.down; return; /* короткое касание: ровно один мазок */ } }
  if(S.walk&&p.type!=='mouse')return;
  if (!ptr.size || S.walk && p.type === 'mouse') use(false);
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (S.walk) { setSize(S.size - Math.sign(e.deltaY)); return; } orb.dt = clamp(orb.dt * Math.exp(e.deltaY * 0.0011), 12, FAR); }, { passive: false });
addEventListener('blur', () => { keys.clear(); use(false); });
addEventListener('keydown', (e) => {
  if (e.target.matches?.('select,input,button')) return; if (e.code === 'Space') e.preventDefault(); keys.add(e.code); if (e.repeat) return;
  const d = /^Digit([1-8])$/.exec(e.code); if(d&&handActive()&&+d[1]<=4)selectHand(['dig','axe','log','wall'][+d[1]-1]);else if(d){editor(true);setTool(+d[1]);} if(e.code==='KeyE'&&handActive())use(true); if (e.code === 'KeyF' && S.ready) setWalk(!S.walk); if (e.code === 'KeyZ' && S.ready) $('undo').click();
  if (e.code === 'Escape') { $('menu').hidden = true; cancelHydro(); }
  if (e.code === 'BracketLeft') setSize(S.size - 1.5); if (e.code === 'BracketRight') setSize(S.size + 1.5);
});
addEventListener('keyup', (e) => {keys.delete(e.code);if(e.code==='KeyE'&&handActive())use(false);}); document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==canvas){use(false);keys.clear();}}); addEventListener('resize', () => view && resize());
document.addEventListener('visibilitychange', () => { S.paused = document.hidden; if (document.hidden) { ptr.clear(); joy = null; me.mx = me.my = 0; use(false); if (sim) sim.edited ||= sim.changed; doSave(); store.set('sc', scale.toFixed(2)); } sound.pause(document.hidden); last = performance.now(); });
function turn(dx, dy) { orb.yaw -= dx * 0.005; orb.pitch = clamp(orb.pitch + dy * 0.004, 0.06, 1.5); }
function look(dx, dy) { me.yaw -= dx; me.pitch = clamp(me.pitch - dy, -1.5, 1.5); }
function use(on) { if(!on){S.handDown=false;S.handProgress=0;S.handSnapshot=false;S.handKey=null;} if(handActive()){S.down=false;if(on&&S.ready){sound.start();S.handDown=true;}return;} if (on && S.tool === 4) { placeSpring(); return; } if(on && S.tool>=5 && S.tool<=7){if(S.ready&&!S.hydroTap)S.hydroTap={tool:S.tool,px:S.px,py:S.py,wait:3};return;} sound.start(); if (on && !S.down && isUse()) { S.fresh = true; sim.snapshot(); showUndo(); } S.down = on && isUse(); S.tap = false; }

/* ---------- кнопки ---------- */
const NAMES = ['', 'Копать', 'Насыпать', 'Лить', 'Родник','Дамба','Шлюз','Насос','Управление'];
const HINT = ['', 'Веди по земле, чтобы выкопать русло', 'Выбери, чем насыпать, и веди по земле', 'Держи, чтобы лить. Сколько воды, выбери ползунком', 'Нажми на землю, и там забьёт родник','Выбери два конца дамбы','Выбери два конца шлюза','Выбери водозабор и выпуск','Выбери сооружение из списка'];
let tipT; function tip(t) { if (!t) return; $('tip').textContent = t; $('tip').classList.add('show'); clearTimeout(tipT); tipT = setTimeout(() => $('tip').classList.remove('show'), 3600); }
function editor(on) { stopHand(); $('dock').classList.toggle('open', on); $('dock').inert = !on; $('edit').classList.toggle('on', on); $('edit').setAttribute('aria-expanded', on); if (!on) setTool(0);handUI(); }
$('edit').addEventListener('click', () => {editor(!$('dock').classList.contains('open'));$('edit').blur();});
function setTool(t) { if (t === S.tool) t = 0; /* повторное нажатие снимает выбор */ S.tool = t; S.down = false; cancelHydro(); setHydroRange(); hydroUI(); document.querySelectorAll('#tools button').forEach((b) => { b.classList.toggle('on', +b.dataset.t === t); b.setAttribute('aria-pressed', +b.dataset.t === t); }); $('sizeBox').hidden = t < 1 || t > 3; $('mats').hidden = t !== 2; $('powBox').hidden = t < 1 || t > 3; powUI(); $('act').textContent = NAMES[t]; $('act').hidden = !(S.walk && touch && t > 0 && t < 8); tip(HINT[t] + (touch && t && !S.walk && !store.get('two') ? '. Двумя пальцами крутишь камеру' : '')); if (touch && t) store.set('two', 1); handUI(); }
// Строительство по двум точкам. Кнопка «Управление» действует на выбранный объект.
let hydroHeight=5, hydroRate=30,hydroLength=0;
function cancelHydro(){ S.hydroFirst=null;S.hydroTap=null;S.hydroAim=null;S.hydroPreview=null;S.hydroPreviewKey=null; if($('hydroCancel')) $('hydroCancel').hidden=true; }
function setHydroRange(){
  const p=S.tool===7,r=$('hydroValue');r.min=p?5:1;r.max=p?500:30;r.step=p?5:1;r.value=p?hydroRate:hydroHeight;
  $('hydroLengthBox').hidden=p; $('hydroLabel').textContent=p?'Расход насоса':hydroLength?'Высота от первой точки':'Высота над берегами';$('hydroV').textContent=r.value+(p?' м³/с':' м');
}
function hydroUI(selected){
  const mode=S.tool,items=sim?.hydro||[],list=$('hydroList');$('hydroBox').hidden=mode<5;
  $('hydroBuild').hidden=mode===8;$('hydroManage').hidden=mode!==8;
  $('hydroCancel').hidden=!S.hydroFirst;
  $('hydroHint').textContent=mode===7?(S.hydroFirst?'2. Укажи место выпуска воды':'1. Укажи место водозабора'):(S.hydroFirst?(hydroLength?'2. Укажи направление стены':'2. Укажи второй конец стены'):'1. Укажи первый конец стены');
  const old=selected??list.value;list.replaceChildren();for(let i=0;i<items.length;i++){const o=document.createElement('option');o.value=i;const s=items[i];o.textContent=(s.hand?'Стенка':({dam:'Дамба',gate:'Шлюз',pump:'Насос'}[s.kind]))+' '+(i+1);list.append(o);}
  if(items.length) list.value=Math.min(+old||0,items.length-1);const s=items[+list.value];
  $('hydroToggle').hidden=!s||s.kind==='dam';$('hydroDelete').disabled=!s;
  $('hydroInfo').textContent=!s?'Сооружений пока нет':s.kind==='pump'?(s.on?(sim.activePumps.has(+list.value)?'Работает: ':'Неактивен на текущей сетке: '):'Выключен: ')+s.rate+' м³/с':(s.kind==='gate'?(s.open?'Открыт. ':'Закрыт. '):'')+'Гребень: '+s.crest.toFixed(1)+' м над морем';
  if(s)$('hydroToggle').textContent=s.kind==='gate'?(s.open?'Закрыть':'Открыть'):(s.on?'Выключить':'Включить');
}
function hydroChanged(){sim.setHydro();sim.changed=sim.edited=true;sim.lightDirty=2;sim.readWet();showUndo();hydroUI();doSave();}
function updateHydroPreview(){
  if(!S.hydroFirst||!S.hydroAim||S.tool<5||S.tool>6||(!hydroLength&&S.hydroAim.y<-6)){S.hydroPreview=null;S.hydroPreviewKey=null;return;}
  const s=planHydro(S.tool===5?'dam':'gate',S.hydroFirst,S.hydroAim,hydroHeight,hydroRate,hydroLength);
  const key=[s.kind,Math.round(s.b.x/sim.L),Math.round(s.b.z/sim.L),Math.round(s.crest*4)].join(':');
  if(key===S.hydroPreviewKey)return;
  S.hydroPreviewKey=key;S.hydroPreview=validHydro(sim.hydro,s,sim.N)?null:s;
}
function hydroPoint(v){
  if(v[19]<.5){tip('Точка вне карты');return;}
  const b={x:v[16],y:v[17],z:v[18]},kind=['dam','gate','pump'][S.tool-5];
  if(!kind)return;
  if(b.y < -6 && !(S.hydroFirst&&hydroLength&&kind!=='pump')){tip('Сооружения работают на суше и мелководье');return;}
  if(!S.hydroFirst){S.hydroFirst=b;hydroUI();return;}
  const a=S.hydroFirst,s=planHydro(kind,a,b,hydroHeight,hydroRate,hydroLength);
  const err=validHydro(sim.hydro,s,sim.N);if(err){tip(err);return;}
  sim.snapshot();sim.hydro.push(s);cancelHydro();hydroChanged();tip(NAMES[S.tool]+' построен'+(S.tool===5?'а':'')+'; управление — в редакторе');
}
$('hydroValue').addEventListener('input',e=>{const value=+e.target.value;if(S.tool===7)hydroRate=value;else hydroHeight=value;$('hydroV').textContent=value+(S.tool===7?' м³/с':' м');updateHydroPreview();});
$('hydroLength').addEventListener('input',e=>{hydroLength=+e.target.value;$('hydroLengthV').textContent=hydroLength?hydroLength+' м':'По точкам';setHydroRange();hydroUI();updateHydroPreview();});
$('hydroCancel').addEventListener('click',()=>{cancelHydro();hydroUI();});
$('hydroList').addEventListener('change',()=>hydroUI());
$('hydroToggle').addEventListener('click',()=>{if(!S.ready)return;const i=+$('hydroList').value,s=sim.hydro[i];if(!s||s.kind==='dam')return;sim.snapshot();if(s.kind==='gate')s.open=!s.open;else s.on=!s.on;hydroChanged();hydroUI(i);});
$('hydroDelete').addEventListener('click',()=>{if(!S.ready)return;const i=+$('hydroList').value;if(!sim.hydro[i])return;sim.snapshot();sim.hydro.splice(i,1);hydroChanged();});
function setMat(m) { S.mat = m; document.querySelectorAll('#mats button').forEach((b) => { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-pressed', b.dataset.m === m); }); }
document.querySelectorAll('#mats button').forEach((b) => b.addEventListener('click', () => { setMat(b.dataset.m); store.set('mat', S.mat); })); setMat(MATS[store.get('mat')] ? store.get('mat') : 'dirt');
// Сила инструмента: для воды это объём в секунду, он не зависит от размера пятна; для земли скорость
const POW = { 1: 50, 2: 50, 3: 62 }; for (const t in POW) POW[t] = clamp(+(store.get('pow' + t) ?? POW[t]) || 0, 0, 100);
const flowQ = () => 5 * 600 ** (POW[3] / 100); // от 5 до 3000 кубометров в секунду
function power() { if (S.tool !== 3) return 5 * 6 ** (POW[S.tool] / 50 - 1); const R = Math.max(S.size, sim.L * 1.35); return Math.min(30, flowQ() / (1.2 * Math.PI * R * R / 3)); }
function powUI() { if (!POW[S.tool] && POW[S.tool] !== 0) return; $('pow').value = POW[S.tool]; $('powN').textContent = S.tool === 3 ? 'Вода' : 'Скорость'; const q = flowQ(), n = q < 20 ? Math.round(q) : q < 200 ? Math.round(q / 5) * 5 : Math.round(q / 50) * 50; $('powV').textContent = S.tool === 3 ? `${n.toLocaleString('ru')} м³/с` : `×${(6 ** (POW[S.tool] / 50 - 1)).toFixed(1).replace('.', ',')}`; }
$('pow').addEventListener('input', (e) => { POW[S.tool] = +e.target.value; powUI(); store.set('pow' + S.tool, POW[S.tool]); });
function setSize(v) { S.size = clamp(v, 2.5, 26); $('size').value = S.size; }
function setWalk(on) {
  stopHand();if(!on&&sim?.carried)sim.dropLog(); S.walk = on; use(false); if(on)editor(false); $('walk').textContent = on ? 'Сверху' : 'Пешком'; $('walk').classList.toggle('on', on); $('cross').hidden = !on; $('stick').hidden = !(on && touch); $('act').hidden = !(on && touch && S.tool > 0 && S.tool < 8); $('jump').hidden = !(on && touch);
  if (on) { me.y = 0; sim.stale(); me.yaw = orb.yaw; if (me.look !== undefined) { me.yaw = me.look; me.pitch = -0.12; me.look = undefined; } else { me.x = orb.x; me.z = orb.z; } if (S.size > 8) setSize(4); tip(touch ? 'Выбери инструмент снизу и удерживай кнопку действия' : 'WASD — идти, 1–4 — инструменты, удерживай ЛКМ или E'); }
  else { document.exitPointerLock?.(); orb.x = me.x; orb.z = me.z; orb.yaw = me.yaw; orb.dt = Math.min(orb.dt, 90); orb.dist = 20; orb.lift = 0; orb.pitch = 0.5; }
  handUI();
}
const ERO = [[0, 'выключен'], [1, 'обычный'], [4, 'сильный'], [12, 'бешеный']];
function applyEro() { const e = ERO[+$('ero').value]; $('eroV').textContent = e[1]; if (sim) sim.erosion = e[0]; }
document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => setTool(+b.dataset.t)));
$('size').addEventListener('input', (e) => { S.size = +e.target.value; });
$('ero').value = store.get('ero') ?? 1; $('ero').addEventListener('input', () => { applyEro(); store.set('ero', $('ero').value); });
$('menuB').addEventListener('click', () => { use(false); $('menu').hidden = !$('menu').hidden; fpsUI(); });
function fpsUI() { const p = pace; $('fps').textContent = p.fps ? `Нарисовано ${p.fps} кадров за секунду (экран ${Math.round(1000 / p.vs)} Гц)\nСамый долгий кадр ${p.gap} мс, чёткость ${Math.round(scale * 100)}%` : ''; const w = view.weather, v = Math.round(w.vec.z * 7); $('windV').textContent = `${KINDS[w.kind].name}. Ветер ${w.side}, ${v} м/с`; }
$('walk').addEventListener('click', () => { if (S.ready) setWalk(!S.walk); $('walk').blur(); });
$('speed').addEventListener('click', () => { S.speed = { 1: 3, 3: 8, 8: 0, 0: 1 }[S.speed]; $('speed').textContent = S.speed ? `Время ×${S.speed}` : 'Пауза'; $('speed').classList.toggle('on', S.speed !== 1); });
$('tsu').addEventListener('click', () => { $('menu').hidden = true; tsunami(24); }); $('mega').addEventListener('click', () => { $('menu').hidden = true; tsunami(62); });
function tsunami(high) { // волна приходит с той стороны, где берег ближе всего к камере; сверху камера сама встаёт лицом к морю
  if (sim.tsu) return tip('Одна большая волна уже идёт');
  const p = S.walk ? me : Math.hypot(orb.x, orb.z) > 150 ? orb : island.start, l = Math.hypot(p.x, p.z) || 1, ox = p.x / l, oz = p.z / l, hAt = (r) => island.data[(clamp(((oz * r) / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp(((ox * r) / WORLD + 0.5) * N | 0, 0, N - 1)) * 4];
  let r = WORLD * 0.49; while (r > 100 && hAt(r) < 0.6) r -= 4;
  const mega = high > 30; sim.snapshot(); showUndo(); /* разрушения можно отменить */ sim.tsunami(-ox, -oz, -r - (mega ? 900 : 620), -r, high); tip(mega ? 'Море уходит от берега. Идёт волна в 60 метров, беги в горы!' : 'Море отступает. Идёт цунами!');
  if (S.walk) return; const x = ox * (r - 10), z = oz * (r - 10), yaw = Math.atan2(-ox, -oz); let best = null; // ищем место, откуда берег не загорожен холмами
  for (const pitch of [0.2, 0.3, 0.42]) for (const a of [0.45, -0.45, 0.8, -0.8, 0.1, 1.1, -1.1]) { if (best) break; let ok = true; for (let d = 40; d <= 250 && ok; d += 8) ok = groundAt(x + Math.sin(yaw + a) * Math.cos(pitch) * d, z + Math.cos(yaw + a) * Math.cos(pitch) * d) + 9 < Math.sin(pitch) * d + 2; /* камера видит берег */ if (ok) best = [a, pitch]; }
  const [a, pitch] = best || [0.45, 0.6]; fly = { x, z, yaw: yaw + a, pitch, dist: mega ? 420 : 235, t: 0 };
}
let fly = null; for (const e of ['pointerdown', 'wheel', 'keydown']) addEventListener(e, () => { fly = null; }, { passive: true, capture: true });
function flight(dt) {
  if (!fly || S.walk) { fly = null; return; } fly.t += dt; const k = 1 - Math.exp(-dt * 1.6); let a = (fly.yaw - orb.yaw) % (Math.PI * 2); if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2;
  orb.x += (fly.x - orb.x) * k; orb.z += (fly.z - orb.z) * k; orb.yaw += a * k; orb.pitch += (fly.pitch - orb.pitch) * k; orb.dt += (fly.dist - orb.dt) * k; if (fly.t > 5) fly = null;
}
let sure = -1e9;
$('fresh').addEventListener('click', () => {
  if (performance.now() - sure > 4000) { sure = performance.now(); $('fresh').textContent = 'Этот остров пропадёт. Нажми ещё раз'; setTimeout(() => { $('fresh').textContent = 'Новый остров'; }, 4000); return; }
  sure = -1e9; $('fresh').textContent = 'Новый остров'; $('menu').hidden = true; if (S.walk) setWalk(false); newIsland((Math.random() * 1e9) | 0).catch((e) => { console.error(e); fail('Не получилось создать остров: ' + e.message); }); });
$('undo').addEventListener('click', () => { if (S.ready && sim.restore()) { S.down = false; stopHand(); handUI();cancelHydro(); hydroUI(); tip('Вернул как было'); showUndo(); } });
function showUndo() { $('undo').disabled = !sim.undo.length; }
const sndUI = () => { $('snd').textContent = sound.on ? 'Выключить звук' : 'Включить звук'; };
$('snd').addEventListener('click', () => { sound.toggle(); store.set('snd', sound.on ? 1 : 0); sndUI(); }); sndUI();
$('gfx').value = tier; $('gfx').addEventListener('change', (e) => { store.set('g2', e.target.value); busy('Меняю графику', () => { // остров и вода остаются на месте, меняется только рисование
  tier = +e.target.value; const old = view; view = new View(renderer, tier); view.weather = old.weather; view.cam.position.copy(old.cam.position); view.cam.rotation.copy(old.cam.rotation); view.waves = old.waves; old.dispose(); view.setHour(hour); view.setIsland(sim, island); scale = 1; cuts = []; bad = 1; badT = -1e9; rest = 25000; goal = 16.7; ema = 16; resize(); tick(0.001); }); });
async function busy(text, work) { if (!S.ready) return; S.ready = false; $('msg').textContent = text; $('bar').firstElementChild.style.width = '50%'; $('load').classList.remove('off'); await nextFrame(); await nextFrame(); try { await work(); renderer.getContext().finish(); last = performance.now(); scaleT = last + 1500; S.ready = true; $('load').classList.add('off'); } catch (e) { console.error(e); fail('Не получилось: ' + e.message); } }
$('hour').addEventListener('input', (e) => { hour = +e.target.value; view.setHour(hour); hourUI(); }); $('hour').addEventListener('change', () => store.set('hour', hour));
$('dayMinutes').value=dayMinutes; $('dayMinutes').addEventListener('change',e=>{dayMinutes=+e.target.value;store.set('dayMinutes',dayMinutes);});
const clockUI = () => { $('clock').textContent = clock ? 'Остановить время суток' : 'Пустить время суток'; }; clockUI(); $('clock').addEventListener('click', () => { clock = !clock; store.set('clock', clock ? 1 : 0); clockUI(); });
$('sky').addEventListener('change', (e) => { view.weather.set(e.target.value); store.set('weather', e.target.value); });
function hourUI() { if (document.activeElement !== $('hour')) $('hour').value = hour; const m = Math.floor(hour * 60 + 0.01); $('hourV').textContent = `${m / 60 | 0}:${String(m % 60).padStart(2, '0')}`; }
$('qual').value = N; $('qual').addEventListener('change', async (e) => { const n = +e.target.value; store.set('n3', n); if (!S.ready) return location.reload(); const d = sim.changed || sim.springs.some((s) => s.own) ? await sim.save() : null, walk = { x: me.x, y: 0, z: me.z }; N = n; await newIsland(S.seed, d && { ...resample(d, n), changed: true, gen: S.gen }).catch((x) => { console.error(x); fail('Не получилось сменить точность: ' + x.message); }); Object.assign(me, walk); me.look = undefined; });
$('handPart').addEventListener('change',e=>{S.buildKind=e.target.value;stopHand();e.target.blur();});
document.querySelectorAll('#handTools button').forEach(b=>b.addEventListener('click',()=>{selectHand(b.dataset.hand);b.blur();}));
$('act').addEventListener('pointerdown', (e) => { e.preventDefault(); $('act').setPointerCapture(e.pointerId); use(true); }); for (const t of ['pointerup', 'pointercancel','lostpointercapture']) $('act').addEventListener(t, () => use(false));
$('jump').addEventListener('pointerdown', (e) => { e.preventDefault(); me.jump = true; });
const full = () => document.fullscreenElement; $('full').hidden = !document.fullscreenEnabled; $('full').addEventListener('click', () => { (full() ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); }); document.addEventListener('fullscreenchange', () => { $('full').textContent = full() ? 'Выйти из полного экрана' : 'Во весь экран'; });
// ползунок отпускает клавиатуру, иначе стрелки крутят его, а не камеру
document.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('change', () => r.blur()));
$('help').textContent = touch ? 'Один палец крутит камеру, два двигают и приближают.\nИнструменты лежат в «Редакторе»: выбери один, и палец начнёт работать. Нажми на него ещё раз, чтобы убрать.' : 'Левая кнопка: инструмент. Правая: крутить камеру. Колесо: ближе и дальше. WASD: двигаться. Пешком: 1–4 — ручные инструменты, удерживай ЛКМ или E. Редактор: 1–8, [ и ]: размер. F: пешком, Z: отменить.';
setTool(0);

if (boot()) {
  window.game = { S, doSave, orb, me, tick, setWalk, setTool, selectHand, get sim() { return sim; }, get view() { return view; }, get island() { return island; }, aim };
  const start = async () => {
    const saved = params.has('seed') ? null : await loadIsland(N).catch(() => null);
    if (saved?.changed === false && (saved.gen !== GEN || saved.moved)) return newIsland(saved.seed);
    if (saved) { try { return await newIsland(saved.seed, saved); } catch (e) { console.warn(e); } }
    return newIsland(+(params.get('seed') || 9));
  };
  start().then(() => { if (!params.has('still')) requestAnimationFrame(frame); }, (e) => { console.error(e); fail('Не получилось запустить игру: ' + e.message); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
