import {layerAt,bins,rocks} from './geology.js';
// Человек под землёй: связывает расчёт из cave.js с ходьбой, киркой, водой, звуком и сохранением.
import { WORLD } from './island.js';
import { Cave, bite } from './cave.js';
import { hollows } from './cave-grow.js';
import { caveAir } from './climate.js';
const hyp = Math.hypot, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), soft_ = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const R = 72, GIRTH = 0.36, STEP_UP = 0.62, ARM = 3.4, AIR = 30, BURN = 180; // видно и считается вокруг человека; полуширина; ступенька; длина руки; воздуха под водой; факел горит, секунд
export const PARTS = { post: { name: 'Крепь', wood: 2 }, ladder: { name: 'Лестница', wood: 2 }, torch: { name: 'Факел', wood: 1 } };
const DIRT = [0.20, 0.13, 0.07], ROCK = [0.36, 0.35, 0.33], WATER = [0.72, 0.84, 0.90];
// G: общие вещи из main.js. sim, view, life приходят функциями, потому что остров может смениться
export function caveWorld(G) {
  const { me, S, sound, tip, kick, keys } = G; let sim = null, cave = null, P = null, busy = false, patchT = 0, waterT = 0, strainT = 0, tableT = 0, oldT = 0, dripT = 3, warnT = 0, saidT = 0, L = 5.25, eye = 1.72, air = AIR, burn = 0, sinks = new Map(), table = null, hintT = 0;
  // Карта вокруг человека: земля, вода, почва. Видеокарта отвечает с задержкой, поэтому вне её берём запись острова
  const inside = (x, z) => { if (!P) return null; const u = (x + WORLD / 2) / L - 0.5 - P.i, v = (z + WORLD / 2) / L - 0.5 - P.j, i = Math.floor(u), j = Math.floor(v); return i >= 0 && j >= 0 && i < P.n - 1 && j < P.n - 1 ? { k: j * P.n + i, f: u - i, t: v - j } : null; };
  const read = (x, z, c) => { const q = inside(x, z); if (!q) return null; const A = P.A, n = P.n * 4, k = q.k * 4 + c; return (A[k] * (1 - q.f) + A[k + 4] * q.f) * (1 - q.t) + (A[k + n] * (1 - q.f) + A[k + n + 4] * q.f) * q.t; };
  const bed = (x,z) => read(x,z,0) ?? G.ground(x,z);
  const depthAt = (x,z) => read(x,z,1);
  // На берегу интерполяция глубины даёт воду даже высоко над морем.
  // Ограничиваем её отметкой свободной поверхности только мокрых узлов.
  function shore(x,z){
    const q=inside(x,z), d=depthAt(x,z);
    if(!q || d<=.03)return 0;
    let level=0, total=0;
    for(const i of [0,1])for(const j of [0,1]){
      const a=4*(q.k+i+j*P.n), w=(i?q.f:1-q.f)*(j?q.t:1-q.t);
      if(P.A[a+1]>.03){level+=w*(P.A[a]+P.A[a+1]);total+=w;}
    }
    return total?Math.max(0,Math.min(d,level/total-bed(x,z))):0;
  }
  const ground = (x, z) => bed(x,z) + (sim?.earth?.at(x,z) || 0);
  const cell = (x, z) => P ? (clamp(Math.floor((z + WORLD / 2) / L) - P.j, 0, P.n - 1) * P.n + clamp(Math.floor((x + WORLD / 2) / L) - P.i, 0, P.n - 1)) : -1;
  const loose=(x,z)=>Math.max(0,read(x,z,3)??2);
  const nativeSoil=(x,z,offset)=>{
    const h=loose(x,z), original=G.originalSoil?.(x,z)??[bed(x,z),h];
    return layerAt(x,z,Math.max(0,Math.max(0,original[1]-h,original[0]-bed(x,z))-offset),Math.max(h,original[1]),G.materialAt?.(x,z));
  };
  function layer(x,y,z){
    const fill=sim.earth?.cover(x,z,Math.max(0,ground(x,z)-y));
    return fill||nativeSoil(x,z,y-bed(x,z));
  }
  const surface=(x,z)=>layer(x,ground(x,z),z);
  const sandy=(x,z)=>surface(x,z).id===1;
  const soft=s=>!layer(s.x,s.c,s.z).hard;
  const F = (x, y, z) => Math.max(cave.sd(x, y, z), y - ground(x, z)); // воздух пещеры и воздух над землёй вместе
  const under = () => S.walk && S.under, who = () => S.walk ? me : G.orb; // вокруг чего считаем: человек или точка под камерой
  function refresh(dt) {
    if (busy || (patchT -= dt) > 0 || !sim.ready) return; patchT = 0.3; const N = sim.N, n = Math.min(N, Math.ceil(2 * (R + 6) / sim.L) + 3), p = who(), i = clamp(Math.floor((p.x + WORLD / 2) / sim.L) - (n >> 1), 0, N - n), j = clamp(Math.floor((p.z + WORLD / 2) / sim.L) - (n >> 1), 0, N - n), A = new Float32Array(n * n * 4), s = sim; busy = true;
    const owner = cave;
    flush();
    s.patch(i, j, n, A).then((ok) => {
      if (owner !== cave) return;
      busy = false;
      if (!ok) return;
      // Пока видеокарта читала участок, часть воды могла уйти в шахту.
      for (const [q, delta] of sinks) {
        const x = q % N - i, z = Math.floor(q / N) - j;
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        const k = (z * n + x) * 4 + 1;
        A[k] = Math.max(0, A[k] + delta);
      }
      if (!P || P.i !== i || P.j !== j) tableT = 0;
      P = { i, j, n, A }; L = s.L;
    });
  }
  // Грунтовые воды: у рек и моря стоят вровень с ними, в стороне глубже
  function tables() { const n = P.n, A = P.A, T = table?.length === n * n ? table : table = new Float32Array(n * n), d = 0.22 * L; for (let k = 0; k < n * n; k++) T[k] = Math.max(-0.4, A[k * 4 + 1] > 0.08 ? A[k * 4] + A[k * 4 + 1] : A[k * 4] - 26); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (i) T[k] = Math.max(T[k], T[k - 1] - d); if (j) T[k] = Math.max(T[k], T[k - n] - d); } for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; if (i < n - 1) T[k] = Math.max(T[k], T[k + 1] - d); if (j < n - 1) T[k] = Math.max(T[k], T[k + n] - d); } }
  const sources=new Map();
  function sourceAt(x,z){
    const q=inside(x,z);
    if(!q)return {left:0};
    let k=q.k, best=0;
    for(const i of [0,1])for(const j of [0,1]){
      const a=q.k+i+j*P.n;
      const volume=P.A[4*a+1]*(i?q.f:1-q.f)*(j?q.t:1-q.t);
      if(volume>best){best=volume;k=a;}
    }
    if(!sources.has(k))sources.set(k,{k,left:Math.max(0,P.A[4*k+1])*L*L});
    return sources.get(k);
  }
  const env = { outside: (x, z) => { const k = cell(x, z); if(k<0)return null;
      const h=ground(x,z), delta=sim.earth?.at(x,z,sim.earth.water)||0;
      const d=delta ? Math.max(0,depthAt(x,z)+delta) : shore(x,z);
      return {h,d,source:d>.03?sourceAt(x,z):null}; }, table: (x, z) => { const k = cell(x, z); return k < 0 || !table || table.length !== P.n * P.n ? -99 : Math.min(table[k], P.A[k * 4] + P.A[k * 4 + 1]); }, soft, seep:s=>layer(s.x,s.f,s.z).seep,
    give: (x, z, v, source) => { const k = v<0 && source ? source.k : cell(x, z); if (k < 0) return; const m = v / (L * L); P.A[k * 4 + 1] = Math.max(0, P.A[k * 4 + 1] + m); const q = (P.j + Math.floor(k / P.n)) * sim.N + P.i + k % P.n; sinks.set(q, (sinks.get(q) || 0) + m); } };
  function flush(all = false) { if (!sinks.size) return; const out = []; for (const [q, m] of sinks) if (all || Math.abs(m) > 2e-4) { out.push([q % sim.N, Math.floor(q / sim.N), m]); sinks.delete(q); } if (out.length) sim.sink(out); }
  const near = (x, z, r = 30) => clamp(1 - hyp(x - me.x, z - me.z) / r, 0, 1);
  function dust(x, y, z, n, floor, k = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 1.6 * k * Math.random(); G.view().dust.emit({ x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0.5 * Math.random(), size: 0.35 + 0.5 * k * Math.random(), grow: 0.9, life: 1.6 + 2 * Math.random(), alpha: 0.45, sink: 0.3, drag: 1.8, floor, color: [0.30, 0.25, 0.20] }); } }
  // Земля провалилась или ушла из-под корней: дерево падает
  function trees(x, z, r) { for (const t of G.trees(x, z, r + 1)) { const y = G.base(t); if (cave.sd(t.x, y - 0.35, t.z) > 0.05 && cave.sd(t.x, y - 1, t.z) > 0 && sim.fellTree(t, y, Math.atan2(z - t.z, x - t.x))) { sim.lightDirty = 2; sound.hit('crack', near(x, z)); } } }
  // Пласты следуют карте пород острова. Предел пролёта указан в метрах от опоры.
  function collapse(dt) {
    const loads = new Map();
    for (const p of sim.parts || []) {
      if (p.onIce || Math.abs(p.x - cave.bx) > R + 2 || Math.abs(p.z - cave.bz) > R + 2) continue;
      const weight = p.mat === 'rock' ? 0.32 : p.kind === 'panel' ? 0.13 : 0.06;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const key = (Math.floor(p.x) + i) * 8192 + Math.floor(p.z) + j;
        loads.set(key, (loads.get(key) || 0) + weight / (1 + i*i + j*j));
      }
    }
    function roof(s) {
      const cover = s.h - s.c;
      const load = cover < 3 ? Math.min(1.5, loads.get(s.i * 8192 + s.k) || 0) * (1 - cover / 3) : 0;
      const rock = layer(s.x, s.c, s.z, cover);
      if(!rock.hard)return {looseSpan:rock.span,load:load*rock.density/1600,sand:rock.id===1};
      return load ? { span: rock.span, load } : rock;
    }
    const q = cave.strain(dt, soft, Math.random, roof); if (!q) return; if (q.warn) { const w = q.warn, k = near(w.x, w.z, 14); if (!k || performance.now() < warnT) return; warnT = performance.now() + 900 + 1400 * Math.random(); sound.hit('stone', k * 0.5); sound.hit('creak', k * 0.4, 0.1); G.view().held.burst(w.x, w.c - 0.05, w.z, soft(w) ? DIRT : ROCK, 7, 0.5, 0.03, w.f); if (hyp(w.x - me.x, w.z - me.z) < 5 && performance.now() > saidT) { saidT = performance.now() + 9000; tip(layer(w.x,w.c,w.z).id===1 ? 'Песок осыпается! Поставь крепь или отойди' : 'Свод трещит! Уходи или поставь крепь'); navigator.vibrate?.([60, 50, 60]); } return; }
    const s = q.fall, earth = soft(s), f = cave.fall(s, s.h), k = near(f.x, f.z, 60); sound.hit('thud', k); sound.hit('roar', k * 0.6); sound.hit('stone', k, 0.12); G.view().held.burst(f.x, f.y, f.z, earth ? DIRT : ROCK, 40, 1.6, 0.09, f.f); dust(f.x, f.f + 0.8, f.z, 14, f.f, 1.6); kick(0.05 * near(f.x, f.z, 20)); trees(f.x, f.z, 2); G.changed();
    if (S.walk && hyp(f.x - me.x, f.z - me.z) < 1.5 && me.y < f.y && me.y > f.f - 3) { navigator.vibrate?.(300); const l = G.life(); if (l) l.hurt(clamp(f.v * (earth ? 9 : 16), 8, 45), 'cave'); tip(earth ? 'Тебя присыпало землёй! Ставь крепь через каждые два метра' : 'Свод рухнул! Широкие залы держит только крепь'); }
    else if (k > 0.4) tip(f.open ? 'Свод рухнул до самого верха: теперь тут провал' : 'Рядом обвалился свод');
  }
  function drops(dt) { if (!under() || (dripT -= dt) > 0) return; dripT = 1.2 + 4 * Math.random(); const L_ = cave.fangs.filter((q) => !q.up && hyp(q.x - me.x, q.z - me.z) < 12); if (!L_.length) return; const q = L_[Math.random() * L_.length | 0], s = cave.near(q.x, q.y - 0.6, q.z); if (!s) return; G.view().held.burst(q.x, q.y - q.l, q.z, WATER, 1, 0.02, 0.014, cave.level(s)); sound.hit('drip', 0.7 * near(q.x, q.z, 14), 0.5); }
  const api = {
    terrainChanged(){patchT=0;oldT=5;},
    surface, loose, nativeSoil,
    get cave() { return cave; }, get patch() { return P; }, ground,
    // Пещеры ищем, пока идёт загрузка. Старые острова без записи о пещерах получают их тоже
    seek(island, data, N, seed, saved) {
      if (saved?.cave?.keys) return Promise.resolve(saved.cave); const busy = []; for (const t of island.trees) busy.push(t.x, t.z, 1.6); for (const t of island.rocks) busy.push(t.x, t.z, 1 + t.s); for (const p of saved?.manual?.parts || []) busy.push(p.x, p.z, 25); for (const s of saved?.springs || island.springs) busy.push(s.x, s.z, 12);
      const o = { data: data.slice(), N, seed, busy }; return new Promise((ok) => { let w; const here = () => { w?.terminate(); try { ok(hollows(o)); } catch (e) { console.warn('Пещеры не построены', e); ok(null); } }; try { w = new Worker(new URL('./maker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { w.terminate(); ok(e.data); }; w.onerror = here; w.postMessage({ caves: o }); } catch { here(); } });
    },
    begin(s, saved) { sim = s; P = null; busy = false; patchT = waterT = strainT = tableT = 0; sinks = new Map(); table = null; S.under = null; S.muff = 0; eye = 1.72; air = AIR; L = s.L; burn = Math.max(0, +saved?.burn || 0); cave = s.cave = new Cave(saved); cave.wetRev = 0; },
    save() { flush(true); return { ...cave.save(), burn }; },
    get air() { return air; },
    get under() { return !!under(); },
    // Подземная физика ног нужна и в открытой яме. Укрытие определяем по голове и своду.
    get sheltered() { return !!under() && me.y+eye<ground(me.x,me.z) && !S.under.open; },
    get deep() { return under() ? Math.max(0, ground(me.x, me.z) - me.y - 1.7) : 0; },
    // Есть ли рядом ход: тогда и сверху можно поставить лестницу или факел
    get close() { if (!cave || cave.empty) return false; if (S.under) return true; for (let i = -4; i <= 4; i += 1) for (let j = -4; j <= 4; j += 1) if (cave.at(me.x + i, me.y - 0.5, me.z + j)) return true; return false; },
    sky: (x, y, z) => cave.skyAt(x, y, z),
    // Температура: у входа почти как снаружи, в глубине круглый год одинаковая
    temp(t) {
      const x = me.x, z = me.z, h = ground(x, z), d = api.deep;
      const s = cave.near(x, me.y + 1.2, z), vent = s?.vent || 0;
      const k = under() ? soft_(0, 3, d) * (1 - 0.85 * Math.max(vent * 0.20, clamp(cave.skyAt(x, me.y + 1.2, z), 0, 1))) : 0;
      const rock = caveAir(h, d), wet = Math.min(1, (s?.w || 0) / 1.5);
      const local = rock + (Math.min(8, rock) - rock) * wet + 2 * (s?.glow || 0);
      return { t: t + (local - t) * k, k, d, vent, local };
    },

    /* ---------- ходьба ---------- */
    walk(dt) {
      if (!cave || cave.empty || !sim.ready) { S.under = null; return false; }
      const body = cave.sd(me.x, me.y + 0.9, me.z), feet = cave.sd(me.x, me.y - 0.25, me.z), top = ground(me.x, me.z), was = S.under;
      if (!was) { if (me.y === 0 || S.ride || S.dive || S.helm || me.y > top + 1.5 || !(body > -0.4 && me.y < top + 0.4 || feet > 0)) return false; if (G.held()) G.drop(me.y < top - 1); G.enter(true); }
      else if (body < -0.8 && feet < -0.55 && me.y > top - 0.35) { S.under = null; S.muff = 0; me.y = Math.max(me.y, top); G.enter(false); return false; }
      const life = G.life(), run = keys.has('ShiftLeft') || !!me.dash; let f = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')) - me.my, r = (keys.has('KeyD') || keys.has('ArrowRight')) - (keys.has('KeyA') || keys.has('ArrowLeft')) + me.mx; if (life?.dead) f = r = 0; const l = hyp(f, r); if (l > 1) { f /= l; r /= l; }
      const sn = Math.sin(me.yaw), cs = Math.cos(me.yaw), s = cave.near(me.x, me.y + 0.4, me.z), lad = cave.props.find((p) => p.kind === 'ladder' && hyp(p.x - me.x, p.z - me.z) < 0.85 && me.y > p.y0 - 0.6 && me.y < p.y1 + 0.15);
      S.under = s || was || {}; let floor = api.floor(me.x, me.y, me.z), level = s && s.w > 0.02 ? cave.level(s) : -1e9; const water = Math.max(0, level - Math.max(floor, s ? s.f : floor)), depth = clamp(level - me.y, 0, 9), swim = clamp((water - 0.5) / 0.9, 0, 1), vx = s?.vx || 0, vz = s?.vz || 0, push = clamp(depth / 0.9, 0, 1);
      const room = api.roof(me.x, me.y, me.z) - me.y, low = clamp((room - 0.9) / 0.9, 0.3, 1), sp = (run ? 7.5 : 4.4) * low * (1 - swim * 0.5) * (sim.carried ? 0.6 : 1), climb = lad && (me.y > floor + 0.15 || f > 0.1 && (lad.x - me.x) * -sn + (lad.z - me.z) * -cs > 0 && me.pitch > -0.5), k = climb ? 0.3 : 1, w = sim.winter; w.dx = w.dz = 0;
      const mx = ((cs * r - sn * f) * sp * k + vx * push * 0.7) * dt, mz = ((-sn * r - cs * f) * sp * k + vz * push * 0.7) * dt, n = Math.max(1, Math.ceil(hyp(mx, mz) / 0.12)); let moved = 0;
      for (let i = 0; i < n; i++) { const x = me.x, z = me.z; me.x += mx / n; me.z += mz / n; api.fit(room); if (api.roof(me.x, me.y, me.z) - api.floor(me.x, me.y, me.z) < 0.95 || api.floor(me.x, me.y, me.z) > me.y + STEP_UP) { me.x = x; me.z = z; api.fit(room); break; } moved += hyp(me.x - x, me.z - z); }
      floor = api.floor(me.x, me.y, me.z); const roof = api.roof(me.x, me.y, me.z), jump = keys.has('Space') || me.jump, fell = -me.vy;
      if (climb) { const v = clamp(f * (me.pitch > -0.55 || me.y < floor + 0.1 ? 1 : -1) + (jump ? 1 : 0), -1, 1) * 2.1; me.vy = 0; me.jump = false; me.y = clamp(me.y + v * dt, floor, Math.max(floor, Math.min(lad.y1 + 0.1, roof - 1.0))); if (v && (me.rung = (me.rung || 0) + Math.abs(v) * dt) > 0.45) { me.rung = 0; sound.hit('wood', 0.45); } }
      else if (water > 1.35 || depth > 1.35) { // плывём: вниз и вверх куда смотришь, иначе всплываем
        const dive = f > 0.2 && me.pitch < -0.45, up = level - 1.35, v = dive ? Math.sin(me.pitch) * 2.4 * f : clamp((up - me.y) * 3, -1.5, 2.2); me.vy = me.vy < -3 ? me.vy * Math.exp(-dt * 5) : 0; me.y = clamp(me.y + (v + me.vy) * dt, floor, Math.max(floor, roof - 1.45)); me.jump = false; }
      else if (me.y <= floor + 0.05) { me.y += Math.min((floor - me.y) * Math.min(1, dt * 14), 5 * dt); if (life && fell > 0 && depth < 1) life.land(fell); if (fell > 5) { sound.hit('thud', 0.5); kick(0.03); } me.vy = !life?.dead && jump ? 4.9 : 0; if (me.vy) me.y += 0.07; me.jump = false; if (moved && (me.pace = (me.pace || 0) + moved) > (run ? 2 : 1.35)) { me.pace = 0; sound.step(depth > 0.06 ? 'splash' : s && s.h - s.f < loose(me.x, me.z) ? 'earth' : 'rock', run ? 0.8 : 0.55); } }
      else { me.vy -= 14 * dt; me.y = Math.max(me.y + me.vy * dt, floor); if (me.y + 1.5 > roof && me.vy > 0) me.vy = 0; }
      // глаза: в низком ходе пригибаемся
      eye += (clamp(roof - me.y - 0.30, 0.62, 1.72) - eye) * Math.min(1, dt * 10); me.bob += Math.min(1, l) * sp * dt; me.depth = depth; me.flow = hyp(vx, vz); me.run = run && l > 0.02; me.mire = 0; S.room = null; S.wetY = level; S.wetD = 0; S.drift = 0; S.wasIce = false; S.free = null; S.edge = S.climb = 0; S.lean = 0; me.mudSink = 0;
      const y = me.y + eye + Math.sin(me.bob * 1.6) * 0.035, wet = level > y; if (wet) { air = Math.max(0, air - dt); if (!air && life) life.hurt(9 * dt, 'drown'); } else air = Math.min(AIR, air + dt * 12); S.muff = y>=top ? 0 : 1 - clamp(cave.skyAt(me.x, y, me.z) * 1.4, 0, 1);
      S.info = wet ? `Воздуха на ${Math.ceil(air)} с` : depth > 0.15 && s && !s.open && y < top ? `Вода под землёй · ${depth.toFixed(1).replace('.', ',')} м` : climb ? 'Лестница: вперёд вверх, смотри вниз, чтобы спуститься' : room < 1.5 ? 'Низкий ход, пригнись' : ''; G.info();
      const c = G.view().cam; c.position.set(me.x, y, me.z); c.rotation.set(me.pitch, me.yaw, 0); return true;
    },
    // Не пускаем тело в стенку: на трёх высотах отталкиваемся от ближайшей породы вбок
    fit(room = 1.8) { for (let it = 0; it < 3; it++) for (const h of [0.72, Math.min(1.1, room - 0.45), Math.min(1.5, room - 0.35)]) { if (h < 0.65) continue; const y = me.y + h, d = F(me.x, y, me.z); if (d >= GIRTH) continue; const e = 0.2, gx = F(me.x + e, y, me.z) - F(me.x - e, y, me.z), gz = F(me.x, y, me.z + e) - F(me.x, y, me.z - e), g = hyp(gx, gz); if (g < 0.05) continue; const m = Math.min(0.12, (GIRTH - d) * Math.min(1, g / 0.4)); me.x += gx / g * m; me.z += gz / g * m; } },
    floor(x, y, z) { let a = y + STEP_UP; if (F(x, a, z) <= 0) { for (let i = 0; i < 6 && F(x, a, z) <= 0; i++) a += 0.2; if (F(x, a, z) <= 0) { a = y + 0.1; if (F(x, a, z) <= 0) return y; } } for (let i = 0; i < 260; i++) { const b = a - 0.15; if (F(x, b, z) <= 0) { let p = a, q = b; for (let j = 0; j < 6; j++) { const m = (p + q) / 2; F(x, m, z) > 0 ? p = m : q = m; } return p; } a = b; } return a; },
    roof(x, y, z) { let a = y + 0.7; if (cave.sd(x, a, z) <= 0) { if (a > ground(x, z)) return y + 9; return a; } for (let i = 0; i < 16; i++) { a += 0.15; if (a > ground(x, z)) return y + 9; if (cave.sd(x, a, z) <= 0) return a - 0.15 * clamp(-cave.sd(x, a, z) / Math.max(0.02, cave.sd(x, a - 0.15, z) - cave.sd(x, a, z)), 0, 1); } return y + 9; },

    /* ---------- прицел и удар ---------- */
    // Возвращает null, если под прицелом обычный мир, иначе { T, say, deed, guide }
    aim(o, d, kind, part, touch) {
      const at = S.under || !cave.empty ? cave.ray(o, d, ARM + 4, ground) : cave.ray(o, d, ARM, ground), hit = at && at.t < ARM ? at : null, pr = api.prop(o, d, hit ? hit.t + 0.25 : 2.8);
      const deed = !pr || kind !== 'hands' && kind !== 'wall' ? null : { door: true, label: 'Снять', say: `снять: ${PARTS[pr.kind].name.toLowerCase()}`, act: () => { G.once(); cave.props.splice(cave.props.indexOf(pr), 1); cave.propRev++; if (G.life()) sim.wood += PARTS[pr.kind].wood; sound.hit('push'); G.changed(); G.ui(); } };
      const s = S.under && !deed ? cave.near(me.x, me.y + 0.4, me.z) : null, wetp = hit && cave.near(hit.x - d.x * 0.1, hit.y + 0.3, hit.z - d.z * 0.1), drink = G.life() && S.under && d.y < -0.2 && (wetp?.w > 0.12 || s?.w > 0.12) ? { label: 'Пить', say: 'попить', act: () => { G.life().drink(false); sound.hit('gulp'); sound.hit('gulp', 0.8, 0.22); } } : null, D_ = deed || drink, tail = (t) => D_ ? t ? touch ? t : `${t}. E: ${D_.say}` : touch ? D_.say : `E: ${D_.say}` : t;
      if (kind === 'dig' && (S.under || at && cave.sd(at.x,at.y,at.z)>-.35)) {
        // Лопата меняет только открытый верхний слой, в том числе у входа.
        if (hit && hit.y >= ground(hit.x,hit.z)-.1 && d.y<-.05 && cave.sd(hit.x,hit.y-.1,hit.z)<0) return null;
        return { T:null, say:tail('Для проходки нужна кирка'), deed:D_ };
      }
      if (kind === 'pick') {
        if (!hit) return { T: null, say: tail(at ? 'Подойди ближе к стене' : ''), deed: D_ }; const over = ground(hit.x, hit.z) - hit.y, rock = layer(hit.x,hit.y,hit.z), hard = rock.hard; if (hit.y < -24 || Math.max(Math.abs(hit.x), Math.abs(hit.z)) > WORLD * 0.46) return { T: null, say: 'Глубже порода не поддаётся', deed: D_ };
        if (!S.under && G.wet(hit)) return { T: null, say: 'Под водой не подолбишь: начни с берега', deed: D_ };

        return { T: { kind: 'mine', p: hit, hard, rock, need: hard ? rock.hits : 1, n: G.count(rock.key), id: rock.key }, say: tail(over<.12 && d.y<-.35 ? 'Сколоть верхний слой' : Math.abs(d.y) > 0.82 || d.y<-.65 && hit.y<me.y-.25 ? d.y < 0 ? 'Копать шахту вниз' : 'Рубить вверх' : hard ? rock.name + ' · ударов ' + rock.hits : 'Копать ход'), deed: D_ };
      }
      if (kind === 'wall' && PARTS[part]) { const q = api.plan(part, hit, d), C = PARTS[part], poor = G.life() && sim.wood < C.wood; if (!q.prop) return { T: null, say: tail(q.why), deed: D_ }; return { T: q.why || poor ? null : { kind: 'prop', prop: q.prop }, guide: { ...q.prop, bad: !!q.why || !!poor }, say: tail(q.why || (poor ? `${C.name}: нужно досок ${C.wood}, есть ${sim.wood}` : `${C.name}: ${q.say}`)), deed: D_ }; }
      if (!S.under) return null; return { T: null, say: tail(kind === 'axe' ? 'Топором камень не взять, нужна кирка' : ''), deed: D_ };
    },
    prop(o, d, far) { let best = null, m = 0.4; for (const p of cave.props) { if (hyp(p.x - o.x, p.z - o.z) > 4) continue; const y0 = p.kind === 'torch' ? p.y - 0.1 : p.y0, y1 = p.kind === 'torch' ? p.y + 0.4 : p.y1; for (let i = 0; i <= 8; i++) { const x = p.x - o.x, y = y0 + (y1 - y0) * i / 8 - o.y, z = p.z - o.z, k = x * d.x + y * d.y + z * d.z, e = hyp(x - k * d.x, y - k * d.y, z - k * d.z) - (p.kind === 'ladder' ? 0.15 : 0); if (k > 0.1 && k < far && e < Math.min(m, 0.22)) { m = e; best = p; } } } return best; },
    plan(kind, hit, d) {
      if (!hit) return { why: 'Наведи на стену или пол хода' }; const e = 0.2, gx = cave.sd(hit.x + e, hit.y, hit.z) - cave.sd(hit.x - e, hit.y, hit.z), gz = cave.sd(hit.x, hit.y, hit.z + e) - cave.sd(hit.x, hit.y, hit.z - e), g = hyp(gx, gz), nx = g > 0.12 ? gx / g : -d.x / (hyp(d.x, d.z) || 1), nz = g > 0.12 ? gz / g : -d.z / (hyp(d.x, d.z) || 1);
      if (kind === 'torch') { if (cave.near(hit.x + nx * 0.2, hit.y, hit.z + nz * 0.2) === null) return { why: 'Факел ставят на стену пещеры или шахты' }; return { prop: { kind, x: hit.x + nx * 0.14, y: g > 0.12 ? hit.y : hit.y + 0.15, z: hit.z + nz * 0.14, nx: g > 0.12 ? nx : 0, nz: g > 0.12 ? nz : 0 }, say: 'светит на 11 метров' }; }
      const off = kind === 'ladder' ? 0.22 : 0.3, x = hit.x + nx * off, z = hit.z + nz * off, s = cave.near(x, hit.y + 0.2, z); if (!s) return { why: kind === 'post' ? 'Крепь ставят под потолок хода' : 'Лестницу ставят в шахту' }; const h = s.c - s.f;
      if (kind === 'post') { if (s.open) return { why: 'Здесь над головой небо, крепь не нужна' }; const X = hit.y - s.f < 0.5 ? hit.x : x, Z = hit.y - s.f < 0.5 ? hit.z : z, y = Math.min(s.c, api.roof(X, s.f + 0.1, Z)), prop = { kind, x: X, z: Z, y0: s.f, y1: y, yaw: -me.yaw }; return h > 5.5 ? { prop, why: 'Потолок слишком высоко для крепи' } : { prop, say: 'держит свод вокруг на полтора метра' }; }
      const top = s.open ? Math.max(ground(x, z), s.top) + 0.75 : s.c - 0.1, prop = { kind, x, z, y0: s.f, y1: top, yaw: Math.atan2(nx, -nz) }; return top - s.f < 1.2 ? { prop, why: 'Здесь и так можно выйти' } : { prop, say: `высота ${(top - s.f).toFixed(1).replace('.', ',')} м` };
    },
    strike(T, o, d) { // true: удар наш
      const h = G.view().held; if (T?.kind === 'prop') { G.once(); cave.props.push(T.prop); cave.propRev++; if (G.life()) sim.wood -= PARTS[T.prop.kind].wood; sound.hit('build'); sound.hit(T.prop.kind === 'torch' ? 'crackle' : 'build', 0.8, 0.15); G.changed(); G.ui(); return true; }
      if (T?.kind !== 'mine') return false; if (S.hand === 'dig') return true; const p = T.p, n = T.n + 1; sound.hit(T.hard ? 'stone' : 'dig'); if (T.hard) sound.hit('crack', 0.25, 0.03); kick(T.hard ? 0.011 : 0.005); navigator.vibrate?.(16); h.burst(p.x - d.x * 0.15, p.y - d.y * 0.15, p.z - d.z * 0.15, T.hard ? ROCK : DIRT, 12, 2.3, 0.035, me.y); G.wear(); G.mark(T.id, n >= T.need ? 0 : n); if (n < T.need) return true;
      G.once(); const v = bite(cave, o, d, me.y, p, T.hard, !G.life(), p.y>=ground(p.x,p.z)-.12); dust(p.x, p.y, p.z, 3, me.y, 0.6); if (T.hard && v > 0.05) { const was = sim.stock.stone || 0; api.lode = (api.lode || 0) + v; if (api.lode > 1.1 && was < 60) { api.lode = 0; bins(sim.stock,rocks);sim.stock[T.rock.key]++;sim.stock.stone = was + 1; if (G.life() && Math.random() < T.rock.flint) sim.stock.flint++; G.stock(); } } trees(p.x, p.z, 1.6); G.changed(); return true;
    },

    /* ---------- каждый кадр ---------- */
    step(dt) { // dt: секунды игры
      if (!cave) return; const p = who(); const earth=sim.earth;
      if (!p || cave.empty && !earth?.cells.size && !(S.walk && (S.hand === 'pick' || S.hand === 'dig'))) return;
      refresh(dt || 0.016);
      if(!inside(p.x,p.z))return;
      if(earth?.settle(dt,p.x,p.z,bed,shore,sandy))G.changed();
      if(earth?.cells.size && (earth.lastPatch!==P || earth.rev!==earth.checked)){
        earth.flood(p.x,p.z,bed,depthAt,shore);
        if(earth.rev!==earth.checked) oldT=5;
        earth.checked=earth.rev; earth.lastPatch=P;
      }
      if(cave.empty)return;
      oldT += dt; if (cave.rev !== cave.builtRev || hyp(cave.bx - p.x, cave.bz - p.z) > 12 || oldT > 4 && cave.spans.length) { oldT = 0; cave.build(p.x, p.z, R, ground); } else if (cave.propRev !== api.prop_) { cave.light(); cave.lit = (cave.lit || 0) + 1; } api.prop_ = cave.propRev; if (!cave.spans.length || !(dt > 0)) return;
      if ((tableT -= dt) <= 0) { tableT = 1.5; tables(); } if ((waterT += dt) >= 0.1) { sources.clear(); cave.water(Math.min(waterT, 0.4), env); waterT = 0; cave.wetRev++; } if ((strainT += dt) >= 0.5) {
        cave.ventilate();
        let relight = false;
        for (const p of cave.props) if (p.kind === 'torch') {
          const wet = cave.doused(p);
          if (!!p.wet !== wet) { p.wet = wet; relight = true; }
        }
        if (relight) { cave.light(); cave.lit = (cave.lit || 0) + 1; }
        collapse(strainT); strainT = 0;
      }
      drops(dt);
      if (S.walk && !S.under && (hintT -= dt) < 0) { hintT = 2; const q = cave.sites.find((q) => !q.seen && hyp(q.x - me.x, q.z - me.z) < 45); if (q) { q.seen = true; tip('Рядом вход в пещеру', 5000); } }
    },
    // Что нужно картинке: темнота, факел в руке, вода у глаз
    show(view, dt, guide) {
      const c = view.cam.position, on = under(), outside = !on || c.y >= ground(c.x,c.z),
        sky = outside ? 1 : cave.skyAt(c.x,c.y,c.z), s = on ? cave.near(c.x,c.y-.3,c.z) : null, dark = on ? 1 - soft_(0.05, 0.80, sky) : 0, life = G.life(); let hand = on && dark > 0.45 && !(s && cave.level(s) > c.y) ? 1 : 0;
      if (hand && life) { if (burn > 0) burn -= dt; if (burn <= 0) { if (sim.stock.stick > 0) { sim.stock.stick--; burn = BURN; sound.hit('crackle'); G.stock(); } else { hand = 0.16; if (performance.now() > (api.saidDark || 0)) { api.saidDark = performance.now() + 30000; tip('Факел погас, веток больше нет. Наломай веток с деревьев', 6000); } } } } if (hand && Math.random() < dt * 1.5) sound.hit('crackle', 0.25);
      view.caveOf = cave; view.deep = on && sky < 0.10; view.caveSub = outside ? null : s && s.w>.02 ? { k: clamp((cave.level(s) - 0.02 - c.y) / 0.25, 0, 1) } : { k: 0 }; view.caveNow = { under: on, dark, hand, ground, guide, snap: !on || api.jumped }; api.jumped = false;
    },
    // Перенести человека ко входу ближайшей пещеры
    goto() { if (!cave?.sites.length) return null; const q = cave.sites.reduce((a, b) => hyp(b.x - me.x, b.z - me.z) + (b === api.last ? 1e6 : 0) < hyp(a.x - me.x, a.z - me.z) + (a === api.last ? 1e6 : 0) ? b : a); api.last = q; q.seen = true; S.under = null; P = null; patchT = 0; sim.stale(); me.x = q.x - q.dx * 7; me.z = q.z - q.dz * 7; me.y = 0; me.vy = 0; me.yaw = Math.atan2(-q.dx, -q.dz); me.pitch = Math.atan2(q.y - G.ground(me.x, me.z) - 0.4, 7); return q; },
    // Возвращение в сохранённое место под землёй
    wake(pos) { if (Number.isFinite(pos?.y) && !cave.empty && cave.sd(pos.x, pos.y + 0.9, pos.z) > 0) { me.y = pos.y; air = Number.isFinite(pos.caveAir) ? clamp(pos.caveAir, 0, AIR) : AIR; S.under = {}; api.jumped = true; } },
  };
  return api;
}
