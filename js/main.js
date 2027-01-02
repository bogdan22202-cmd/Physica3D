import {atlas} from './atlas.js';
import {blast,shock,transmission} from './blast.js';
import {trajectory,meteorView,range,shockRadius} from './meteor.js';
import {startGraphics,lightURL,warmGPU,recoveryGrid,recoveryDpr} from './graphics.js';
import {bins,rocks} from './geology.js';
import { RADIUS, CAP, WALL } from './earth.js';
import { airAt, waterAt, degrees } from './climate.js';
import { Icicles, aimIcicle, hangs } from './icicles.js';
import {Winter,snowSupport,material,mudUnderfoot,snow as snowBase} from './winter.js';
import { Relief } from './relief.js';
import * as T from '../lib/three.min.js';
import { generateIsland, WORLD } from './island.js';
import { Sim, MAX_SPRINGS } from './sim.js';
import { View, TIERS } from './render.js';
import { Sound } from './sound.js';
import { loadIsland, hasIsland, saveIsland, loadMade, saveMade, resample, captureCheckpoint } from './store.js';
import { KINDS, advanceHour } from './weather.js';
import { Year, SEASONS, NAME, LONG } from './season.js';
import { validHydro, planHydro, liveEdges, wallWidth } from './hydro.js';
import { MAX_TIMBER, fallingTree, timberRay } from './timber.js';
import { Avalanche, pick as pickSlope } from './avalanche.js';
import { STRONG, strong, worn, repair } from './dike.js';
import { Omen, next as nextWave, wave as pickWave, LOW } from './omen.js';
import { hard, stoneCost, icy, iceCost, snowy, snowCost, plate, plan, rayParts, partID, partName, partCost, boards, floorAt, collideParts } from './build.js';
import { Life, berryBush, lived, DAY_MINUTES, FUEL, FUEL_MAX, WHY, CRAFT, canCraft, craft, wearTool } from './life.js';
import { MAX_STONES, LIFT, radius, half, heavy, throwSpeed, rayStones, place, stoneFloor, blockStones } from './stones.js';
import { shelter, bottom } from './house.js';
import { snowGames } from './snow-world.js';
import { caveWorld, PARTS as MINE } from './cave-world.js';
import { wildWorld } from './wild.js';
import { volcanoWorld } from './volcano-world.js';
import { vesselWorld } from './vessel-world.js';
import { herdWorld } from './herd-world.js';
import { villageWorld } from './village-world.js';
import { coast, waveSound, phase, report } from './tsunami.js';
import { Angler, LINE } from './fish.js';
import { Speed } from './speed.js';
import {release,advance,jams} from './debris.js';
import { Soak, pickMud, source, pour, POUR, LIVE } from './mudflow.js';
import { REACH, MAX_HAND_CELL, treeKey, treeRay, nearPoint, planHandWall, wallCost, segmentDistance, collideWall, wallRay } from './manual.js';

const $ = (id) => document.getElementById(id), canvas = $('c');
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer:coarse)').matches;
const store = { get: (k) => { try { return localStorage.getItem('physica3d.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('physica3d.' + k, v); } catch { /* хранилище закрыто */ } } };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
let graphicsError='';
const fail = (t) => { $('load').classList.remove('off'); $('msg').textContent = graphicsError||t; $('bar').hidden = true; };
const sound = new Sound(store.get('snd') !== '0');
// Сезон идёт сам (js/season.js). Закрепить его можно только в «Креативе» или адресной строкой
const pinned=()=>{const s=params.get('season')||(mode==='survival'?'auto':seasonPick)||'';return SEASONS.includes(s)?s:s==='auto'||!params.has('seed')?'':'winter';};
let seasonPick=store.get('season2')||'auto',year=new Year(null,params.get('season')||'winter');
let winterMode=year.cold,thawMode=year.name==='thaw'; // оттепель это та же зима, но воздух теплее нуля
const seasonLong=()=>LONG[life?'survival':'creative'];
function seasonUI(){
  $('season').value=pinned()||'auto';$('slide').hidden=!winterMode;
  $('sky').querySelector('[value=rain]').textContent=winterMode?'Снегопад':'Дождь';
  $('sky').querySelector('[value=storm]').textContent=winterMode?'Метель':'Шторм';
  $('winterInfo').hidden=true;
}
$('season').onchange=e=>{
  seasonPick=e.target.value;store.set('season2',seasonPick);
  if(params.has('season')){
    const url=new URL(location.href);url.searchParams.delete('season');params.delete('season');
    history.replaceState(history.state,'',url);
  }
  if(seasonPick!=='auto'&&year.set(seasonPick)){if(year.name==='thaw'&&!winterMode&&sim)sim.winter.melt=0;changeSeason(false);}else seasonUI();
  if(seasonPick==='auto')tip(`Сезоны пойдут сами. Сейчас ${NAME[year.name].toLowerCase()}`);
};
// soft: сезон сменился сам, снег не появляется разом, а копится со снегопадом
function changeSeason(soft){
  const was=winterMode;winterMode=year.cold;thawMode=winterMode&&year.name==='thaw';view&&(view.weather.season=year.name);
  if(sim){sim.winter.active=winterMode;slide=null;sim.edited=true;}
  if(sim&&was!==winterMode){const w=sim.winter;w.reset();w.thaw();w.pile=0;if(winterMode){w.cold=1;w.bank.base=soft?0:1;}sim.chill(winterMode,soft?0:1);w.melt=soft&&winterMode?1:0;w.tracks=[];w.revision++;w.relief=new Relief();if(!soft)sim.meltwater=0;w.bank.cells.clear();w.bank.bytes.fill(0);w.bank.rev++;}
  if(!soft){S.fresh_=true;const f=$('skip');f.textContent=NAME[year.name];f.classList.remove('on');void f.offsetWidth;f.classList.add('on');} // сезон выбрали в меню: время проскочило, всё уже выросло и замёрзло
  seasonUI();if(!winterMode){games.leave();if(S.hand==='snow')S.hand='hands';if(SNOWY[S.buildKind])S.buildKind='bar';}handUI();
  tip({winter:soft?'Пришла зима. Реки замерзают, снег ляжет с первым снегопадом':'Зима',thaw:thawMode?'Пришла весна: снег тает, реки выходят из берегов, лёд скоро тронется':'Весна: снег сошёл, всё зеленеет',summer:'Лето. Жарко, бывают грозы',autumn:'Осень. Листья желтеют, дождей больше'}[year.name],5000);
}
let leafT=0;
function seasonWorld(dt){ // dt: секунды игры
  const long=seasonLong(),w=sim.winter;
  if(dt>0&&!sim.tsu&&!(sim.flood>0)){const e=year.step(dt,long,!!pinned(),winterMode?w.melt:1);if(e){changeSeason(true);doSave();}}
  // Листья желтеют осенью и облетают в снегопад, трава жухнет, весной всё снова зелёное
  const leaf=year.name==='autumn'?year.autumn(long):year.name==='winter'?w.melt:0,dry=year.name==='autumn'?.85*leaf:winterMode?.85:year.name==='summer'?.12*clamp(year.t/300,0,1):0,U=view.u.uYear.value,k=S.fresh_?1:1-Math.exp(-dt/90);
  U.x+=(leaf-U.x)*k;U.y+=(dry-U.y)*k;U.z+=((year.name==='thaw'&&year.green?1:0)-U.z)*k;S.fresh_=false;
  if(!(dt>0)||U.x<.35||winterMode||(leafT+=dt)<.13)return;leafT=0;const P=S.walk?me:orb;if(!S.walk&&orb.dist>120)return;
  const T_=treesNear(P.x,P.z,26).filter(t=>t.kind==='leaf'),t=T_[Math.random()*T_.length|0];if(!t)return;const a=Math.random()*6.28,r=1.6*t.s*Math.random(),y=treeBase(t);
  view.dust.emit({x:t.x+Math.cos(a)*r,y:y+(2.2+2.4*Math.random())*t.s,z:t.z+Math.sin(a)*r,vx:.3*Math.cos(a),vz:.3*Math.sin(a),vy:0,size:.045+.03*Math.random(),grow:0,life:5+3*Math.random(),alpha:3,sink:1.5,drag:1.9,floor:y,color:Math.random()<.5?[.55,.30,.03]:[.50,.13,.03]});
}
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
const loadingFrame = async () => {
  await nextFrame();
  if(graphicsError)throw Error(graphicsError);
};

let N = +(params.get('n') || store.get('n3') || 1024); if (![256, 384, 512, 768, 1024, 1536].includes(N)) N = 1024;
// Графика: `g4` это выбор человека, игра его не меняет. Если видеокарта не справилась, `gmax` держит предел, но только до следующей версии (BUILD). Так же живёт и `gpuRecovery`, облегчённый запуск после сброса
const BUILD = 4;
if (store.get('g4') === null) { const was = store.get('g2'); if (was !== null) store.set('g4', was === '0' ? 3 : was); } // прежняя версия сама опускала графику до нуля из-за ошибки в шейдере воды
const choice = +(store.get('g4') ?? (touch ? 1 : 0)), cap = () => { const [b, t] = (store.get('gmax') || '').split(':'); return +b === BUILD ? +t : 3; }, lower = (t) => store.set('gmax', BUILD + ':' + t);
let tier = params.has('g') ? +params.get('g') : Math.min(choice, cap()); if (![0, 1, 2, 3].includes(tier)) tier = 1;
let recovery=params.get('safe')==='1'||(!touch && !params.has('g') && store.get('gpuRecovery')===String(BUILD));
if(recovery || (!params.has('g') && store.get('gpuRecovery')===String(BUILD)))tier=0;
let gpuStage='запуск графики';
let hd = tier>0 && store.get("textures") === "1";
let renderer, view, sim, island, hour = +(params.get('hour') || store.get('hour') || 9.5), clock = !params.has('hour') && store.get('clock') !== '0';
// Режим меняется на том же острове. life есть только в выживании, в креативе она отложена в rested
let noStore = false; const guest = () => noStore || params.has('seed'); // играем без записи: острова на устройстве не читаем и не затираем
let mode = ['creative', 'survival'].includes(params.get('mode')) ? params.get('mode') : params.has('seed') ? 'creative' : store.get('mode') || '', life = null;
let rested = null, home = store.get('world'); // home: в какой записи лежит этот остров. Раньше у каждого режима был свой
const slot = () => home ?? (mode === 'survival' ? '.survival' : '');
let dayMinutes=+(store.get('dayMinutes')||90); if(![30,60,90,120,180].includes(dayMinutes))dayMinutes=90;
const S = { tool: 0, hand: 'hands', buildKind: 'bar', handDown: false, handPreview: null, size: 7, speed: 1, walk: false, down: false, fresh: true, px: innerWidth / 2, py: innerHeight / 2, hover: !touch, springTap: false, ready: false, paused: false };
// Камера: облёт вокруг точки или вид от первого лица
const orb = { x: 0, y: 8, z: 0, yaw: 0.7, pitch: 0.24, dist: 1900, dt: 1900 }, LIM = WORLD * 0.47, FAR = 3800;
const me = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: -0.12, mx: 0, my: 0, bob: 0, water: 0 };
const keys = new Set(), ndc = new T.Vector2(), O = new T.Vector3(), D = new T.Vector3();

/* ---------- запуск ---------- */
function graphicsFailure(message,kind=''){
  graphicsError=message;
  fail(message);
  $('pick').hidden=true;
  if(kind==='blocked')return;
  const button=document.createElement('button');
  button.style.cssText='padding:12px 16px;background:#236078;border-radius:10px';
  if(kind==='restart'){ // страница не может сама открыть chrome://, поэтому даём адрес
    button.textContent='Скопировать chrome://restart';
    button.onclick=()=>navigator.clipboard.writeText('chrome://restart').then(()=>{button.textContent='Скопировано, вставь в адресную строку';},()=>{button.textContent='Введи вручную: chrome://restart';});
  }else{
    button.textContent='Снизить нагрузку и перезапустить';
    button.onclick=()=>location.replace(lightURL(location.href));
  }
  $('msg').after(button);
}
function boot() {
  try { renderer=startGraphics(canvas,T.WebGLRenderer); }
  catch(e){ console.error(e,e.cause); graphicsFailure(e.message,e.blocked?'blocked':e.restart?'restart':''); return false; }
  renderer.autoClear = false; renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.toneMapping = T.NoToneMapping;
  // Не перезапускаем тяжёлую сцену автоматически после сброса драйвера.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    S.ready=false;
    store.set('gpuRecovery',String(BUILD)); // облегчаем следующий запуск, только если сцена правда упала
    graphicsFailure(`Сброс графики · ${gpuStage} · сетка ${N} · кадр ${canvas.width}×${canvas.height}. Несохранённые изменения могут потеряться.`);
  },{once:true});
  // если видеокарта не осилила шейдеры, один раз опускаемся на уровень ниже
  renderer.debug.onShaderError = (g, p, vs, fs) => { if(graphicsError || g.isContextLost())return; console.error('Шейдер не собрался', g.getProgramInfoLog(p), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)); if (tier > 0 && !params.has('g')) { lower(tier - 1); location.reload(); } else if (!broken) { broken = true; fail('Видеокарта не смогла собрать картинку. Обнови браузер или открой игру на другом устройстве.'); } }; let broken = false;
  gpuStage='создание сцены';
  view = new View(renderer, tier, hd); const mode = params.get('weather') || (params.has('seed') ? 'clear' : store.get('weather') || 'auto'); view.weather.set(KINDS[mode] ? mode : 'auto'); $('sky').value = view.weather.mode; view.setHour(hour); hourUI(); resize(); return true;
}
// Увеличь GEN, если поменялась генерация: нетронутые острова тогда создаются заново, а не берутся из сохранения
const GEN = 9;
function make(n, seed, ver) { // в отдельном потоке, а если браузер его не даёт, то здесь же
  return new Promise((ok) => { let w; const here = () => { w?.terminate(); ok(generateIsland(n, seed, ver)); }; try { w = new Worker(new URL('./maker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { w.terminate(); ok(e.data); }; w.onerror = here; w.postMessage({ N: n, seed, ver }); } catch { here(); } });
}
// Реки сперва добегают до моря на грубой сетке: она в 8 раз дешевле, потом вода переносится на точную
async function flow(progress) {
  const M = N / 2, half = (src) => { const o = new Float32Array(M * M * 4); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = (j * 2 * N + i * 2) * 4, t = (j * M + i) * 4; for (let c = 0; c < 4; c++) o[t + c] = (src[k + c] + src[k + 4 + c] + src[k + N * 4 + c] + src[k + N * 4 + 4 + c]) / 4; } return o; };
  gpuStage='русла рек';
  const rough = new Sim(renderer, M, { ...island, data: half(island.data), veg: half(island.veg) }); rough.erosion = 0; rough.springs = island.springs.map((s) => s.lake ? { ...s, q: 60 } : s); /* озеро сразу полное, из него течёт река */ rough.setSprings();
  let got;
  try{
    await warmGPU(renderer.getContext(),rough,420,recovery?3:10,loadingFrame,progress);
    got=await rough.save();
  }finally{rough.dispose();}
  if (!got) return; const R = got.data, D = island.data, top = (i, j) => { const k = (clamp(j, 0, M - 1) * M + clamp(i, 0, M - 1)) * 4; return R[k + 1] > 0.02 ? R[k] + R[k + 1] : -1e9; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 4; if (D[k] < -0.5) continue; const a = i >> 1, b = j >> 1, u = i & 1 ? 1 : -1, v = j & 1 ? 1 : -1; let s = 0, w = 0; for (const [x, y, q] of [[a, b, 9], [a + u, b, 3], [a, b + v, 3], [a + u, b + v, 1]]) { const t = top(x, y); if (t > -1e8) { s += t * q; w += q; } } D[k + 1] = Math.max(D[k + 1], w > 5 ? Math.min(s / w - D[k], 6) : 0); }
}
let targeting=null, meteor=null;
const impacts=[],impactViews=[];
function cancelTarget(){
  targeting=null;
  $('aimMode').hidden=true;
}
function stopImpact(){
  cancelTarget();meteor=null;impacts.length=0;
  for(const show of impactViews)show(null);
}
function chooseTarget(kind){
  if(!S.ready||life)return;
  if(targeting?.kind===kind)return cancelTarget();
  if(kind!=='spawn'&&impacts.length>=3)return tip('Уже идут три удара');
  resetInput();
  if(S.walk)setWalk(false,false);
  editor(false);fly=null;sound.start();$('menu').hidden=true;
  targeting={kind};
  $('aimText').textContent=kind!=='spawn'?'Нажми на место удара':'Нажми, где появиться';
  $('aimMode').hidden=false;
}
async function targetPoint(px,py){
  const req=targeting,world=sim;
  if(!req||req.busy)return;
  req.busy=true;
  try{
    S.px=px;S.py=py;aim();
    world.pick(O,D,true);
    const buf=new Float32Array(4);
    await world.r.readRenderTargetPixelsAsync(world.p[1],0,0,1,1,buf);
    if(req!==targeting||world!==sim)return;
    const [x,y,z,hit]=buf;
    if(hit<.5||Math.max(Math.abs(x),Math.abs(z))>LIM)return tip('Выбери точку ближе к острову');
    cancelTarget();
    if(req.kind==='spawn'){
      me.x=x;me.z=z;me.look=orb.yaw;setWalk(true,false);me.y=y+.05;me.pitch=-.22;
    }else{
      const energy=Number($('blastPower').value);
      meteor=req.kind==='blast'?blast(x,y,z,world.L,energy):trajectory(x,y,z,world.L,Math.random,energy);
      impacts.push(meteor);
      if(impactViews.length<impacts.length)impactViews.push(meteorView(view));
      tip(meteor.radial?'Взрыв · ×'+energy:'Метеорит · '+Math.round(meteor.angle*180/Math.PI)+'°');
    }
  }catch(e){console.error(e);tip('Не удалось выбрать точку');}
  finally{req.busy=false;}
}
function tickMeteor(dt){
  if(!impacts.length)return;
  for(let i=0;i<impacts.length;){
    const m=impacts[i];
    advanceImpact(m,dt);
    if(m.time>2.2)impacts.splice(i,1);
    else i++;
  }
  meteor=impacts.at(-1)||null;
  for(let i=0;i<impactViews.length;i++)impactViews[i](impacts[i]||null);
}
function advanceImpact(m,dt){
  const before=m.time;
  m.time+=dt;
  if(before<0&&m.time>=0){
    sim.snapshot();showUndo();sim.impact(m);caves.terrainChanged();
    if(winterMode && sim.winter.melt<.6)startSlide(false,m);
    m.front=treesNear(m.x,m.z,m.radius*2.5).sort((a,b)=>
      Math.hypot(b.x-m.x,b.z-m.z)-Math.hypot(a.x-m.x,a.z-m.z));
    for(const t of m.front){
      const r=range(m,t.x,t.z);
      if(r>=1.06)continue;
      sim.felled.add(treeKey(t));
      if(sim.timber.length>=MAX_TIMBER)continue;
      const yaw=Math.atan2(t.z-m.z,t.x-m.x);
      const b=fallingTree(t,treeBase(t),yaw);
      const impulse=(24-12*r)/Math.sqrt(Math.max(.55,t.s));
      b.airborne=true;b.omega=1.8;b.vx=Math.cos(yaw)*impulse;b.vz=Math.sin(yaw)*impulse;
      b.vy=impulse*.72;sim.timber.push(b);
    }
    sim.syncFelled();sim.markManual();
    sound.hit('roar');sound.hit('thud');
  }
  if(m.time>=0){
    const reach=Math.min(2.5,shockRadius(m.time))*m.radius;
    const dist=Math.hypot(me.x-m.x,me.z-m.z);
    if(S.walk&&dist>(m.passed??-1)&&dist<=reach)kick(.008*(1-dist/(2.5*m.radius)));
    shock(sim,m,view.rocks.L,reach);
  }
  if(m.front?.length){
    const radius=shockRadius(m.time)*m.radius;
    let changed=false;
    while(m.front.length){
      const t=m.front.at(-1),dist=Math.hypot(t.x-m.x,t.z-m.z);
      if(dist>radius)break;
      m.front.pop();
      if(sim.felled.has(treeKey(t)) || sim.timber.length>=MAX_TIMBER)continue;
      const force=transmission(m,t,treeBase(t))*(1-dist/(2.5*m.radius))/Math.sqrt(Math.max(.55,t.s));
      if(force<.25)continue;
      const yaw=Math.atan2(t.z-m.z,t.x-m.x),b=fallingTree(t,treeBase(t),yaw);
      b.omega=.5+force*2;
      sim.timber.push(b);sim.felled.add(treeKey(t));changed=true;
    }
    if(changed){sim.syncFelled();sim.markManual();}
  }

}
function originalSoil(x,z){
  const a=(x/WORLD+.5)*N-.5,b=(z/WORLD+.5)*N-.5,i=Math.floor(a),j=Math.floor(b);
  const data=sim.u.tNative.value.image.data;
  const at=(dx,dz,k)=>data[4*(clamp(j+dz,0,N-1)*N+clamp(i+dx,0,N-1))+k];
  const row=(dz,k)=>at(0,dz,k)*(1-a+i)+at(1,dz,k)*(a-i);
  return [0,3].map(k=>row(0,k)*(1-b+j)+row(1,k)*(b-j));
}
async function newIsland(seed, saved) {
  stopImpact();
  stopHand(); S.seed = seed; life = null; if (pace.log) pace.log = new Speed(oldSpeed()); S.hydroFirst=null; S.hydroTap=null; S.hydroAim=null; S.hydroPreview=null; S.hydroPreviewKey=null;
  S.ready = false; $('load').classList.remove('off'); const bar = $('bar').firstElementChild;
  $('msg').textContent = 'Поднимаю остров со дна'; bar.style.width = '5%'; await loadingFrame(); await loadingFrame();
  const ver = !saved || saved.gen >= 7 ? 5 : saved.gen >= 6 ? 4 : saved.gen >= 4 ? 3 : saved.gen >= 3 ? 2 : 1; S.gen = [0, 1, 3, 5, 6, GEN][ver]; /* перекопанный старый остров остаётся прежним */ const key = `${GEN}.${ver}:${N}:${seed}`, cache = !params.has('seed'); let made = cache ? await loadMade(key, slot()).catch(() => null) : null; const old = sim; sim = null;
  gpuStage='рельеф и шейдеры';
  if (made) island = made; else { const job = make(N, seed, ver); view.compile(); island = await job; }
  stage = null; $('tsuLast').hidden = true; old?.dispose(); if (!saved) { $('msg').textContent = 'Пускаю реки к морю'; if (N >= 512) await flow((k) => { bar.style.width = 15 + 45 * k + '%'; }); }
  const hollow = caves.seek(island, saved ? saved.data : island.data, N, seed, saved); // пещеры ищутся в отдельном потоке, пока прогревается вода
  // Прежние каменные русла получают рыхлый грунт: высота земли та же, меняется только то, из чего она сложена
  if (saved?.gen === 7) { const A = saved.data, B = island.data; for (let k = 0; k < A.length; k += 4) if (A[k] > 0 && A[k + 3] < B[k + 3] && Math.abs(A[k] - B[k]) < 1.5) A[k + 3] = B[k + 3]; }
  gpuStage='создание сетки';
  sim = new Sim(renderer, N, island, saved); year=new Year(saved?.year,pinned()||(saved?store.get('season')||'winter':mode==='survival'?'summer':'winter')); if(pinned()&&year.name!==pinned())year.set(pinned()); winterMode=year.cold;thawMode=winterMode&&year.name==='thaw';view.weather.season=year.name;view.weather.ground=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<WORLD*.49?groundAt(x,z):-9;S.fresh_=true;seasonUI(); sim.winter=new Winter(saved?.winter); sim.winter.active=winterMode; sim.icicles=new Icicles(); sim.damp=new Soak(saved?.soak); mud=null; mudNext=40; omen=null; S.alarm=''; if (saved?.moved || saved?.changed === false) sim.ground = saved.data; /* сменилась точность: деревья встают на новую сетку */ sim.plant(island.trees); sim.boulders(island.rocks, saved?.rocks); indexTrees(); indexBushes(); if (mode === 'survival' && saved && sim.fresh) sim.tools = { axe: CRAFT.axe.uses, dig: CRAFT.dig.uses }; /* в прежних играх инструменты были сразу: не отнимаем */ twigs.clear(); games.begin(sim); wild.begin(sim); volcano.begin(sim); caves.begin(sim, null); floats.begin(sim); herds.begin(sim); town.begin(sim); sim.onFloat = () => { sound.hit('crack'); tip('Дом сорвало, но каркас держится: он уплывает целиком!', 6000); }; sim.onStone = onStone; sim.onPick = onProbe; sim.onBreak = (p) => { const near = clamp(1 - Math.hypot(p.x - me.x, p.z - me.z) / 90, 0, 1); if (near > 0) sound.hit(icy(p) ? 'shatter' : snowy(p) ? 'flump' : p.mat === 'rock' ? 'stone' : 'crack', near); view.held.burst(p.x, p.y + 1, p.z, icy(p) ? ICE : snowy(p) ? SNOW : p.mat === 'rock' ? ROCKC : CHIP, snowy(p) || icy(p) ? 40 : 14, 3, 0.05, p.y - 1); }; sim.onDike = (w, d) => { const e = view.cam.position, k = clamp(1.2 - Math.hypot(d.x - e.x, d.z - e.z) / 500, 0, 1); hydroUI(); if (k <= 0) return; sound.hit(w.mat === 'stone' ? 'roar' : 'crack', k); sound.hit('thud', k, 0.1); if (performance.now() - (S.dikeT || 0) > 6000) { S.dikeT = performance.now(); tip(w.mat === 'stone' ? 'Каменную дамбу прорвало!' : 'Дамбу из брёвен прорвало!'); } }; hits.clear(); dead.clear(); slide = null; sim.onThud = (b) => { const near = clamp(1 - Math.hypot(b.x - me.x, b.z - me.z) / 40, 0, 1), c = Math.cos(b.yaw), s = Math.sin(b.yaw); sound.hit('thud', near); if (S.walk) kick(0.03 * near); for (const k of [0.55, 0.75, 0.95]) view.held.burst(b.x + c * b.length * k, b.y + 0.7, b.z + s * b.length * k, LEAVES, 9, 2.4, 0.06, b.y + 0.05); }; view.setIsland(sim, island);
  if (saved) { sim.springs.forEach((s) => { s.q = s.own ? s.q || 9 : S.gen < 3 ? 14 : s.q; }); sim.setSprings(); } enterMode(seed, saved?.life); weather(0);
  $('msg').textContent = saved ? 'Возвращаю твой остров' : 'Пускаю реки к морю';
  gpuStage='расчёт воды';
  const total = saved ? 24 : +(params.get('warm') || (recovery && N===512 ? 20 : N >= 512 ? 140 : 700)), ero = sim.erosion; sim.erosion = 0.15;
  if(!sim.resumedFlow)await warmGPU(renderer.getContext(),sim,total,recovery?1:4,loadingFrame,k=>{bar.style.width=60+40*k+'%';});
  gpuStage='чтение рельефа';
  if (!saved) { const d = await sim.save(); if (d) { sim.ground = island.data = d.data; view.setIsland(sim, island); } } surgeUI(); /* камни и деревья встают на землю, которая уже улеглась */
  if (cache && !made) { const { ver: _, soil, data, veg, trees, bushes, rocks, springs, start, shore } = island; saveMade(key, { ver, soil, data: data.slice(), veg, trees: trees.map(({ h, d, ...t }) => t), bushes, rocks, springs, start, shore }, slot()).catch(() => {}); }
  sim.init.forEach((t) => t.dispose()); /* начальные карты больше не нужны: 48 МБ видеопамяти телефону */ sim.erosion = ero; sim.DT = Sim.gameplayStep(sim.L); // более частые шаги после генерации острова
  gpuStage='сезон и пещеры';
  sim.chill(winterMode, 1, saved?.frost); /* когда вода уже успокоилась */ sim.riverBoost = 0.69; // только после прогрева, одинаково для всех скоростей
  caves.begin(sim, await hollow); sim.show(); sim.show(); sim.changed = !!saved && saved.changed !== false; sim.edited = !saved; sim.readWet(); $('msg').textContent = 'Навожу красоту'; await loadingFrame(); await loadingFrame();
  me.x = island.start.x; me.z = island.start.z; me.look = Math.atan2(-me.x, -me.z); me.yaw = 0; if (life?.pos) { me.x = life.pos.x; me.z = life.pos.z; me.look = life.pos.yaw; } sim.stale(); fly = null;
  // Первый видимый кадр выживания уже должен быть с уровня глаз.
  if (life) {
    setWalk(true, false);
    caves.wake(life.pos);
    await sim.readProbe(me.x, me.z, me.x, me.z, me.x, me.z);
    view.cam.position.set(me.x, (me.y || slideGround(me.x, me.z)) + 1.72, me.z);
    view.cam.rotation.set(me.pitch, me.yaw, 0);
  }
  gpuStage='первый кадр';
  tick(0.016); renderer.getContext().finish(); await loadingFrame(); last = saveT = performance.now(); S.ready = true; gpuStage='игра'; showUndo(); hydroUI(); if (life) walkHint(); handUI(); lifeUI(); $('load').classList.add('off'); doSave();
}

/* ---------- кадр ---------- */
let last = 0, ema = 16, slow = 0, scale = clamp(+(store.get('sc2') || 1) || 1, 0.6, 1), scaleT = 0;
const dots = () => recovery ? recoveryDpr(devicePixelRatio||1,innerWidth,innerHeight) : Math.min(devicePixelRatio || 1, TIERS[tier].dpr); // точек картинки на точку экрана при полной чёткости
function resize() { const w = innerWidth, h = innerHeight, base = dots(); scale = Math.max(scale, floor()); renderer.setDrawingBufferSize(w, h, base * scale); view.post.u.uSharp.value = (1 - scale) * 1.3; /* мельче картинка, сильнее резкость: мыла нет */ view.cam.aspect = w / h; view.cam.fov = w < h ? 68 : 58; view.cam.updateProjectionMatrix(); }
let bad = 1, badT = -1e9, goal = 16.7, cuts = [], rest = 25000, degT = 0;
const floor = () => Math.min(1, view.spent ? Math.max(0.6, 1 / dots()) : Math.max(0.8, 1.15 / dots())); // мельче экранной точки картинку не делаем, иначе мыло. Сперва снимаем незаметные эффекты, чёткость ниже 80% только когда снимать больше нечего
function adapt(ms, now) { // цель 60 кадров: при просадке снижаем разрешение картинки, потом осторожно возвращаем
  slow = ms < 100 ? 0 : slow + 1; if (!slow || slow > 3) ema += (ms - ema) * 0.06; /* одиночный рывок не в счёт */ if (now - scaleT < 1000) return; let s = scale;
  if (ema > goal * 1.12) {
    cuts.push(ema); const n = cuts.length;
    // три раза облегчили картинку, а кадров не прибавилось: телефон сам держит 30 (экономия заряда), портить картинку незачем
    if (n >= 4 && ema > 30 && ema < 36 && Math.abs(cuts[n - 4] - ema) < 1.2) { goal = 33.4; s = Math.max(scale, 0.9); cuts = []; }
    else { if (n === 1) rest = now - badT < rest * 2 ? Math.min(rest * 2, 300000) : 25000; /* не вышло вернуть чёткость: следующую попытку откладываем */ bad = scale; badT = now; s = Math.max(floor(), scale * clamp(Math.sqrt(goal * 0.98 / ema), 0.78, 0.95)); if (scale <= floor() + 0.02 && n > 3) view.degrade(); }
  } else { cuts = []; if (goal > 20 && ema < 25) goal = 16.7;
    if (scale < 0.78 && now - degT > 8000 && now - badT > 3000 && view.degrade()) { degT = now; rest = 25000; badT = Math.min(badT, now - 15000); } // кадров хватает, но картинка мельче нужного: меняем дорогой эффект на чёткость
    if (ema < goal * 1.04 && now - badT > 6000) { s = Math.min(1, scale * 1.06); if (s > bad * 0.97 && now - badT < rest) s = scale; } }
  if (Math.abs(s - scale) > 0.01) { scale = s; resize(); } scaleT = now;
}
// Замер скорости хранится вместе с настройками: сменились графика или точность, начинаем заново
function speedKey() { return `${SPEED_V}:${tier}:${N}`; }
function oldSpeed() { try { const s = JSON.parse(store.get('speed') || 'null'); return s?.key === speedKey() ? s.d : null; } catch { return null; } }
function keepSpeed() { store.set('speed', JSON.stringify({ key: speedKey(), d: pace.log.save() })); }
const SPEED_V = 1;
// Ровность: 120 кадров с рывками выглядят хуже ровных 60. Кадр не начинаем, пока видеокарта не доделала два прошлых
const pace = { prev: 0, vs: 16.7, raw: [], div: 1, n: 0, miss: 0, back: 20000, tryT: 0, gl: [], shown: 0, worst: 0, from: 0, fps: 0, gap: 0, sec: 0, log: new Speed(oldSpeed()) };
function gpuBusy() { const gl = renderer.getContext(), Q = pace.gl; while (Q.length && gl.getSyncParameter(Q[0], gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(Q.shift()); return Q.length >= 2; }
function refresh(d) { const p = pace; if (d > 3 && d < 45) p.raw.push(d); if (p.raw.length >= 50) { p.raw.sort((a, b) => a - b); p.vs = p.raw[12]; p.raw = []; } } // как часто обновляется экран
function even(ms, now) { // на быстрых экранах: либо каждый кадр, либо ровно через один
  const p = pace; p.n++; if (ms > p.vs * (p.div + 0.6)) p.miss++; if (p.vs > 10) { p.div = 1; p.n = p.miss = 0; return; }
  if (p.n < 90) return; const k = p.miss / p.n; p.n = p.miss = 0;
  if (p.div === 1 && k > 0.1) { p.div = 2; if (now - p.tryT < 15000) p.back = Math.min(p.back * 2, 600000); p.tryT = now; } else if (p.div === 2 && k < 0.03 && now - p.tryT > p.back) { p.div = 1; p.tryT = now; }
}
function frame(now) {
  requestAnimationFrame(frame); const p = pace, d = now - p.prev; p.prev = now; if (!S.ready || S.paused || S.switching) return; refresh(d); let ms = now - last; if (ms < p.vs * (p.div - 0.5)) return; if (gpuBusy() && ms < 250) return;
  last = now; p.shown++; p.worst = Math.max(p.worst, ms); if (now - p.from > 1000) { p.fps = Math.round(p.shown * 1000 / (now - p.from)); p.gap = Math.round(p.worst); p.shown = p.worst = 0; p.from = now; pace.log.add(sim.tsu || sim.flood > 0 ? sim.floodH > 1.5 ? 'mega' : 'wave' : sim.mudT > 0 ? 'mud' : S.walk ? 'walk' : 'top', p.fps, p.gap); if (++p.sec % 20 === 0) keepSpeed(); $('menu').hidden || fpsUI(); }
  ms = Math.min(200, ms); even(ms, now); adapt(ms, now); autosave(now); const k = Math.round(ms / p.vs); tick(Math.min((k > 0 && k < 5 ? k * p.vs : ms) / 1000, 0.066),ms/1000); // шаг кратен обновлению экрана: движение без дрожи
  const gl = renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (f) p.gl.push(f); gl.flush();
}
let clockT = 0;
function weather(dt) { // погода, время суток и всё, что от них зависит
  const w = view.weather, k = S.speed ? 1 : 0; w.update(dt * k); view.waves = w.wave; sim.wave = 0.35 + w.wave * 0.42; sim.rain = winterMode&&!thawMode?0:w.rain; sim.u.uSnowing.value = !winterMode ? -1 : thawMode ? 0 : 1; sim.u.uGrow.value = winterMode ? 0 : GROW[year.name] / 2700; if (winterMode || sim.meltwater > 0) { const run = thawMode ? clamp(sim.winter.melt * 5, 0, 1) * clamp((1 - sim.winter.melt) * 6, 0, 1) : 0; sim.meltwater = (sim.meltwater || 0) + (run - (sim.meltwater || 0)) * (1 - Math.exp(-dt * S.speed / 20)); if (sim.meltwater < 0.01 && !run) sim.meltwater = 0; } // талая вода поднимает реки
  // Дождь только под тучей: в стороне от неё лишь чуть пасмурно
  const c = view.cam.position, high = clamp((c.y - 160) / 320, 0, 1), here = w.at(c.x, c.z) * (1 - 0.55 * high); w.focus = S.walk ? me : { x: clamp(orb.x, -1500, 1500), z: clamp(orb.z, -1500, 1500) }; if (dt) S.wetHere = (S.wetHere || 0) + (here - (S.wetHere || 0)) * (1 - Math.exp(-dt * 0.9)); else S.wetHere = here; view.u.uRainy.value = Math.min(1, 0.16 * w.wet + 0.84 * (S.wetHere || 0)); w.put(sim.u.uCells.value); if (sim.rain > 0 || sim.meltwater > 0 || sim.soak?.size) sim.feed(dt * S.speed, (x, z) => w.at(x, z));
  if (!clock || !S.speed) return; hour = advanceHour(hour,dt,life ? DAY_MINUTES : dayMinutes); clockT += dt; if (clockT < 1) return; clockT = 0; view.setHour(hour, true); $('menu').hidden || hourUI();
}
function tick(dt, elapsed=dt) {
  flight(dt); S.walk ? moveWalk(dt) : moveOrbit(dt); rumble(); view.cam.updateMatrixWorld();
  games.walk(S.wetY || 0, S.walk ? S.wetD || 0 : 0); aim(); sim.pick(O, D, S.tool === 3 || (handActive() && S.hand === 'rod') || (life && handActive() && S.hand === 'hands' && !sim.lifted) || (handActive()&&S.hand==='wall'&&S.buildKind==='deck')||(winterMode&&handActive()&&S.hand!=='dig'&&!sim.carried&&!sim.lifted));
  manualTick(dt);
  if (S.down && S.tool >= 1 && S.tool <= 3) { sim.brush(S.tool, S.size, dt * power(), S.fresh, S.tool === 2 ? MATS[S.mat] : null); S.fresh = false; if (S.tap && (S.tapT -= dt) <= 0) use(false); }
  tickMeteor(dt);
  const physicsDt = sim.advance(elapsed * S.speed);
  surge();sim.winter.washed=sim.vals[29];
  if(sim.tsu||sim.flood>0){
    if(sim.winter.active){if(sim.vals[29]>.15)sim.winter.clear();sim.winter.bank.wait=Math.min(.8,sim.winter.bank.wait+physicsDt);} // лёд сносит только там, где прошла вода
  }else if(sim.winter.active){
    const air=year.air(seasonLong())+(thawMode?2:4)*Math.sin((hour-8)*Math.PI/12)-(thawMode?1:3)*view.weather.at(view.cam.position.x,view.cam.position.z);
    const beforeCold=sim.winter.cold;
    sim.winter.climate(physicsDt,air);
    sim.winter.snowfall(physicsDt,view.weather.at(S.walk?me.x:orb.x,S.walk?me.z:orb.z),view.weather.vec.z);
    if(sim.winter.cold!==beforeCold)sim.edited=true;
    snowWorld(physicsDt);thawWorld(physicsDt,air);slideWorld(physicsDt);icicleWorld(physicsDt,air);
    sim.winter.stress(physicsDt,(event,site)=>{
      iceEvent(event,site);
    });
  }
  seasonWorld(Math.min(elapsed,.5)*S.speed);omenWorld(physicsDt);mudWorld(physicsDt);wild.step(physicsDt,dt);volcano.step(physicsDt,dt);volcano.fate(life,omen);floats.step(physicsDt,dt);town.step($('menu').hidden?physicsDt:0);herds.step(physicsDt,dt);
  games.step(sim.tsu||sim.flood>0?0:physicsDt,thawMode?Math.max(0,sim.winter.temp||0):0);
  sim.winter.update(physicsDt);sim.iceJams(physicsDt);sim.winter.prune(view.cam.position.x,view.cam.position.z);
  sim.eye = view.cam.position; sim.updateTimber(elapsed, physicsDt, S.walk ? shoulder() : null, getWalls()); if (sim.lifted && S.walk) carryStone(sim.lifted); angle(dt); held(dt); view.ghost = handActive() && sim.lifted ? S.place : null;
  view.foot = S.walk;
  sim.bankX=S.walk?me.x:orb.x;sim.bankZ=S.walk?me.z:orb.z;
  if (S.walk) sim.readProbe(me.x, me.z, me.x, me.z, me.x, me.z,handActive() ? S.handTree : null); else sim.readProbe(me.x, me.z, view.cam.position.x, view.cam.position.z, orb.x, orb.z);
  view.u.uTool.value = S.tool <= 4 && S.tool && (S.hover || S.down || S.walk) ? (S.tool === 4 ? 3 : S.tool) : 0; view.u.uR.value = S.tool === 4 ? 4 : Math.max(S.size, sim.L * 1.35); if(handActive()&&S.hand==='dig'&&S.target){view.u.uTool.value=S.pour?2:1;view.u.uR.value=S.target.snow ? .95 : RADIUS;}
  weather(elapsed); live(elapsed); thermoUI(elapsed);
  view.camp.update(sim, view.cam.position, life, bushesNear, view.exp, view.fires?.near || volcano.glow(view.cam.position));
  view.updateHydro(sim,S.hydroFirst,handActive()?S.handPreview:S.hydroPreview);{const g=handActive()?S.partGuide:null,m=g&&MINE[g.kind]?g:null;caves.step(physicsDt);caves.show(view,elapsed,m);view.updateManualObjects(sim,m?null:g);floats.draw(view,m?null:g);} view.render(sim, dt, physicsDt); sound.update(sim, S, view, dt);
}
function held(dt) { // инструмент в руках и зарубка на стволе
  const h = view.held, on = handActive() && !view.sub && S.ready && !S.dive, T_ = S.target, m = on && S.hand === 'axe' && T_?.n > 0 ? T_ : null; if (!on) S.swing = null; if (m) { const b = m.b, t = m.t; m.kind === 'tree' ? h.notch({ x: t.x, y: S.mark?.id === m.id ? S.mark.y : m.y + 1, z: t.z, ax: 0, ay: 1, az: 0, r: 0.22 * t.s }, m.n / m.need) : b ? h.notch(b.state === 'log' ? { x: b.x, y: b.y, z: b.z, ax: Math.cos(b.yaw), ay: Math.tan(b.pitch || 0), az: Math.sin(b.yaw), r: b.radius * 0.93 } : { x: b.x + Math.cos(b.yaw) * 1.6, y: b.y + 0.05 + 1.6 * Math.cos(b.angle), z: b.z + Math.sin(b.yaw) * 1.6, ax: Math.cos(b.yaw), ay: Math.cos(b.angle), az: Math.sin(b.yaw), r: b.radius * 0.8 }, m.n / m.need) : h.notch(null, 0); } else h.notch(null, 0);
  h.update(dt, view.cam, on ? sim.carried ? 'one' : sim.lifted || games.held ? 'lift' : S.hand === 'hands' && !S.swing ? '' : S.hand + (life && ['axe', 'dig', 'pick'].includes(S.hand) ? 'Stone' : '') : '', S.swing ? Math.min(1, S.swing.t) : null, me.bob, !!sim.carried); h.line(on ? angler : null, view.cam, performance.now() / 1000);
}
function rumble() {
  S.roar = S.speed ? waveSound(sim.tsu, view.cam.position) : 0;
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
// Стоит ли человек на корке, а не в воде
const frozenOver = (w, level) => { const h = w.holeAt(me.x, me.z); return !h || h.young >= 0.34 && me.y > level - 0.32; };
// Человек ушёл под лёд: холод, брызги и бревно из рук
function plunge(level) { S.climb = 0; sound.hit('splash'); sound.hit('shatter', 0.5); iceBurst(me.x, level, me.z); kick(0.05); navigator.vibrate?.([80, 40, 80]); if (sim.carried) putLog(); if (sim.lifted) putStone(); if (life) { life.warm = clamp(life.warm - 12, 0, 100); tip('Ты провалился под лёд! Плыви к краю и выбирайся, вода отнимает тепло'); } else tip('Лёд провалился. Плыви к краю и держись вперёд'); }
// Край льда: человек упирается в него и вытягивает себя, пока держит вперёд
function climbOut(dt, level, push, s, c, f, r, under) {
  const w = sim.winter, x = c * r - s * f, z = -s * r - c * f, l = Math.hypot(x, z) || 1; if (under) { me.x = S.free.x; me.z = S.free.z; w.dx = w.dz = 0; } if (!push || !S.free) return;
  const was = S.climb || 0; S.climb = was + dt / (life ? 2.6 : 1.5); if (Math.floor(was * 3) !== Math.floor(S.climb * 3)) { sound.hit('creak', 0.6); sound.hit('splash', 0.35); kick(0.012); } if (S.climb < 1) return;
  S.climb = S.edge = 0; S.free = null; for (const d of [0.75, 1.05, 1.4]) { if (!w.sunk(me.x + x / l * d, me.z + z / l * d)) { me.x += x / l * d; me.z += z / l * d; break; } } me.y = level + 0.02; me.vy = 0; S.wasIce = true; sound.hit('splash', 0.5); sound.hit('slide'); tip(life ? 'Выбрался! Скорее к костру' : 'Выбрался');
}
function pan(r, f) { const s = Math.sin(orb.yaw), c = Math.cos(orb.yaw); orb.x = clamp(orb.x + c * r - s * f, -LIM, LIM); orb.z = clamp(orb.z - s * r - c * f, -LIM, LIM); }
function moveWalk(dt) {
  if (caves.walk(dt)) return;
  const a=sim.vals, inn=sim.room(me.x,me.z,me.y||a[0]), own=inn&&inn.level!==null; // в доме пол и вода свои
  const ground=own&&inn.floor!==null?Math.max(a[0],inn.floor):a[0], water=own?Math.max(0,inn.level-ground):Math.max(0,a[1]), level=ground+water, vx=own?0:a[4],vz=own?0:a[5];
  S.room=inn;S.wetY=level;S.wetD=own?0:water;
  const w=sim.winter, deck=floorAt(sim.parts,me,ground),wood=!!floats.under()||deck>ground&&deck>=level;
  const winter=w.active&&sim.ready&&!wood;
  const bank=winter&&!own&&ground>=1.5;
  const shoreT=clamp((a[43]-.30)/(.53-.30),0,1);
  const cover=bank?shoreT*shoreT*(3-2*shoreT):own?1:a[43];
  const drift=winter&&!shelter(inn)?sim.winter.snowAt(me.x,me.z,ground,water,cover):0;
  const dive=S.dive&&!own&&water>1.2,h=winter&&!dive&&!own&&(!bank||a[43]>.52)&&!((sim.tsu||sim.flood>0)&&a[29]>.15)?sim.winter.iceAt(me.x,me.z,level,water,Math.hypot(vx,vz)):0;
  const impact=me.vy<-3?Math.min(4,-me.vy*.5):0;
  const running=keys.has('ShiftLeft')||!!me.dash;
  let f = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')) - me.my, r = (keys.has('KeyD') || keys.has('ArrowRight')) - (keys.has('KeyA') || keys.has('ArrowLeft')) + me.mx;
  if (life?.dead) f = r = 0;
  const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; }
  if (S.ride && games.ride(dt, -me.my || f, r, a)) return;
  if (S.helm && floats.steer(dt, -me.my || f, r)) return;
  const B_ = floats.under(); // судно под ногами
  // Провалился ли лёд здесь, и держит ли человека льдина: лёд легче воды всего на 83 кг в кубометре.
  const hollow=h>0&&w.sunk(me.x,me.z),raft=winter&&!dive&&(hollow||!h)&&water>.04?w.floeAt(me.x,me.z):null,weight=80+(sim.carried?60:sim.lifted?90:0),afloat=!!raft&&(me.y>level+.6?w.carries(raft)>weight:w.stand(raft,me.x,me.z,weight));
  if(h&&!hollow&&me.y<=level+.05&&me.y>=level-.32&&me.vy<=0){
    const event=w.load(me.x,me.z,level,h,vx,vz,dt,running&&l>.02,!!sim.carried||!!sim.lifted,impact);
    if(event){
      sim.edited=true;
      S.creakT=performance.now()+1600;
      if(event==='strain'&&performance.now()>(S.creakS||0)){S.creakS=performance.now()+700;sound.hit('creak',.7);}
      if(event!=='strain')sound.hit('iceCrack');
      if(event==='iceCrack')sound.hit('iceGroan',.8);
      if(event==='shatter')kick(.045);
    }
  }
  if(raft&&!afloat&&!raft.sunk){raft.sunk=true;w.kick(raft,{x:me.x,z:me.z,power:1.4});} // маленькая льдина уходит из-под ног
  // Из полыньи на лёд сразу не выйти: край надо нащупать, упереться и вытянуть себя.
  if(!dive&&water>.75&&me.y<level-.32&&(hollow||!h)&&!raft)S.free={x:me.x,z:me.z,t:performance.now()};
  const under=h>0&&!hollow&&water>.75&&me.y!==0&&me.y<level-.32&&S.free&&Math.hypot(S.free.x-me.x,S.free.z-me.z)<3;
  if(hollow&&water>.75&&S.wasIce&&!under)plunge(level);
  if(winter&&water>.05&&!frozenOver(w,level)&&me.y<level-.05)w.stir(me.x,me.z);
  S.wasIce=h>0&&!hollow&&!under;
  const frozen=!under&&(afloat||(h>0&&!hollow)),depth=frozen||wood||(bank&&a[43]<=.52)?0:water,swim=clamp((depth-.5)/.9,0,1),fell=-me.vy;
  me.depth=depth;me.flow=Math.hypot(vx,vz);me.run=running&&l>.02;
  const onIce=frozen&&me.y<=level+.05&&me.y>=level-.32&&me.vy<=0;
  const sag=afloat?level-w.top(raft,me.x,me.z):w.bend(dt,me.x,me.z,onIce&&!hollow?h:0,
    (sim.carried?1.65:1)*(running&&l>.02?1.45:1)*(w.cracked(me.x,me.z)?1.6:1),impact);
  const packed=drift>.03&&w.packed(me.x,me.z);
  const {layer:sludge,drag,sink}=mudUnderfoot(a,!sim.ready||wood||own||frozen||drift>.03,depth,me.y-ground);
  const label=under||S.climb>0?`Держись вперёд, выбирайся на лёд · ${Math.round(100*(S.climb||0))}%`:S.creakT>performance.now()&&frozen&&!afloat?'Лёд трещит под ногами, отойди!':h||raft?(frozen?afloat?'Льдина '+Math.round(raft.mass)+' кг':'Лёд '+Math.round(100*h)+' см'+(w.cracked(me.x,me.z)?' · трещины':''):raft?'Льдина не держит':'Полынья'):
    drift>.03?'Под ногами · снег '+Math.round(drift*100)+' см':sludge>=.01?'Под ногами · '+(a[38]>.5?'мокрый песок ':'грязь ')+Math.round(100*sludge)+' см':'';
  S.info=label;S.drift=drift;
  // Грязь вязкая: в ней вязнут, а не плавают, и она тащит за собой сильнее воды
  const load=own||frozen||wood?0:clamp((a[2]/Math.max(water,.05)-.18)/.3,0,1),mire=load*clamp((depth-.12)/.5,0,1);me.mire=mire;if(mire>.35&&!S.mired){S.mired=true;tip('Ты в грязи: выбирайся вбок, а не вниз');navigator.vibrate?.(120);}else if(mire<.05)S.mired=false;
  const sp = (running ? 11 : 5.5) * (1 - .62 * mire) * (1-drag) * (drift>.03 ? Math.max(.19,.78-drift*(packed ? .25 : .56)) : 1) * (1 - swim * 0.55) * (sim.carried ? .7 : sim.lifted ? heavy(sim.lifted) : games.slow()) * (S.skate && !frozen ? .55 : 1), s = Math.sin(me.yaw), c = Math.cos(me.yaw), push = clamp(depth / 0.9, 0, 1) * 0.85;
  const from={x:me.x,z:me.z};
  S.edge=under?.4:Math.max(0,(S.edge||0)-dt);if(!(S.edge>0))S.climb=frozen?0:Math.max(0,(S.climb||0)-dt*.5);
  // На льду ноги скользят: разогнаться и остановиться трудно, бегом ещё труднее. Снежная корка держит лучше.
  const grip=frozen?1-Math.exp(-dt*(afloat?2.6:running?1.15:1.9)):sink>.01?1-Math.exp(-dt/(.035+sink*.8)):1;
  const skating=S.skate&&frozen&&!afloat&&me.y<=level+.06;
  if(skating){const v=games.glide(dt,f,r,running);S.info='Коньки · '+Math.round(v*3.6)+' км/ч'+(S.creakT>performance.now()?' · лёд трещит!':'');}
  else{const q=dive?Math.cos(me.pitch)*.5:1;w.dx+=((c*r*(dive?.5:1)-s*f*q)*sp+vx*push-w.dx)*(dive?1-Math.exp(-dt*3):grip);w.dz+=((-s*r*(dive?.5:1)-c*f*q)*sp+vz*push-w.dz)*(dive?1-Math.exp(-dt*3):grip);if(!S.ride)S.lean=(S.lean||0)*Math.exp(-dt*8);}
  if(S.edge>0&&!frozen)climbOut(dt,level,l>.25,s,c,f,r,under);
  if(afloat&&me.y<=w.top(raft,me.x,me.z)+.08&&me.vy<=0){
    const x=me.x-raft.x,z=me.z-raft.z;
    me.x+=(raft.dx-raft.spin*z)*dt;
    me.z+=(raft.dz+raft.spin*x)*dt;
  }
  me.x=clamp(me.x+w.dx*dt,-LIM,LIM);me.z=clamp(me.z+w.dz*dt,-LIM,LIM);
  if (depth < 1 && a[22] < 0.4) blockTrees(ground); if (depth < 1.5) blockRocks(); if (!sim.carried || sim.timber.length > 1) blockLogs(); blockWalls(from);collideParts(sim.parts,from,me);floats.block(from);blockStones(sim.stones,me);games.shove(dt); // поваленное дерево не мешает
  if (!sim.ready) return;
  games.offer({frozen,drift,depth,wood});
  if(dive&&games.swim(dt,{ground,level,water,f,r})){infoUI();view.cam.position.set(me.x,me.y+1.72,me.z);view.cam.rotation.set(me.pitch,me.yaw,0);return;}
  view.iceRoof=0;infoUI();
  const foot = Math.max(frozen?level-sag:Math.max(floorAt(sim.parts,me,ground), ground + depth - 1.35,ground+snowSupport(drift,w.melt,!!sim.carried)), stoneFloor(sim.stones,me,ground), floats.under()?.y ?? -1e9); if (B_) S.wetD = 0;
  if(me.y===0)me.y=foot;
  if(me.y<=foot+.05&&me.vy<=0&&depth<1.1){
    w.travel+=l>.02?Math.hypot(me.x-from.x,me.z-from.z):0;
    if((impact||!skating)&&(impact||w.travel>=Math.max(.55,(running?2.1:1.42)-drift*.83))){
      w.travel=0;
      const kind=frozen?'ice':drift>.03?'snow':material(a,wood);
      if(sludge>.004&&depth<.05){
        sim.mudSide=-(sim.mudSide||1);
        const side=sim.mudSide*.11;
        sim.footMud.push({x:me.x+c*side,z:me.z-s*side,yaw:me.yaw,time:sim.time,pressure:Math.min(1,.4+sink*5+(running?.24:0))});
        if(sim.footMud.length>24)sim.footMud.shift();
      }
      sound.step(kind,impact ? 1 : running ? .8 : .58);
      if(kind==='snow'){w.stamp(me.x,me.z,me.yaw,running||impact>0,drift,packed,!!sim.carried);sim.edited=true;const n=impact?20:running?11:drift>.35?5:0;if(n)view.held.burst(me.x+s*.1,ground+drift*.9,me.z+c*.1,[1.35,1.42,1.5],n,impact?2.4:running?1.9:1.1,.011,ground+drift*.8);}
    }
  } // в глубокой воде плывём
  if (me.y <= foot + 0.05) { const up = (foot - me.y) * Math.min(1, dt * 14); me.y += me.y >= ground - 0.05 ? Math.min(up, 5 * dt) : up; /* накрыло водой: всплываем, а не выскакиваем */ if (life && fell > 0 && depth < 1) life.land(fell); me.vy = !life?.dead && (keys.has('Space') || me.jump) ? 5.2*(1-drag*.68) : 0; if (me.vy) me.y += 0.07; me.jump = false; } else me.vy -= 14 * dt;
  me.y = Math.max(me.y + me.vy * dt, Math.min(foot, me.y + 6 * dt)); if (me.y < ground - 0.5) me.y = ground;
  me.bob += Math.min(1, l) * sp * (skating ? .28 : 1) * dt * (me.y < foot + 0.1 ? 1 : 0);
  me.mudSink=((me.mudSink||0)-sink)*Math.exp(-dt*8)+sink;
  view.cam.position.set(me.x, me.y + 1.72 - me.mudSink + Math.sin(me.bob * 1.6) * 0.045 + swim * view.waves * 0.4 * clamp((depth - 3) / 6, 0, 1), me.z); view.cam.rotation.set(me.pitch, me.yaw, S.lean || 0);
}
function infoUI() { const info = $('winterInfo'), t = S.alarm || S.info || ''; info.hidden = !t; if (info.textContent !== t) info.textContent = t; }

/* ---------- снег на деревьях и у преград ---------- */
function treesNear(x, z, R) { const out = []; for (let i = Math.floor((x - R) / 4); i <= Math.floor((x + R) / 4); i++) for (let j = Math.floor((z - R) / 4); j <= Math.floor((z + R) / 4); j++) for (const t of grid.get(i * 4096 + j) || []) if (Math.hypot(t.x - x, t.z - z) < R && !sim.felled.has(treeKey(t))) out.push(t); return out; }
// Снег падает с веток: k какая доля, loud слышно ли
function shedTree(t, k, loud = 1) {
  if (!winterMode || !sim) return; const drop = sim.winter.shake(treeKey(t), t.x, t.z, k); if (drop < 0.06) return; const y = treeBase(t), n = Math.round(4 + 12 * drop), near = clamp(1 - Math.hypot(t.x - me.x, t.z - me.z) / 40, 0, 1);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, h = Math.random(), r = (0.3 + 1.7 * (1 - h) * Math.random()) * t.s; view.dust.emit({ x: t.x + Math.cos(a) * r, y: y + (1.4 + 5 * h) * t.s, z: t.z + Math.sin(a) * r, vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.5, vy: -0.6, size: 0.28 + 0.35 * Math.random(), grow: 0.55, life: 1.3 + 1.1 * Math.random(), alpha: 0.55 * Math.min(1, 0.5 + drop), sink: 5.5, drag: 1.3, floor: y + 0.2 }); }
  view.held.burst(t.x, y + 3.2 * t.s, t.z, [1.35, 1.42, 1.5], Math.round(16 * drop), 1.7, 0.028, y + 0.3); if (loud && near) { sound.hit('flump', near * loud * drop); sound.hit('snow', near * loud * drop * 0.6, 0.15); }
  sim.winter.relief.add(t.x, t.z, 1.6 * t.s, 0.05 * drop);
}
let gustT = 0, driftT = 0, softT = 0, dripT = 0;
// Оттепель: капает с крыш и деревьев, снег съезжает с веток, снежные стены оседают
function thawWorld(dt, air) {
  if (!(dt > 0) || air <= 0) return; const w = sim.winter; if ((softT += dt) > 2) { sim.soften(softT * air / 1700); softT = 0; }
  if (!S.walk || w.melt > 0.98 || (dripT += dt) < 0.16) return; dripT = 0; const T = treesNear(me.x, me.z, 16);
  if (T.length && Math.random() < 0.05) shedTree(T[Math.random() * T.length | 0], 0.35 + 0.4 * Math.random(), 0.7);
  const roofs = w.icicle > 0.1 ? sim.parts.filter((p) => p.kind === 'deck' && p.y - (p.g ?? p.y) > 1.4 && Math.hypot(p.x - me.x, p.z - me.z) < 14) : []; let x, y, z;
  if (roofs.length && Math.random() < 0.7) { const p = roofs[Math.random() * roofs.length | 0], u = Math.random() * 1.9 - 0.95, s = Math.random() < 0.5 ? 1 : -1, X = Math.random() < 0.5; x = p.x + (X ? s : u); z = p.z + (X ? u : s); y = p.y - 0.25 - 0.3 * w.icicle; }
  else if (T.length) { const t = T[Math.random() * T.length | 0], a = Math.random() * 6.28, r = (0.5 + 1.2 * Math.random()) * t.s; x = t.x + Math.cos(a) * r; z = t.z + Math.sin(a) * r; y = treeBase(t) + (1.6 + 2 * Math.random()) * t.s; } else return;
  view.held.burst(x, y, z, [0.72, 0.84, 0.90], 1, 0.05, 0.016, y - 3); const d = Math.hypot(x - me.x, z - me.z); if (d < 9 && Math.random() < 0.6) sound.hit('drip', 1 - d / 9, 0.45);
}
/* ---------- лавины ---------- */
let slide = null, slideT = 0, slideNext = 90, slideWarn = false;
const slideGround = (x, z) => { const G_ = sim.land, g = G_ || sim.ground || island.data, q_ = G_ ? 1 : 4, u = clamp((x / WORLD + 0.5) * N - 0.5, 0, N - 1.01), v = clamp((z / WORLD + 0.5) * N - 0.5, 0, N - 1.01), i = Math.floor(u), j = Math.floor(v), f = u - i, t = v - j, k = (j * N + i) * q_; return (g[k] * (1 - f) + g[k + q_] * f) * (1 - t) + (g[k + N * q_] * (1 - f) + g[k + N * q_ + q_] * f) * t; }; // sim.land: высоты из последнего сохранения, вода успела их поменять
function keepLand(s, data, cover) { s.cover = cover; const P = s.pool ||= new Uint8Array(s.N * s.N); for (let i = 0; i < P.length; i++) P[i] = data[i * 4 + 1] > 0.08 ? 1 : 0;  const n = s.N * s.N, L = s.land?.length === n ? s.land : s.land = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = data[i * 4]; }
/* ---------- сель: склон размок после ливня и стекает грязью ---------- */
let mud = null, mudNext = 40, mudLook = 0;
const looseAt = (x, z) => island.data[(clamp((z / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp((x / WORLD + 0.5) * N | 0, 0, N - 1)) * 4 + 3];
function materialAt(x,z){
  const data=island.soil,n=Math.sqrt(data.length/4);
  const i=clamp(Math.floor((x/WORLD+.5)*n),0,n-1);
  const j=clamp(Math.floor((z/WORLD+.5)*n),0,n-1);
  const k=(j*n+i)*4;
  return [data[k]/255,data[k+1]/255,data[k+2]/255,data[k+3]/255];
}
// Билинейная выборка как у tSoil0 на срезе.
function profileAt(x,z){
  const data=island.soil,n=Math.sqrt(data.length/4);
  const u=clamp((x/WORLD+.5)*n-.5,0,n-1),v=clamp((z/WORLD+.5)*n-.5,0,n-1);
  const i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j;
  const a=(j*n+i)*4, b=i<n-1?a+4:a, row=j<n-1?4*n:0;
  const out=[];
  for(let k=0;k<4;k++)out.push(((data[a+k]*(1-f)+data[b+k]*f)*(1-g)
    +(data[a+k+row]*(1-f)+data[b+k+row]*f)*g)/255);
  return out;
}
function startMud(asked, at = null,rockfall=false) {
  if (mud || sim.tsu || sim.flood > 0) return false; const P = at || (S.walk ? me : { x: orb.x, z: orb.z }), way = pickMud(slideGround, looseAt, P, at ? { rockfall, from: 30, to: 260 } : asked ? { rockfall, from: 50, to: S.walk ? 560 : 1100 } : { rockfall, wet: (x, z) => sim.damp.at(x, z), to: 520 }); if (!way) return false;
  if (asked) { sim.snapshot(); showUndo(); } const k = asked ? 1.15 : 0.7 + 0.5 * Math.random(); mud = { ...source(way, k), way, wait: asked ? 1.5 : 7, asked, last: way.path[way.path.length - 1] };
  mud.rockfall=rockfall;
  const wetAt=(x,z)=>asked&&!rockfall?1:sim.damp.at(x,z);
  mud.wet=wetAt(way.x,way.z);
  mud.bodies=release(mud,slideGround,looseAt,wetAt,Math.random,materialAt);
  if(rockfall)mud.rate=0;
  mud.check=0;mud.felled=0;mud.tracks=[];sim.damp.spend(way.x, way.z);
  const d = Math.hypot(way.x - P.x, way.z - P.z), near = clamp(1.15 - d / 700, 0.25, 1); sound.hit('crack', near); sound.hit('stone', near, 0.4); sound.hit('stone', near * 0.7, 0.9);
  if (asked && !S.walk) { const m = way.path[Math.min(way.path.length - 1, 14)], h = Math.atan2(m.x - way.x, m.z - way.z); fly = { x: m.x, z: m.z, yaw: h + 0.7, pitch: 0.42, dist: 260, t: 0 }; }
  at || tip(rockfall?'Обвал · уходи в сторону от склона!':asked ? 'Склон размок: сейчас сойдёт сель' : 'Склон размок и трещит. Сейчас сойдёт сель, уходи в сторону!'); if (S.walk) navigator.vibrate?.([80, 60, 80]); return true;
}
function mudWorld(dt) {
  if (!(dt > 0)) return; const W_ = view.weather; sim.damp.update(dt, (x, z) => sim.rain > 0 ? W_.at(x, z) : 0, sim.meltwater || 0);
  if (!mud) { if ((mudNext -= dt) > 0) return; mudNext = 6; if (Math.random() < 0.4 && (Math.random()<.32&&startMud(false,null,true)||startMud(false))) mudNext = 300; return; }
  const c = view.cam.position; if (mud.wait > 0) { mud.wait -= dt; if (mud.wait > 0) return; sound.hit('roar', clamp(1.15 - Math.hypot(mud.x - c.x, mud.z - c.z) / 700, 0.2, 1)); sim.edited = true; }
  sim.slideScar=mud;sim.mudT=20;
  const prev=mud.t;
  for(let left=dt;left>0;left-=.15){
    const step=Math.min(.15,left);
    mud.t+=step;
    const k=pour(mud.t);
    if(k>0)sim.melt(mud,step,k);
  }
  advance(mud.bodies,dt,slideGround,sim.hydro);
  if((mud.check-=dt)<=0){
    mud.check=.18;
    const pile=jams(mud.bodies);
    if(pile.length||sim.jam?.length){sim.jam=pile;sim.setBars();}
    for(const p of mud.bodies){
      if(p.delay<=0&&p.r>1&&p.wear<.83){
        if(p.lastX!==undefined&&Math.hypot(p.x-p.lastX,p.z-p.lastZ)>1.2){
          mud.tracks.push({x:p.lastX,z:p.lastZ,dx:p.x-p.lastX,dz:p.z-p.lastZ,t:mud.t});
          if(mud.tracks.length>360)mud.tracks.shift();
          p.lastX=p.x;p.lastZ=p.z;
        }
        if(p.lastX===undefined){p.lastX=p.x;p.lastZ=p.z;}
      }
      if(p.delay>0||p.r<1||Math.hypot(p.vx,p.vz)<3||mud.felled>=18)continue;
      for(const tree of treesNear(p.x,p.z,p.r+.4)){
        if(sim.fellTree(tree,treeBase(tree),Math.atan2(p.vz,p.vx))){
          mud.felled++;sim.lightDirty=2;sound.hit('crack',clamp(1-Math.hypot(p.x-c.x,p.z-c.z)/180,0,1));break;
        }
      }
    }
  }
  if(mud.asked&&!mud.rockfall&&prev<.35&&mud.t>=.35)tip('Оползень · пласт грунта сползает вниз');
  if(mud.asked&&!mud.rockfall&&prev<4.8&&mud.t>=4.8)tip('Сель · вода уносит грунт и камни');
  // гул и дрожь: пока поток бежит, он где-то на своём пути
  const L = mud.way.path, i = Math.min(L.length - 1, Math.floor(mud.t * 1.5)), d = Math.hypot(L[i].x - c.x, L[i].z - c.z), v = clamp(1.4 - mud.t / 45, 0, 1);
  if ((mud.roar = (mud.roar || 0) - dt) < 0 && v > 0.1) { mud.roar = 1.5; sound.hit('roar', clamp(1.05 - d / 450, 0.05, 1) * v); if (Math.random() < 0.6) sound.hit('stone', clamp(1 - d / 220, 0, 1) * v, 0.3); }
  if (S.walk && dt > 0 && d < 180 && v > 0.1) { const q = (1 - d / 180) ** 2 * 0.0015 * v, t = performance.now() / 1000; c && (view.cam.rotation.x += Math.sin(t * 30) * q, view.cam.rotation.y += Math.sin(t * 25 + 2) * q * 0.7); }
  if (mud.t > LIVE) { sim.slideScar=null;sim.jam=[];sim.setBars();mud = null; doSave(); }
}
function startSlide(asked,impact=null) {
  if (slide || !winterMode || sim.tsu || sim.flood > 0) return false; const P = S.walk ? me : { x: orb.x, z: orb.z }, way = impact
    ? pickSlope(slideGround,impact,Math.random,impact.radius*1.65,impact.radius*6)
    : pickSlope(slideGround,P,Math.random,60,asked ? S.walk ? 520 : 900 : 380);
  if (!way) return false;
  if(impact){
    const p=way.path[0];
    if(!(sim.winter.snowAt(p.x,p.z,p.y,0)>.32))return false;
  }
  slide = new Avalanche(slideGround, way.path[0]); slide.felled = 0; slideWarn = false; sim.edited = true; const near = clamp(1.15 - Math.hypot(way.path[0].x - P.x, way.path[0].z - P.z) / 700, 0.25, 1); sound.hit('crack', near); sound.hit('roar', near, 0.25);
  if (asked && !S.walk) { const m = way.path[way.path.length >> 1]; orb.x = m.x; orb.z = m.z; orb.dist = clamp(orb.dist, 150, 330); } tip(asked ? S.walk ? 'Лавина сошла: ищи белое облако на склоне' : 'Лавина сошла' : 'Грохот на склоне: сошла лавина!'); return true;
}
function slideWorld(dt) {
  if (!(dt > 0)) return; const w = sim.winter;
  if (!slide) { slideNext -= dt; if (slideNext > 0) return; slideNext = 20; if (S.walk && w.pile > 0.5 && w.melt < 0.3 && Math.random() < 0.12 && startSlide()) slideNext = 420; return; }
  const c = view.cam.position; slide.step(dt, (p, m) => { p.pend = (p.pend || 0) + m; if (p.pend < 0.012) return; m = p.pend; p.pend = 0; if (S.walk && Math.hypot(p.x - me.x, p.z - me.z) < 90) w.relief.add(p.x, p.z, 3.4, m * 1.9, (x, z, v) => Math.min(v, 2.1)); });
  const d = slide.near(me.x, me.z), dc = slide.near(c.x, c.z), v = slide.speed; slideT += dt;
  // облако: крупные клубы у фронта и пыль, которая висит позади
  if (slideT > 0.075) { slideT = 0; for (const p of slide.lanes) { if (!(p.mass > 0) || p.v < 1.5 || Math.random() < 0.35) continue; const q = Math.min(1, p.v / 16), s = 1.6 + 4.2 * q * Math.random(); view.dust.emit({ x: p.x + (Math.random() - 0.5) * 5, y: p.y + 0.8 + s * 0.45, z: p.z + (Math.random() - 0.5) * 5, vx: p.vx * 0.75, vz: p.vz * 0.75, vy: 0.8 + 2.4 * q * Math.random(), size: s, grow: 1.6 + 2.6 * q, life: 2.2 + 2.6 * Math.random(), alpha: 0.5 + 0.35 * q, sink: 0.25, drag: 0.8, floor: p.y - 0.5 }); } }
  if ((slide.roar = (slide.roar || 0) - dt) < 0 && v > 4) { slide.roar = 1.3; sound.hit('roar', clamp(1.1 - dc / 420, 0.08, 1) * Math.min(1, v / 14)); }
  if (S.walk && dt > 0 && dc < 160 && v > 4) { const k = (1 - dc / 160) ** 2 * 0.0015, t = performance.now() / 1000; view.cam.rotation.x += Math.sin(t * 33) * k; view.cam.rotation.y += Math.sin(t * 28 + 2) * k * 0.7; }
  // деревья: ближние падают стволами, остальных уносит вместе со снегом
  slide.tree = (slide.tree || 0) + dt; if (slide.tree > 0.12) { slide.tree = 0; let gone = 0; for (const p of slide.lanes) if (p.mass > 0 && p.v > 6) for (const t of treesNear(p.x, p.z, 3.6)) { if (slide.felled >= 60) break; slide.felled++; const yaw = Math.atan2(p.vz, p.vx); if (sim.timber.length < MAX_TIMBER / 2 && Math.hypot(t.x - c.x, t.z - c.z) < 130 && sim.fellTree(t, treeBase(t), yaw)) sound.hit('crack', clamp(1 - dc / 150, 0, 1)); else { sim.felled.add(treeKey(t)); gone++; } } if (gone) { sim.syncFelled(); sim.markManual(); } if (slide.felled) sim.lightDirty = 2;
    for (const q of sim.parts.slice()) { const p = slide.hit(q.x, q.z, 3.8); if (p && p.v > 5 && Math.abs(q.y - p.y) < 6 && sim.parts.includes(q)) sim.removePart(q, { g: p.y, d: 0, vx: p.vx, vz: p.vz }); } }
  if (S.walk && !life?.dead) {
    if (!slideWarn && d < 130 && v > 5) { slideWarn = true; tip('Лавина рядом! Уходи в сторону, не вниз'); navigator.vibrate?.([120, 60, 120]); }
    const p = slide.hit(me.x, me.z); if (p && Math.abs(me.y - p.y) < 5) { me.x = clamp(me.x + p.vx * dt * 0.8, -LIM, LIM); me.z = clamp(me.z + p.vz * dt * 0.8, -LIM, LIM); kick(0.02); if (!slide.caught) { slide.caught = true; sound.hit('flump'); navigator.vibrate?.(300); if (sim.carried) putLog(); if (sim.lifted) putStone(); } if (life) { life.hurt(Math.max(0, p.v - 4) * 1.6 * dt, 'slide'); life.warm = clamp(life.warm - 9 * dt, 0, 100); } }
  }
  if (!slide.live || slide.t > 60) { w.pile = Math.max(0, w.pile - 0.12); sim.edited = true; slide = null; doSave(); }
}
function snowWorld(dt) { // порывы ветра стряхивают снег, метель наметает его у стен, камней и стволов
  const w = sim.winter, W = view.weather, P = S.walk ? me : orb, wind = W.vec.z * (S.walk ? Math.min(1.4, 0.5 + 0.5 * sim.vals[23]) : 1); if (!(dt > 0) || !winterMode || !S.walk && orb.dist > 160) return;
  if ((gustT += dt * Math.max(0, wind - 1.05)) > 1.1) { gustT = -Math.random() * 0.8; const L = treesNear(P.x, P.z, 28).filter((t) => w.laden(treeKey(t)) > 0.35); if (L.length) shedTree(L[Math.random() * L.length | 0], 0.25 + 0.35 * Math.random(), 0.5); }
  const fall = W.at(P.x, P.z), blow = Math.max(0, W.vec.z - 0.9) * (0.25 + fall); driftT += dt; if (driftT < 0.7) return; const T = driftT; driftT = 0; if (blow < 0.12 || w.melt > 0.4 || sim.tsu || sim.flood > 0) return;
  const O_ = [], near = (o, R = 26) => Math.abs(o.x - P.x) < R && Math.abs(o.z - P.z) < R; for (const p of sim.parts) if (plate(p) && near(p) && Math.abs((p.g ?? p.y) - p.y) < 1) for (const k of [-0.6, 0.6]) O_.push({ x: p.x + (p.ax === 'x' ? k : 0), z: p.z + (p.ax === 'x' ? 0 : k), r: 0.6, h: 1.5 });
  for (const b of sim.stones) if (b.state === 'rest' && near(b)) O_.push({ x: b.x, z: b.z, r: radius(b), h: Math.min(1.4, half(b) * 1.7) }); for (const t of view.rocks.L) if (!t.gone && t.s > 0.35 && near(t)) O_.push({ x: t.x, z: t.z, r: t.s * 0.8, h: Math.min(1.8, t.s * t.sy * 0.9) });
  for (const t of treesNear(P.x, P.z, 12)) O_.push({ x: t.x, z: t.z, r: 0.35, h: 0.8 }); O_.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)); if (O_.length > 28) O_.length = 28;
  if (O_.length && w.relief.drift(O_, W.vec.x, W.vec.y, T * blow * 0.012, (x, z) => !!sim.room(x, z, me.y))) sim.edited = true;
}

/* ---------- стволы деревьев не пускают сквозь себя ---------- */
let grid = new Map(); const gk = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
let bgrid = new Map(); const bk = (x, z) => Math.floor(x / 16) * 4096 + Math.floor(z / 16);
function indexBushes() { bgrid = new Map(); for (const t of island.bushes) { const b = { ...t, id: treeKey(t) }, k = bk(t.x, t.z); bgrid.has(k) ? bgrid.get(k).push(b) : bgrid.set(k, [b]); } }
function bushesNear(x, z, R) { const out = []; for (let i = Math.floor((x - R) / 16); i <= Math.floor((x + R) / 16); i++) for (let j = Math.floor((z - R) / 16); j <= Math.floor((z + R) / 16); j++) for (const b of bgrid.get(i * 4096 + j) || []) if (Math.hypot(b.x - x, b.z - z) < R) out.push(b); return out; }
function indexTrees() { grid = new Map(); for (const t of island.trees) { const k = gk(t.x, t.z); grid.has(k) ? grid.get(k).push(t) : grid.set(k, [t]); } }
function blockRocks() { for (const t of view.rocks.L) { if (t.gone) continue; const dx = me.x - t.x, dz = me.z - t.z, R = t.s * Math.min(t.sx, t.sz) * 0.85 + 0.25; if (t.s < 0.7 || dx > R || dx < -R || dz > R || dz < -R) continue; const d = Math.hypot(dx, dz); if (d < R && d > 1e-3 && me.y < t.h + t.s * t.sy * 0.9) { me.x = t.x + dx / d * R; me.z = t.z + dz / d * R; } } }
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
      for(const e of liveEdges(item,sim.N))segments.push({a:{x:w(e.a[0]),z:w(e.a[1])},b:{x:w(e.b[0]),z:w(e.b[1])},crest:item.crest,radius});
    }
    wallCache={sim,version:sim.hydroVersion,segments};
  }
  return wallCache.segments;
}
function blockWalls(from){for(const seg of getWalls())collideWall(from,me,seg);}

/* ---------- руки: рубка ударами, лопата, стройка, переноска ---------- */
const HANDS = ['hands', 'axe', 'dig', 'pick', 'wall', 'rod', 'snow'], ACT = { pick: 'Долбить', snow: 'Бросить', hands: 'Толкнуть', axe: 'Рубить', dig: 'Копать', wall: 'Поставить', rod: 'Забросить' }, SWING = { pick: 0.62, snow: 0.40, hands: 0.42, axe: 0.55, dig: 0.70, wall: 0.45, rod: 0.62 };
const twigs = new Map(), angler = new Angler(); // сколько веток отломано от дерева; удочка
const BARK = [0.24, 0.15, 0.08], CHIP = [0.62, 0.43, 0.22], LEAVES = [0.10, 0.19, 0.05], DIRT = [0.20, 0.13, 0.07], GRAB = 3.6;
const HARD = { earthwall:'earth', logwall: 'log', rockwall: 'rock' }, ROCKC = [0.36, 0.35, 0.33], rocks_ = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'камень' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'камня' : 'камней'}`;
const SNOWY = { snowwall: 'panel', snowroof: 'deck', icewall: 'panel' }, matOf = (k) => k === 'icewall' ? 'ice' : 'snow', ICE = [0.62, 0.86, 1], blocks = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'льдина' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'льдины' : 'льдин'}`, SNOW = [1.35, 1.42, 1.5], lumps = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'ком' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'кома' : 'комьев'} снега`;
const PRICE = { earthwall:()=>WALL, post: () => life ? MINE.post.wood : 0, ladder: () => life ? MINE.ladder.wood : 0, torch: () => life ? MINE.torch.wood : 0, rail: () => 2, oar: () => 2, sail: () => 5, anchor: () => 2, logwall: () => 6, rockwall: () => 4, icewall: () => 3, snowwall: () => 4, snowroof: () => 4, fire: () => 3, bar: () => 1, deck: () => 3, panel: () => 3, door: () => 3, wall: () => sim ? wallCost(sim.L) : 3 }, POOR = (c) => `не хватает досок, есть ${sim.wood} из ${c}. ${life && !sim.tools.axe ? 'Сделай топор в рюкзаке' : sim.timber.some((b) => b.state === 'log') ? 'Расколи бревно топором' : 'Сруби дерево топором'}`;
const handActive = () => S.walk && !S.ride && !S.dive && !$('dock').classList.contains('open') && !S.tool && !life?.dead;
const hits = new Map(), dead = new Map(); // сколько ударов получил ствол; что вода сделала с деревом
function stopHand() { S.handDown = S.queue = S.handSnapshot = false; S.swing = null; angler.state = ''; S.target = S.take = S.deed = S.grab = S.place = null; S.handPreview = S.handPreviewKey = S.handTree = S.partGuide = S.partGuideKey = null; }
const catalog = $('catalog');
const portions=n=>String(+n.toFixed(3)).replace('.',',');
function selectedSoil(){
  const list=sim?bins(sim.stock):[];
  return list.find(m=>m.key===S.soilType)||list[0];
}
$('soilCount').onclick=()=>{
  stopHand();
  const list=bins(sim.stock), current=selectedSoil();
  if(list.length<2){tip(current?'В запасе только '+current.name.toLowerCase():'Сначала накопай грунт');return;}
  S.soilType=list[(list.indexOf(current)+1)%list.length].key;
  shovelUI();
};
function shovelUI() {
  const amount=sim?.stock.soil || 0;
  const selected=selectedSoil();
  const multiple=sim && bins(sim.stock).length>1;
  $('soilCount').textContent=selected?selected.name+' × '+portions(sim.stock[selected.key])+(multiple?' ▸':'')+'\nВсего '+portions(amount)+'/'+CAP:'Грунт 0/'+CAP;
  $('soilCount').disabled=!multiple;
  $('digEarth').setAttribute('aria-pressed',String(!S.pour));
  $('pourEarth').setAttribute('aria-pressed',String(!!S.pour));
  if (S.hand==='dig' && !sim?.carried && !sim?.lifted) $('act').textContent=S.pour?'Высыпать':'Копать';
}
for(const id of ['digEarth','pourEarth']) $(id).onclick=()=>{
  stopHand(); S.pour=id==='pourEarth'; shovelUI(); $(id).blur();
};
function handUI() {
  if (sim && caves.under !== !!MINE[S.buildKind] && (caves.under || !caves.close)) S.buildKind = caves.under ? 'post' : 'bar'; // под землёй строят крепь, лестницы и факелы
  const on = handActive(), load = !!sim?.carried || !!sim?.lifted || !!games.held; $('hands').hidden = $('aim').hidden = !on; $('buildRow').hidden = $('handBuild').hidden = !(on && S.hand === 'wall'); $('take').hidden = !(on && touch); document.body.classList.toggle('handBuildMode', on && S.hand === 'wall');
  for (const b of document.querySelectorAll('#handTools button')) { const k = b.dataset.hand === S.hand; b.classList.toggle('on', k); b.setAttribute('aria-pressed', k); const C = life && CRAFT[b.dataset.hand], n = C ? sim?.tools[b.dataset.hand] || 0 : 0; b.classList.toggle('none', !!C && !n); b.style.setProperty('--use', C && n ? n / C.uses * 100 + '%' : '0%'); }
  for (const b of document.querySelectorAll('#handBuild button')) { const k = b.dataset.part === S.buildKind; b.classList.toggle('on', k); b.setAttribute('aria-pressed', k); }
  document.querySelector('[data-hand=snow]').hidden = !winterMode;
  $('act').hidden = !(S.walk && touch && (on || S.tool > 0 && S.tool < 8)); $('act').textContent = on ? load ? 'Бросить' : ACT[S.hand] : NAMES[S.tool]; takeUI(); $('woodStock').textContent = sim?.wood || (on && S.hand === 'wall' && !(caves.under && !life) ? '0' : ''); for (const b of document.querySelectorAll('#handBuild button')) { const c = PRICE[b.dataset.part](); const s_ = SNOWY[b.dataset.part]; b.hidden = MINE[b.dataset.part] ? !caves.close : !!s_ && !winterMode || caves.under; b.classList.toggle('poor', ((s_ ? sim?.stock[matOf(b.dataset.part)] : b.dataset.part === 'earthwall' ? sim?.stock.soil : b.dataset.part === 'rockwall' ? sim?.stock.stone : sim?.wood) || 0) < c); b.querySelector('b').textContent = c || ''; b.querySelector('b').hidden = !c; } if (!on) $('cross').classList.remove('handOK');
  $('earthRow').hidden=!(on && S.hand==='dig');
  document.body.classList.toggle('shoveling',!$('earthRow').hidden);
  shovelUI();
  if (catalog.open) {
    if ($('buildRow').hidden) catalog.close();
    else fillCatalog();
  }
}
function takeUI() { const t = sim?.carried || sim?.lifted ? 'Положить' : S.deed?.label || 'Взять'; if ($('take').textContent !== t) $('take').textContent = t; if (S.hand === 'rod' && handActive()) { const a = angler.state ? 'Тянуть' : ACT.rod; if ($('act').textContent !== a) $('act').textContent = a; $('act').classList.toggle('bite', angler.state === 'bite'); } else { $('act').classList.remove('bite'); if (life && S.hand === 'hands' && handActive() && !sim.carried && !sim.lifted) { const a = S.target?.twig ? 'Ломать' : S.target?.id === 'осколок' ? 'Отбить' : ACT.hands; if ($('act').textContent !== a) $('act').textContent = a; } } }
function selectHand(kind) { if (!ACT[kind] || !S.walk || !sim || S.ride || S.dive || kind === 'snow' && !winterMode) return; if (kind !== 'snow') games.drop(); if (life && CRAFT[kind] && !sim.tools[kind]) { pack(true); return tip(`${CRAFT[kind].name}: сделай в рюкзаке`); } if (!$('pack').hidden) pack(false); stopHand(); if (sim.carried && kind !== 'hands') { putLog(); } if (sim.lifted && kind !== 'hands') putStone(); S.hand = kind; editor(false); handUI(); }
function hud(text, ok, part) { const h = $('handHint'); if (h.textContent !== text) h.textContent = text; $('handProgress').hidden = !(part > 0); if (part > 0) $('handProgress').firstElementChild.style.width = Math.round(part * 100) + '%'; $('cross').classList.toggle('handOK', ok); h.classList.toggle('no', !ok && S.hand === 'wall'); h.classList.toggle('yes', ok && S.hand === 'wall'); }
function treeBase(t) { const k = (clamp((t.z / WORLD + .5) * N | 0, 0, N - 1) * N + clamp((t.x / WORLD + .5) * N | 0, 0, N - 1)) * 4; return (sim.ground || island.data)[k]; }
const lieYaw = (t) => { let x = Math.cos(t.r), z = Math.sin(t.r), w = sim.fallDir; if (w) { x = w.dx; z = w.dz; } const f = t.r * 3.3, k = (f - Math.floor(f) - 0.5) * 0.6; return Math.atan2(z + x * k, x - z * k); }; // как в шейдере деревьев
// Дерево под прицелом: стоит, лежит поваленное водой или плывёт. Что с ним сделала вода, знает видеокарта
function aimTree(limit) {
  let best = null, dist = Math.min(limit, GRAB), ask = null, askD = 1e9; const now = performance.now();
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const t of grid.get(gk(me.x + i * 4, me.z + j * 4)) || []) {
    const id = treeKey(t); if (sim.felled.has(id)) continue; const y = treeBase(t), up = treeRay(t, O, D, y, GRAB), c = dead.get(id); let lie = Infinity, yaw = 0;
    if (sim.changed) { yaw = lieYaw(t); lie = timberRay({ state: 'fallen', angle: 1.55, yaw, x: t.x, y: (c?.y ?? y) + 0.25, z: t.z, length: 5.4 * t.s, radius: 0.42 * t.s }, O, D, GRAB); }
    if (up === Infinity && lie === Infinity) continue; const far = Math.min(up, lie), old = c ? now - c.t : 1e9; if (old > 700 && far + (c ? 9 : 0) < askD) { askD = far + (c ? 9 : 0); ask = t; }
    if (!c || c.k > 0.93 || Math.abs(c.y - y) > 3.2) continue; const down = c.k > 0.4, d = down ? lie : up; if (d < dist) { dist = d; best = { kind: down ? 'lying' : 'tree', t, id, y: c.y, yaw, d }; }
  }
  if (sim.changed && sim.sweptReady) { const A = sim.sweptA, B = sim.sweptB; for (let i = 0; i < sim.slotTree.length; i++) { const w = A[i * 4 + 3]; if (w < 0.5 || w > 2.6) continue; const x = A[i * 4], z = A[i * 4 + 1]; if (Math.abs(x - me.x) > 9 || Math.abs(z - me.z) > 9) continue; const t = sim.slotTree[i], id = treeKey(t); if (sim.felled.has(id)) continue; const y = B[i * 4], yaw = A[i * 4 + 2], d = timberRay({ state: 'log', pitch: 0, yaw, x, y, z, length: 5.6 * t.s, radius: 0.30 * t.s }, O, D, GRAB); if (d < dist) { dist = d; best = { kind: 'swept', i, t, id, x, y, z, yaw, d }; } } }
  S.handTree = ask; return best;
}
function aimRock(limit, wide = 0) { let best = null; for (let i = 0; i < view.rocks.L.length; i++) { const t = view.rocks.L[i]; if (t.gone || wide && t.s > LIFT) continue; const x = t.x - O.x, z = t.z - O.z; if (x > 6 || x < -6 || z > 6 || z < -6) continue; const y = t.h + t.s * t.sy * 0.3 - O.y, k = x * D.x + y * D.y + z * D.z, R = Math.max(0.3, t.s * 0.9) + wide; if (k > 0 && (wide || k < limit) && k < GRAB + R && Math.hypot(x - k * D.x, y - k * D.y, z - k * D.z) < R) { limit = k; best = { kind: 'rock', i, t, d: k }; } } return best; }
function rockAt(p) { let best = null, m = 0.8; for (let i = 0; i < view.rocks.L.length; i++) { const t = view.rocks.L[i], d = Math.abs(t.x - p.x) < 1 && !t.gone && t.s <= LIFT ? Math.hypot(t.x - p.x, t.z - p.z) : 9; if (d < m) { m = d; best = { i, t, d: Math.hypot(p.x - O.x, p.y - O.y, p.z - O.z) }; } } return best; } // земля под камнем осела или её копали: ищем по месту
function aimBody(state, limit) { let best = null; for (const b of sim.timber) { if (b.state !== state) continue; const d = timberRay(b, O, D, GRAB); if (d < limit) { limit = d; best = { kind: state === 'log' ? 'log' : 'trunk', b, id: b.id, d }; } } return best; }
function nearLog() { let best = null, dist = 2.4; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw); for (const b of sim.timber) { if (b.state !== 'log' || Math.abs(b.y - me.y) > 2.2) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), k = clamp((me.x - b.x) * c + (me.z - b.z) * s, -b.length / 2, b.length / 2), x = b.x + c * k - me.x, z = b.z + s * k - me.z, d = Math.hypot(x, z); if (d < dist && (d < 0.9 || x * fx + z * fz > d * 0.3)) { dist = d; best = b; } } return best; }
const NEED = { quarry: () => 4, part: () => 3, tree: (t) => Math.round(3 + 3 * t.s), trunk: () => 3, lying: () => 3, swept: () => 3, log: () => 3 };
const SAY = { quarry: 'Колоть камень для стены', part: 'Разобрать: доски вернутся', tree: 'Рубить дерево', trunk: 'Разделать ствол на брёвна', lying: 'Разделать ствол на брёвна', swept: 'Разделать ствол на брёвна', log: 'Расколоть бревно на доски' };
// Чистая вода у прицела: льдины плавают в полынье, поэтому берём ближайший просвет
function openWater(w, p) { if (!w.holes.length) return null; for (const R of [0, 0.2, 0.4, 0.65, 0.9]) for (let i = 0; i < (R ? 8 : 1); i++) { const x = p.x + R * Math.cos(i * 0.785), z = p.z + R * Math.sin(i * 0.785); if (w.open(x, z) && !w.floeAt(x, z)) return { x, y: p.y, z }; } return null; }
// Снежок или ком под рукой: тогда обычные цели не ищем
function snowHand(v, p) {
  if (sim.carried || sim.lifted || !games.held && !winterMode) return false; const gd = Math.hypot(p.x - O.x, p.y - O.y, p.z - O.z), hit = sim.ready && v[19] > .5 && nearPoint(p, O, D) ? p : null, R = games.aim(hit, hit ? gd + 0.5 : Infinity); if (!R) return false;
  S.grab = S.take = S.place = S.handTree = S.handPreview = S.handPreviewKey = S.partGuide = S.partGuideKey = null; S.deed = R.deed; S.target = R.T; takeUI(); hud(R.say, !!R.T || !!R.deed, 0); $('take').classList.toggle('on', !!R.deed); return true;
}
function aimMine() { // кирка и всё, что под землёй: прицел считает js/cave-world.js, видеокарта про ходы не знает
  if (sim.carried || sim.lifted || games.held) return false; const q = caves.aim(O, D, S.hand, S.buildKind, touch); if (!q) return false;
  S.take = S.grab = S.place = S.handTree = S.handPreview = S.handPreviewKey = null; S.partGuide = q.guide || null; S.partGuideKey = null; S.deed = q.deed; S.target = q.T; takeUI(); hud(q.T?.kind==='mine'&&!q.T.hard ? q.T.rock.name+' · '+q.say : q.T?.kind==='mine' && q.T.hard ? q.T.rock.name+' · ударов '+q.T.need : q.say, !!q.T || S.hand !== 'wall' && !!q.deed, q.T?.need > 1 ? q.T.n / q.T.need : 0); $('take').classList.toggle('on', !!q.deed); return true;
}
function aimHand() { // что будет, если ударить сейчас: S.target
  if (aimMine()) return;
  const v = sim.vals, p = { x: v[16], y: v[17], z: v[18] }; if (snowHand(v, p)) return; S.aimUp = 0; if ((winterMode || S.buildKind === 'deck') && S.hand === 'wall' && v[40] > 0.05 && (!winterMode || sim.winter.open(p.x, p.z) || !(sim.winter.iceAt(p.x, p.z, p.y, v[40], Math.hypot(v[41], v[42])) >= 0.07))) { p.y -= v[40]; S.aimUp = v[40]; } /* на крепком льду строим, как на земле */ let wall = Infinity; for (const seg of getWalls()) wall = Math.min(wall, wallRay(seg, O, D)); const gd = Math.hypot(p.x - O.x, p.y - O.y, p.z - O.z), hit = sim.ready && v[19] > .5 && nearPoint(p, O, D) && gd < wall ? p : null, limit = Math.min(wall, hit ? gd + 0.35 : Infinity), log = aimBody('log', limit), pick = (...a) => a.filter(Boolean).sort((a, b) => a.d - b.d)[0] || null;
  const load = sim.carried || sim.lifted, SR = load ? null : rayStones(sim.stones, O, D, Math.min(limit, GRAB)), R0 = load ? null : aimRock(limit), grab = SR && (!R0 || SR.t < R0.d) ? { b: SR.b, d: SR.t, s: SR.b.s } : R0 && { i: R0.i, t: R0.t, d: R0.d, s: R0.t.s }; S.grab = grab && grab.s <= LIFT && (!log || grab.d < log.d) ? grab : null; if (!S.grab && !load && !log && !grab) { const n = aimRock(Infinity, 0.35) || hit && gd < GRAB && rockAt(hit); if (n) S.grab = { i: n.i, t: n.t, d: n.d, s: n.t.s }; } /* пальцем точно не прицелишься */ S.place = null;
  S.take = load ? null : S.grab ? null : log?.b || nearLog(); let T_ = null, say = '', guide = null, wallKey = null; S.handTree = null;
  if (sim.carried) { T_ = { kind: 'throw' }; say = touch ? '' : 'ЛКМ бросить бревно, E положить'; }
  else if (sim.lifted) { const q = place(sim.lifted, hit, sim.stones, O, D, GRAB); T_ = { kind: 'throwStone' }; S.place = q; say = q?.why || (q ? touch ? `Положить ${q.say}` : `ЛКМ бросить, E положить ${q.say}` : touch ? 'Бросить камень' : 'ЛКМ бросить камень'); }
  else if (S.hand === 'rod') {
    const w = sim.winter, d = v[40], far = v[19] > .5 && gd < LINE && gd < wall ? p : null; if (angler.state) { T_ = { kind: 'reel' }; say = angler.state === 'bite' ? 'Клюёт! Тяни!' : 'Жди поклёвку'; }
    else if (!far || d < 0.35) say = v[19] > .5 && d >= 0.35 && gd >= LINE ? 'Далеко, подойди к воде' : 'Наведи на воду поглубже';
    else { const h = winterMode && sim.winter.iceAt(far.x, far.z, far.y, d, Math.hypot(v[41], v[42])), hole = h ? openWater(w, far) : null; if (h && !hole) say = 'Лёд целый: пробей прорубь топором или камнем'; else { T_ = { kind: 'cast', p: hole || far, depth: d, hole: !!hole, flow: Math.hypot(v[41], v[42]) }; say = hole ? 'Забросить в прорубь' : 'Забросить удочку'; } }
  }
  else if (S.hand === 'axe') { const P = rayParts(sim.parts, O, D, Math.min(limit, GRAB)), F_ = floats.ray(O, D, Math.min(limit, GRAB)); T_ = pick(log, aimBody('fallen', limit), aimTree(limit), P && { kind: 'part', p: P.p, id: partID(P.p), d: P.t }, F_ && { kind: 'part', ...F_, id: F_.body.id + partID(F_.p) }, grab && { kind: 'quarry', d: grab.d, id: 'камень' }); if (T_) { T_.need = NEED[T_.kind](T_.t); T_.n = hits.get(T_.id) || 0; say = SAY[T_.kind]; if (T_.kind !== 'log' && T_.kind !== 'part' && T_.kind !== 'quarry' && sim.timber.length + 2 > MAX_TIMBER) { say = 'Слишком много брёвен: расколи или сплавь лишние'; T_ = null; } } }
  else if (S.hand === 'hands') { const G_ = grab || life && S.grab, R = G_ && { kind: 'rock', i: G_.i, b: G_.b, t: G_.b || G_.t, d: G_.d }; T_ = pick(log, aimBody('fallen', limit), aimTree(limit), R); if (T_?.kind === 'log') say = 'Бревно'; else if (T_?.kind === 'rock') { say = T_.t.s > 1.15 ? 'Камень не сдвинуть' : 'Толкнуть камень'; } else if (T_?.kind === 'swept') say = 'Толкнуть ствол'; else if (T_) { say = T_.kind === 'tree' ? 'Нужен топор' : 'Ствол тяжёлый, разруби его топором'; } if (life && T_) { if (T_.kind === 'rock') { T_.need = 3; T_.id = 'осколок'; say = 'Отбить осколок'; } else if (T_.kind !== 'log' && T_.kind !== 'trunk') { const left = 4 - (twigs.get(T_.id) || 0); if (left > 0) { T_.twig = T_.id; T_.need = 2; T_.id = 'h' + T_.id; say = 'Отломать ветку'; } else say = 'Веток внизу больше нет, нужен топор'; } if (T_.need) T_.n = hits.get(T_.id) || 0; } if (S.take && !touch) say = 'E взять бревно'; if (S.grab) say = !T_ ? touch ? 'Камень можно взять' : 'E взять камень' : touch ? `${say}, можно взять` : `${say}. E: взять камень`; }
  else if (S.hand === 'dig') {
    const P = winterMode && rayParts(sim.parts.filter(snowy), O, D, Math.min(limit, GRAB)), deep = winterMode && hit && v[40] < 0.08 && !sim.room(hit.x, hit.z, hit.y) ? sim.winter.snowAt(hit.x, hit.z, hit.y, Math.max(0, v[40])) : 0;
    if (S.pour && !(sim.stock.soil>0)) say='Нет грунта. Выбери «Копать»';
    else if (S.pour && deep>.09) say='Сначала убери снег';
    else if (S.pour && hit && hit.y > -3) T_={kind:'dig',p:hit,pour:true};
    else if (S.pour) say='Наведи на землю рядом';
    else if (P) { T_ = { kind: 'snowpart', part: P.p, p: { x: O.x + D.x * P.t, y: O.y + D.y * P.t, z: O.z + D.z * P.t } }; say = 'Разобрать снежную кладку'; }
    else if (hit && deep<=.09 && sim.stock.soil>=CAP) say='Запас полон. Высыпь грунт или построй стену';
    else if (hit && hit.y > -3) { T_ = { kind: 'dig', p: hit, snow: deep > 0.09 ? deep : 0 }; if (T_.snow) say = `Набрать снега, есть ${sim.stock.snow || 0}`; }
  }
  else if (S.buildKind !== 'wall') {
    const far = v[19] > .5 && gd < 14 && gd < wall ? p : null, low = S.buildKind === 'rail', K_ = SNOWY[S.buildKind] || (HARD[S.buildKind] || low ? 'panel' : S.buildKind), W_ = v[19] > .5 && S.aimUp ? { y: p.y + S.aimUp, depth: v[40] } : null, near_ = rayParts(sim.parts, O, D, limit), Rf = near_ ? null : floats.build(K_, O, D, Math.min(wall, 14), W_, low), R = Rf || plan(K_, far, sim.parts, O, D, me, low); if (R.part && HARD[S.buildKind]) R.part.mat = HARD[S.buildKind]; if (R.part && SNOWY[S.buildKind]) R.part.mat = matOf(S.buildKind); if (R.part?.kind === 'fire' && v[40] > 0.2) R.why = 'В воде костёр не разжечь'; const cost = R.part && partCost(R.part); // дальше руки показываем, но объясняем, что надо подойти
    if (R.part) { const earth=R.part.mat==='earth', ic = iceCost(R.part), st = stoneCost(R.part), sn = earth ? WALL : snowCost(R.part) || ic || st, have = sim.stock[earth ? 'soil' : st ? 'stone' : ic ? 'ice' : 'snow'] || 0, poor = sn ? have < sn : sim.wood < cost, name = R.part.low ? 'Борт' : R.part.mat === 'log' ? 'Частокол' : (earth ? 'Земляная ' : st ? 'Каменная ' : ic ? 'Ледяная ' : sn ? 'Снежная ' : '') + (sn ? R.part.kind === 'deck' ? 'крыша' : 'стена' : partName[R.part.kind]); guide = { ...R.part, bad: !!R.why || poor, body: R.body, pose: R.pose }; if (R.why) say = R.why; else if (poor) say = `${name}: ${earth ? `грунт ${have} / ${WALL}. Набери лопатой` : st ? `нужно ${rocks_(st)}, есть ${have}. Коли валуны топором` : ic ? `нужно ${blocks(ic)}, есть ${have}. Расколи лёд топором и вытащи куски` : sn ? `нужно ${lumps(sn)}, есть ${have}. Набери лопатой` : POOR(cost)}`; else { T_ = { kind: 'part', part: R.part, body: R.body, pose: R.pose, p: { x: O.x + D.x * 2.4, y: O.y + D.y * 2.4, z: O.z + D.z * 2.4 } }; say = `${name}, ${R.say}: ${earth ? `грунт ×${WALL}` : st ? rocks_(st) : ic ? blocks(ic) : sn ? lumps(sn) : boards(cost)}`; } } else say = R.why;
  } else if (sim.L > MAX_HAND_CELL) say = 'Для запруды повысь точность воды в меню'; else if (!hit || hit.y < -2) say = 'Наведи на землю или мелководье';
  else { const s = planHandWall(hit, D, sim.L), d = segmentDistance(me, s.a, s.b), cost = wallCost(sim.L), err = validHydro(sim.hydro, s, sim.N); if (err) say = err; else if (d < .85 || d > REACH) say = 'Подбери место рядом, не под ногами'; else { wallKey = [s.a.x, s.a.z, s.b.x, s.b.z, s.crest].join(':'); if (S.handPreviewKey !== wallKey) S.handPreview = s; if (sim.wood < cost) say = `Запруда: ${POOR(cost)}`; else { T_ = { kind: 'wall', s, cost }; say = `Запруда, держит воду: ${boards(cost)}`; } } }
  S.handPreviewKey = wallKey; if (!wallKey) S.handPreview = null; const gk_ = guide ? partID(guide) + guide.bad + (guide.body?.id || '') + (guide.pose ? [guide.pose.x, guide.pose.z, guide.pose.q[1]].join() : '') : null; if (gk_ !== S.partGuideKey) S.partGuide = guide; S.partGuideKey = gk_; if (!guide) S.partGuide = null;
  if(winterMode&&S.hand==='axe'&&!T_&&hit&&gd<GRAB&&!sim.tsu&&!(sim.flood>0)){
    const h=sim.winter.iceAt(p.x,p.z,p.y,v[40],Math.hypot(v[41],v[42]));
    const w=sim.winter,floe=h&&w.open(p.x,p.z)?w.floeAt(p.x,p.z):null;
    if(floe){T_={kind:'ice',p,h:floe.h,floe,vx:0,vz:0};say='Расколоть льдину · '+Math.round(floe.mass)+' кг';}
    else if(h&&!w.open(p.x,p.z)){
      T_={kind:'ice',p,h,vx:v[41],vz:v[42]};
      say='Расколоть лёд · '+Math.round(h*100)+' см';
    }
  }
  if (winterMode && !load && S.hand !== 'wall' && S.hand !== 'rod' && (!T_ || T_.kind === 'ice' || T_.kind === 'part')) { const q = aimIcicle(sim.parts, sim.winter.icicle, O, D, Math.min(wall, GRAB)); if (q && (!T_ || q.d < (T_.kind === 'part' ? T_.d : gd))) { T_ = { kind: 'icicle', p: q.p, h: q.h }; say = 'Сбить сосульки'; } }
  S.deed = load ? null : floats.deed(O, D, limit) || aimDoor(limit) || aimFloe(hit, gd) || (life ? town.deed() || aimDeed(hit, log || S.grab) : null); if (S.deed) { const d = S.deed; if (d.act) S.take = S.grab = null; if (S.hand === 'rod' && !d.act && say); else if (S.hand !== 'wall' || d.door) say = say && T_ ? touch || !d.act ? say : `${say}. E: ${d.say}` : touch || !d.act ? d.say : `E: ${d.say}`; } takeUI();
  if(T_?.kind==='dig' && !T_.snow){
    const m=T_.pour?selectedSoil():caves.surface(T_.p.x,T_.p.z);
    if(!m || m.hard){say=m?m.name+' · нужна кирка':'Нет грунта'; T_=null;}
    else say=(T_.pour?'Высыпать · ':'')+m.name;
  }
  S.target = T_; hud(say, !!T_ || S.hand !== 'wall' && (!!S.take || !!S.grab || !!S.deed?.act), T_?.need ? T_.n / T_.need : 0); $('take').classList.toggle('on', !!S.take || !!S.grab || !!S.deed?.act || !!load);
}
function press(on) { S.handDown = on; if (!on) { S.handSnapshot = false; return; } sound.start(); if (S.hand === 'rod' && angler.state) { if (angler.state !== 'fly') { reel(); S.swing = { t: 0, done: true }; } return; } if (!S.swing) S.swing = { t: 0, done: false }; else if (S.swing.t > 0.4) S.queue = true; } // одно нажатие, один удар
const once = () => { if (life) return; /* в выживании отмены нет */ if (!S.handSnapshot) { sim.snapshot(); showUndo(); S.handSnapshot = true; } };
// Что слышно и видно, когда лёд треснул или кусок откололся.
const iceEvent = (event, p) => {
  sim.edited = true; const d = Math.hypot(view.cam.position.x - p.x, view.cam.position.z - p.z), gain = 1 / (1 + d * .06);
  if (event === 'crack') { if (p.body) { sound.hit('iceCrack', gain * Math.min(1, .4 + p.power * .4)); if (p.power > .8) sound.hit('iceGroan', gain * .7, .05); } return; }
  sound.hit('shatter', gain); sound.hit('splash', gain, .10); iceBurst(p.x, p.y || 0, p.z); if (S.walk && d < 6) kick(.025 * gain);
};
const iceBurst = (x, y, z) => { view.held.burst(x, y + .05, z, [.80, .92, 1], 26, 3.4, .030, y); view.held.burst(x, y + .05, z, [.30, .50, .58], 22, 4.2, .018, y); }; // осколки и брызги из пролома
const kick = (k) => { S.kick = S.walk && S.speed ? Math.min(0.012, (S.kick || 0) + k) : 0; };
const cut_ = (t) => t.body ? floats.remove(t.body, t.p) : sim.removePart(t.p, null, true);
function strike() { // удар дошёл до цели
  const T_ = S.target, h = view.held; if (!T_) { sound.hit('miss'); if (S.hand === 'wall') { navigator.vibrate?.([12, 40, 12]); } return; } const at = T_.d ? { x: O.x + D.x * T_.d, y: O.y + D.y * T_.d, z: O.z + D.z * T_.d } : null, f = { x: -Math.sin(me.yaw), z: -Math.cos(me.yaw) };
  if (T_.kind === 'throwStone') { const b = sim.lifted, v = throwSpeed(b); if (!b) return; S.handSnapshot = false; sim.dropStone({ x: O.x + D.x * 0.7, y: O.y + D.y * 0.7 - 0.12, z: O.z + D.z * 0.7 }, { x: D.x * v, y: D.y * v + 1.7, z: D.z * v }); sound.hit('miss'); kick(0.006); handUI(); return; }
  if (games.strike(T_) || caves.strike(T_, O, D)) return;
  if (T_.kind === 'cast') { angler.cast(T_.p.x, T_.p.z, T_.p.y, T_); if (herds.bite(T_.p.x, T_.p.z)) { angler.wait *= 0.4; angler.nib *= 0.4; tip('Прямо в стайку: сейчас клюнет'); } sound.hit('miss'); return; } if (T_.kind === 'reel') return;
  if (T_.kind==='dig' && !T_.snow) {
    once();
    const material=T_.pour?selectedSoil():caves.surface(T_.p.x,T_.p.z);
    if (!sim.earth.move(T_.p.x,T_.p.z,sim.stock,T_.pour,me.yaw,material,caves.loose,caves.nativeSoil)) {
      tip(T_.pour?'Здесь уже высокая насыпь':'Глубже копай киркой');
      return;
    }
    sim.markManual();
    if(T_.pour && !sim.stock[material.key]) {
      S.handDown=S.queue=false;
      tip('Запас исчерпан · '+material.name);
    }
    if (life && !T_.pour) useTool('dig');
    shovelUI();
    h.burst(T_.p.x,T_.p.y+.1,T_.p.z,DIRT,12,1.4,.035,T_.p.y);
    sound.hit('dig'); kick(.004); return;
  }
  if (life && (S.hand === 'axe' || S.hand === 'dig')) useTool(S.hand);
  if (T_.kind === 'icicle') { knockIcicles(T_.p, T_.h); kick(0.006); return; }
  if(T_.kind==='ice'){
    const {p,h:thickness,vx,vz}=T_;
    // Лезвие смотрит вдоль взгляда: поворачиваясь, можно вырубить кусок любой формы.
    const edge=Math.atan2(-Math.cos(me.yaw),-Math.sin(me.yaw)),floe=T_.floe;
    const event=floe?sim.winter.pieces.includes(floe)?sim.winter.chop(floe,p.x,p.z,edge,.24,.064/floe.h):'':
      sim.winter.load(p.x,p.z,p.y,thickness,vx,vz,0,false,false,0,true,edge);
    if(event){
      sim.edited=true;kick(.018);
      sound.hit('iceCrack');
      if(floe&&event==='shatter')sound.hit('splash',.5,.1);
      h.burst(p.x,p.y+.1,p.z,[.54,.83,1],14,2.6,.035,p.y);
    }
    return;
  }
  if (S.hand === 'axe') {
    if (T_.kind === 'quarry') { const n = T_.n + 1; hits.set(T_.id, n); sound.hit('stone'); kick(0.012); navigator.vibrate?.(18); h.burst(at.x - D.x * 0.1, at.y, at.z - D.z * 0.1, ROCKC, 10, 2.4, 0.026, me.y); if (n < T_.need) return; hits.delete(T_.id); const was = sim.stock.stone || 0; if (was >= 60) return tip('Больше камней не унести'); sim.stock.stone = Math.min(60, was + 2); sim.markManual(); sound.hit('crack', 0.6); packUI(); handUI(); tip(was < 4 && was + 2 >= 4 ? 'Камней хватает: «Строить», потом «Стена камня»' : `Камней для стены: ${sim.stock.stone}`); return; }
    const n = T_.n + 1; hits.set(T_.id, n); S.mark = { id: T_.id, y: T_.kind === 'tree' ? S.mark?.id === T_.id ? S.mark.y : clamp(at.y, T_.y + 0.5, T_.y + 1.5) : 0 }; h.burst(at.x - D.x * 0.12, at.y, at.z - D.z * 0.12, n % 3 ? CHIP : BARK, 12, 2.6, 0.032, me.y); if (T_.kind === 'tree') h.burst(T_.t.x + (Math.random() - 0.5), T_.y + 4.2 * T_.t.s, T_.t.z + (Math.random() - 0.5), LEAVES, 6, 1, 0.05, me.y); if (T_.kind === 'tree') shedTree(T_.t, 0.55); sound.hit('chop'); kick(0.010); navigator.vibrate?.(18);
    if (n < T_.need) return; hits.delete(T_.id); S.handSnapshot = false; once(); let got = 0;
    if (T_.kind === 'tree') { shedTree(T_.t, 1); if (sim.fellTree(T_.t, T_.y, Math.atan2(T_.t.z - me.z, T_.t.x - me.x))) { sim.lightDirty = 2; sound.hit('crack'); } }
    else if (T_.kind === 'part' && icy(T_.p)) { cut_(T_); sim.stock.ice = Math.min(40, (sim.stock.ice || 0) + 2); sound.hit('shatter', 0.7); h.burst(at.x, at.y, at.z, ICE, 30, 2.6, 0.04, me.y); tip(`Стена разобрана: ${blocks(2)} уцелело`); packUI(); handUI(); }
    else if (T_.kind === 'part' && T_.p.mat === 'earth') {
      cut_(T_);
      const got=Math.min(CAP-sim.stock.soil,WALL/2);
      sim.stock.soil+=got; sim.markManual(); tip('Грунт +'+portions(got));
    }
    else if (T_.kind === 'part' && T_.p.mat === 'rock') { cut_(T_); sim.stock.stone = Math.min(60, (sim.stock.stone || 0) + 3); sound.hit('stone'); tip('Стена разобрана: вернулось 3 камня'); packUI(); handUI(); }
    else if (T_.kind === 'part') { got = cut_(T_); sim.wood += got; sound.hit('crack'); tip(got ? `Разобрано: ${boards(got)} вернулось` : 'Костёр разобран, доски сгорели'); handUI(); }
    else if (T_.kind === 'log') { got = sim.sawLog(T_.b); if (got) tip(`Доски: +${got}`); }
    else if (T_.kind === 'trunk' ? sim.cutTrunk(T_.b) : sim.cutLying(T_.t, T_.kind === 'swept' ? T_.y : T_.y, T_.yaw, T_.kind === 'swept')) { if (T_.kind === 'swept') { const c = sim.timber.slice(-3).filter((b) => b.id.startsWith(T_.id + '/')), mx = c.reduce((a, b) => a + b.x, 0) / c.length, mz = c.reduce((a, b) => a + b.z, 0) / c.length; for (const b of c) { b.x += T_.x - mx; b.z += T_.z - mz; } } h.burst(at.x, at.y, at.z, CHIP, 26, 3.2, 0.04, me.y); tip('Ствол разделан. Бревно можно взять на плечо'); }
    else tip('Слишком много брёвен рядом'); S.handSnapshot = false; doSave(); return;
  }
  if (T_.kind === 'throw') { const b = sim.carried; Object.assign(b, { x: me.x + f.x * 1.3, z: me.z + f.z * 1.3, yaw: Math.atan2(f.x, -f.z), pitch: 0 }); sim.dropLog({ x: f.x * 4.2, y: 1.6, z: f.z * 4.2 }); sound.hit('miss'); handUI(); return; }
  if (S.hand === 'hands' && T_.need) { // ветки и осколки камня: из них делают инструменты
    const n = T_.n + 1, rock = T_.kind === 'rock'; hits.set(T_.id, n); if (T_.kind === 'tree') shedTree(T_.t, 0.35); sound.hit(rock ? 'stone' : 'chop', rock ? 1 : 0.5); kick(0.006); h.burst(at.x - D.x * 0.1, at.y, at.z - D.z * 0.1, rock ? [0.36, 0.35, 0.33] : LEAVES, 8, 2, rock ? 0.022 : 0.045, me.y); if (n < T_.need) return; hits.delete(T_.id);
    if (rock) sim.stock.flint++; else { sim.stock.stick++; twigs.set(T_.twig, (twigs.get(T_.twig) || 0) + 1); sound.hit('crack', 0.5); } sim.markManual(); packUI(); tip(rock ? `Осколков камня: ${sim.stock.flint}` : `Веток: ${sim.stock.stick}`); const can = Object.keys(CRAFT).find((k) => !sim.tools[k] && canCraft(k, sim.stock)); if (can) tip(`Хватает на инструмент: ${CRAFT[can].name.toLowerCase()}. Открой рюкзак`); return;
  }
  if (S.hand === 'hands') {
    if (T_.kind === 'log') { const b = T_.b, v = 3.6 / (0.5 + 0.5 * b.radius * b.radius * b.length / 0.16); b.vx += f.x * v; b.vz += f.z * v; b.yaw += 0.06 * ((at.x - b.x) * f.z - (at.z - b.z) * f.x); sim.markManual(); }
    else if (T_.kind === 'rock' && T_.b) { const b = T_.b, v = 3.2 / (0.7 + 2.2 * b.s ** 2); b.vx += f.x * v; b.vz += f.z * v; b.vy = 0.4; b.state = 'move'; b.still = 0; sim.stonesVersion++; sim.markManual(); }
    else if (T_.kind === 'rock' && T_.t.s <= 1.15) { const v = 3.4 / (0.7 + 2.2 * T_.t.s ** 2); once(); sim.shoveRock(T_.i, f.x * v, f.z * v); } else if (T_.kind === 'swept') sim.shoveSwept(T_.i, f.x * 2.2, f.z * 2.2); else if (T_.kind === 'tree') shedTree(T_.t, 0.45);
    sound.hit(T_.kind === 'rock' ? 'stone' : 'push'); kick(0.004); return;
  }
  if (T_.kind === 'snowpart') { once(); const n = Math.min(40 - (sim.stock.snow || 0), 3); sim.removePart(T_.part, null, true); sim.stock.snow = (sim.stock.snow || 0) + Math.max(0, n); h.burst(T_.p.x, T_.p.y, T_.p.z, SNOW, 26, 2.4, 0.04, me.y); sound.hit('flump', 0.8); kick(0.004); packUI(); handUI(); return; }
  if (T_.kind === 'dig' && T_.snow) {
    once();
    const w = sim.winter, [k, gone] = w.cover, y = T_.p.y, got = -w.relief.add(T_.p.x, T_.p.z, 0.95, -0.30, (x, z, q) => Math.max(q, Math.min(w.relief.at(x, z), gone - snowBase(x, z, y, 0) * k))), n = clamp(Math.round(got / 0.11), 0, 3), was = sim.stock.snow || 0;
    sim.stock.snow = Math.min(40, was + n); sim.markManual(); h.burst(T_.p.x, T_.p.y + T_.snow, T_.p.z, SNOW, 22, 2.4, 0.035, T_.p.y); sound.hit('snow'); sound.hit('flump', 0.35, 0.12); kick(0.004); if (was < 4 && sim.stock.snow >= 4) tip('Снега хватает на стену: «Строить», потом «Стена снега»'); packUI(); return;
  }

  S.handSnapshot = false; once(); if (T_.kind === 'part' && (T_.body || T_.pose)) floats.add(T_); else if (T_.kind === 'part') { if (sim.createPart(T_.part.kind === 'fire' ? { ...T_.part, fuel: 3 * FUEL } : T_.part) && T_.part.base) sim.trample(T_.part.x, T_.part.z); } else if (sim.wood >= T_.cost && !validHydro(sim.hydro, T_.s, sim.N)) { sim.wood -= T_.cost; sim.hydro.push(T_.s); hydroChanged(); } const ic_ = T_.part && (icy(T_.part) || T_.part.mat === 'rock'), sn_ = T_.part && snowy(T_.part); sound.hit(ic_ ? 'stone' : sn_ ? 'flump' : 'build', sn_ ? 0.7 : 1); if (T_.p) h.burst(T_.p.x, T_.p.y, T_.p.z, ic_ ? icy(T_.part) ? ICE : ROCKC : sn_ ? SNOW : CHIP, sn_ ? 18 : 8, 1.4, 0.03, me.y); S.handSnapshot = false; handUI(); doSave();
}
function putLog() { const b = sim.carried; if (!b) return; const f = { x: -Math.sin(me.yaw), z: -Math.cos(me.yaw) }; Object.assign(b, { x: me.x + f.x * 1.25, z: me.z + f.z * 1.25, y: me.y + 0.7, yaw: Math.atan2(f.x, -f.z), pitch: 0 }); sim.dropLog(); sound.hit('push'); }
function carryStone(b) { const k = 0.62 + b.s * 1.15, y = -0.40 - b.s * 0.74, l = Math.hypot(D.x, D.z) || 1, dx = D.x / l, dz = D.z / l; Object.assign(b, { x: O.x + dx * k, z: O.z + dz * k, y: O.y + y + clamp(D.y, -0.5, 0.4) * 0.25 + Math.sin(me.bob * 1.6) * 0.012, r: b.r0 + me.yaw, vx: 0, vy: 0, vz: 0 }); }
function putStone() { // положить туда, куда смотришь, а если нельзя, то просто выпустить из рук
  const b = sim.lifted, q = S.place; if (!b) return; delete b.r0; if (q && !q.why) { sim.dropStone({ x: q.x, y: q.y, z: q.z }); b.g = q.g; sound.hit('stone'); } else { sim.dropStone({}, { x: -Math.sin(me.yaw) * 0.8, y: 0, z: -Math.cos(me.yaw) * 0.8 }); sound.hit('push'); } S.place = null; }
function liftIt(g) { if (sim.stones.length >= MAX_STONES && !g.b) { tip(`Больше ${MAX_STONES} камней не унести, бери уже принесённые`); return false; } const b = g.b ? sim.liftStone(g.b) : sim.liftRock(g.t, g.i, g.t.h + g.t.s * g.t.sy * 0.2); if (!b) return false; b.r0 = b.r - me.yaw; b.w = 0; return true; }
function onStone(e, b, k, o) { // камень ударился, упал в воду или лёг
  const near = clamp(1 - Math.hypot(b.x - me.x, b.z - me.z) / 40, 0, 1); if (!near) return; if (e === 'splash') { sound.hit('splash', near * (0.4 + k)); view.held.burst(b.x, o.y + 0.05, b.z, [0.72, 0.84, 0.90], 22, 2.4 + 2.4 * k, 0.026, o.y); return; }
  const f = clamp(k / 6, 0.15, 1); sound.hit(o?.h ? 'iceCrack' : 'stone', near * f); if (e === 'land' && k > 2) { sound.hit('thud', near * f * 0.35); view.held.burst(b.x, b.y - half(b) * 0.7, b.z, o?.h ? [0.8, 0.92, 1] : DIRT, 12, 2, 0.03, b.y - half(b)); }
}
// Небольшую льдину можно вытащить из воды: из льдин складывают прозрачные стены
function aimFloe(hit, gd) {
  if (!winterMode || !hit || gd > 3.4 || S.hand !== 'hands' && S.hand !== 'axe') return null; const w = sim.winter, f = w.floeAt(hit.x, hit.z); if (!f || f === w.floeAt(me.x, me.z)) return null;
  if (f.mass > 150) return S.hand === 'hands' ? { say: `Льдина ${Math.round(f.mass)} кг, тяжело. Расколи её топором` } : null; if (f.held) return S.hand === 'hands' ? { say: 'Льдина вмёрзла, выруби её топором' } : null;
  const n = clamp(Math.round(f.mass / 26), 1, 5), have = sim.stock.ice || 0; if (have >= 40) return { say: 'Больше льдин не унести' };
  return { label: 'Вытащить', say: `вытащить льдину, ${Math.round(f.mass)} кг`, act: () => { const i = w.pieces.indexOf(f); if (i < 0) return; w.pieces.splice(i, 1); for (const p of w.pieces) if (Math.hypot(p.x - f.x, p.z - f.z) < p.r + f.r + 0.4) p.still = 0; w.hits.push({ x: f.x, z: f.z, age: 0, k: 0.5, r: f.r }); if (w.hits.length > 4) w.hits.shift(); w.iceRev++; const was = have; sim.stock.ice = Math.min(40, have + n); sim.markManual(); sound.hit('splash', 0.7); sound.hit('stone', 0.5, 0.12); view.held.burst(f.x, f.level + 0.08, f.z, [0.72, 0.84, 0.90], 26, 2.2, 0.024, f.level); kick(0.008); packUI(); handUI(); tip(was < 3 && sim.stock.ice >= 3 ? 'Льдин хватает на стену: «Строить», потом «Стена льда»' : `Льдин в запасе: ${sim.stock.ice}`); } };
}
// Сосульки: сбить самому, задеть камнем, а в оттепель они срываются сами
let growT = 0, looseT = 2;
function knockIcicles(p, from) { const n = sim.icicles.knock(p, sim.parts.filter((q) => q.kind === 'deck'), sim.winter.icicle, from); if (!n) return 0; sim.partsVersion++; sim.markManual(); sound.hit('crack', 0.5 * clamp(1.1 - Math.hypot(p.x - me.x, p.z - me.z) / 40, 0, 1)); return n; }
function icicleWorld(dt, air) {
  if (!(dt > 0)) return; const I = sim.icicles, w = sim.winter; if ((growT += dt) > 1) { if (I.grow(sim.parts, growT, air)) sim.partsVersion++; growT = 0; }
  if (w.icicle > 0.15) for (const b of sim.stones) if (b.state === 'move' && Math.hypot(b.vx, b.vy, b.vz) > 1.5) { const p = sim.parts.find((q) => hangs(q) && !(q.bare > 0.5) && b.y < q.y + 0.1 && b.y > q.y - 0.8 && Math.max(Math.abs(b.x - q.x), Math.abs(b.z - q.z)) < 1.3 && Math.max(Math.abs(b.x - q.x), Math.abs(b.z - q.z)) > 0.8); if (p) knockIcicles(p, b); }
  if (air > 0 && w.icicle > 0.3 && (looseT -= dt) < 0) { looseT = 2.5 + 5 * Math.random(); const L = sim.parts.filter((p) => hangs(p) && !(p.bare > 0) && Math.hypot(p.x - me.x, p.z - me.z) < 45); if (L.length) knockIcicles(L[Math.random() * L.length | 0]); }
  I.step(dt, (d) => { if (d.floor !== undefined) return d.floor; const g = slideGround(d.x, d.z); return d.floor = floorAt(sim.parts, { x: d.x, z: d.z, y: d.y - 0.8 }, g + (w.snowAt(d.x, d.z, g, 0) || 0)); }, (e, d) => {
    if (e === 'pass') { if (S.walk && !d.hit && Math.hypot(d.x - me.x, d.z - me.z) < 0.34 && d.y - d.len < me.y + 1.75 && d.y > me.y) { d.hit = d.dead = true; view.held.burst(d.x, me.y + 1.7, d.z, ICE, 12, 2, 0.02, me.y); sound.hit('shatter', 0.5); kick(0.03); if (life && d.len > 0.16) { life.hurt(5 + 16 * d.len, 'icicle'); tip('Сосулька попала в голову! Не стой под крышей в оттепель'); } } return; }
    const near = clamp(1 - Math.hypot(d.x - me.x, d.z - me.z) / 26, 0, 1); view.held.burst(d.x, d.y + 0.04, d.z, ICE, Math.round(4 + 14 * d.len), 1.4 + 1.6 * d.len, 0.014 + 0.02 * d.len, d.y); if (near > 0 && Math.random() < 0.6) sound.hit('iceCrack', near * (0.25 + d.len * 0.7)); });
}
// Дверь под прицелом открывается той же кнопкой «Взять»
function aimDoor(limit) { const h = rayParts(sim.parts, O, D, Math.min(limit, 3)); if (h?.p.kind !== 'door') return null; const p = h.p; return { door: true, label: p.open ? 'Закрыть' : 'Открыть', say: p.open ? 'закрыть дверь' : p.press > 0.25 ? `открыть дверь. Снаружи вода выше на ${p.press.toFixed(1).replace('.', ',')} м` : 'открыть дверь', act: () => { p.open = !p.open; for (const q of sim.parts) if (Math.random() < 0.5 && Math.hypot(q.x - p.x, q.z - p.z) < 1.6) games.shakeRoof(q, 0.15); sim.partsVersion++; sim.markManual(); sound.hit('build', 0.7); sound.hit('push', 0.8, 0.06); if (p.open && p.press > 0.25) sound.hit('splash', 1, 0.1); } }; }
function useTool(kind) { if (!wearTool(kind, sim.tools)) { sim.markManual(); if ((sim.tools[kind] || 0) % 5 === 0) handUI(); return; } sound.hit('crack'); tip(`${CRAFT[kind].name}: сломался инструмент. Сделай новый в рюкзаке`); S.queue = false; setTimeout(() => { if (S.hand === kind && sim && !sim.tools[kind]) selectHand('hands'); }, 300); packUI(); handUI(); }
function reel() { // вытянуть удочку
  const { x, z, y } = angler, got = angler.pull(); view.held.burst(x, y + 0.05, z, [0.72, 0.84, 0.90], got ? 24 : 8, got ? 3 : 1.6, 0.022, y); sound.hit('splash', got ? 0.8 : 0.3); if (!got) return tip('Пусто. Тяни, когда поплавок уходит под воду'); sim.stock.fish++; sim.markManual(); navigator.vibrate?.(30); packUI(); tip(life ? `Рыба! Поймано: ${sim.stock.fish}. Пожарь её на костре` : `Рыба! Поймано: ${sim.stock.fish}`); if (life) useTool('rod'); }
function angle(dt) { // поплавок
  if (!angler.state) return; if (!handActive() || S.hand !== 'rod' || Math.hypot(angler.x - me.x, angler.z - me.z) > LINE + 3) { angler.state = ''; return; }
  if (winterMode) sim.winter.stir(angler.x, angler.z); /* пока ловим, прорубь не затягивает */ const e = angler.update(dt); if (e === 'plop') { sound.hit('splash', 0.3); view.held.burst(angler.x, angler.y, angler.z, [0.72, 0.84, 0.90], 8, 1.4, 0.016, angler.y); } else if (e === 'nibble') sound.hit('gulp', 0.35); else if (e === 'bite') { sound.hit('gulp', 1); sound.hit('splash', 0.5, 0.05); navigator.vibrate?.([60, 40, 60]); view.held.burst(angler.x, angler.y, angler.z, [0.72, 0.84, 0.90], 12, 1.8, 0.018, angler.y); } else if (e === 'lost') tip('Сорвалась. Жди следующую');
}
function take() { // быстро взять то, что рядом, или положить то, что несёшь
  if (!S.ready || !handActive() || !sim || !$('menu').hidden || !$('pack').hidden) return; sound.start();
  if (S.deed?.act && !sim.carried) { if (performance.now() - (S.deedT || 0) < 450) return; S.deedT = performance.now(); S.deed.act(); S.deed = null; lifeUI(); return; }
  if (sim.lifted) { putStone(); S.hand = S.before || S.hand; S.before = null; stopHand(); }
  else if (S.grab && !sim.carried) { if (!liftIt(S.grab)) return; S.before = S.hand; S.hand = 'hands'; stopHand(); sound.hit('push'); }
  else if (sim.carried) { putLog(); S.hand = S.before || S.hand; S.before = null; stopHand(); }
  else if (S.take && sim.takeLog(S.take)) { S.before = S.hand; S.hand = 'hands'; stopHand(); sound.hit('push'); } else return tip('Рядом нечего взять: подойди к бревну или к небольшому камню'); handUI(); doSave();
}
function manualTick(dt) {
  S.kick = S.walk && S.speed ? (S.kick || 0) * Math.exp(-dt * 11) : 0; if (S.walk) view.cam.rotation.x += S.kick;
  if (!S.ready || !handActive() || !$('menu').hidden || !$('pack').hidden) { S.handTree = S.handPreview = S.handPreviewKey = S.partGuide = S.partGuideKey = S.target = S.take = S.deed = S.grab = S.place = null; S.swing = null; return; }
  sim.readSwept(dt); aimHand(); if (S.wood !== sim.wood || S.soilStock!==sim.stock.soil || S.snowStock!==sim.stock.snow || S.iceStock!==sim.stock.ice) { S.wood = sim.wood; S.soilStock=sim.stock.soil; S.snowStock=sim.stock.snow; S.iceStock=sim.stock.ice; handUI(); } const w = S.swing; if (!w) { if (S.handDown && (S.hand === 'dig' || S.hand === 'pick')) S.swing = { t: 0 }; return; }
  w.t += dt / SWING[S.hand]; if (w.t >= 0.5 && !w.done) { w.done = true; strike(); } if (S.swing === w && w.t >= 1) { S.swing = S.queue || (S.handDown && (S.hand === 'dig' || S.hand === 'pick')) ? { t: 0 } : null; S.queue = false; }
}
function shoulder() { // бревно лежит на правом плече
  const c = Math.cos(me.yaw), s = Math.sin(me.yaw), k = 0.20 + (sim.carried?.radius || 0.25) * 0.8, sway = Math.sin(me.bob * 1.6) * 0.012; return { x: O.x + c * k - s * 0.42, y: O.y - 0.20 - (sim.carried?.radius || 0.25) * 0.8 + sway + Math.sin(me.pitch) * 0.1, z: O.z - s * k - c * 0.42, yaw: Math.atan2(-c, -s) - 0.05, pitch: 0.07 + me.pitch * 0.25 };
}
// Брёвна под ногами: идёшь на бревно, и оно катится
function blockLogs() { for (const b of sim.timber) { if (b.state !== 'log' || Math.abs(b.x - me.x) > 3 || Math.abs(b.z - me.z) > 3 || me.y > b.y + b.radius * 0.8 || me.y < b.y - 2) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), k = clamp((me.x - b.x) * c + (me.z - b.z) * s, -b.length / 2, b.length / 2), x = me.x - b.x - c * k, z = me.z - b.z - s * k, d = Math.hypot(x, z), R = b.radius + 0.3; if (d >= R || d < 1e-3) continue; const nx = x / d, nz = z / d, v = 1.7 + b.vx * nx + b.vz * nz; if (v > 0) { b.vx -= nx * v; b.vz -= nz * v; sim.edited = true; } me.x += nx * (R - d); me.z += nz * (R - d); } }

/* ---------- снежки, комья, санки, коньки, ныряние ---------- */
const games = snowGames({ me, S, sound, tip, kick, touch, keys, LIM, shedTree, treeBase, trees: treesNear, handUI, packUI: () => packUI(), save: () => doSave(), life: () => life, view: () => view, winter: () => winterMode, slide: () => slide, eye: () => O, way: () => D, knock: knockIcicles, ground: (x, z) => slideGround(x, z),
  info: (t) => { S.info = t; infoUI(); }, cam: (x, y, z, pitch, roll) => { view.cam.position.set(x, y, z); view.cam.rotation.set(clamp(pitch, -1.5, 1.5), me.yaw, roll); },
  rideUI: (t) => { const b = $('ride'); b.hidden = !t || !S.walk; b.textContent = touch ? t : `${t} · G`; },
  block: (from, ground) => { const T = treesNear(me.x, me.z, 1.2), x = me.x, z = me.z; blockTrees(ground); const hit = x !== me.x || z !== me.z ? T[0] : null; blockRocks(); blockWalls(from); collideParts(sim.parts, from, me); blockStones(sim.stones, me); return { tree: hit }; } });

const caves = caveWorld({ originalSoil,materialAt:profileAt, me, orb, S, sound, tip, kick, keys, life: () => life, view: () => view, trees: treesNear, base: treeBase, once: () => once(), ui: () => { packUI(); handUI(); }, stock: () => packUI(), ground: (x, z) => slideGround(x, z), changed: () => { sim.edited = true; sim.markManual(); }, count: (id) => hits.get(id) || 0, mark: (id, n) => { n ? hits.set(id, n) : hits.delete(id); }, wear: () => { if (life) useTool(S.hand); },
  wet: (p) => { const v = sim.vals; return v[19] > .5 && Math.hypot(v[16] - p.x, v[18] - p.z) < 3 && v[40] > .35; }, held: () => sim.carried || sim.lifted, drop: (say) => { if (sim.carried) putLog(); if (sim.lifted) putStone(); if (say) tip('С грузом в шахту не пролезть: он остался наверху'); }, info: () => infoUI(), enter: (on) => { if (on) { games.leave(); $('ride').hidden = true; view.iceRoof = 0; sim.winter.reset(); } else sim.stale(); S.partGuide = null; handUI(); } });

const wild = wildWorld({ me, S, sound, tip, kick, life: () => life, view: () => view, island: () => island, year: () => year, trees: treesNear, base: treeBase, fires: () => fires(), ground: (x, z) => slideGround(x, z) });
const floats = vesselWorld({ me, S, sound, tip, touch, life: () => life, view: () => view, trees: treesNear, base: treeBase, info: (t) => { S.info = t; infoUI(); }, still: () => { sim.winter.dx = sim.winter.dz = 0; } });
const volcano = volcanoWorld({ me, orb, S, sound, tip, kick, wild, life: () => life, view: () => view, trees: treesNear, base: treeBase, key: treeKey, save: () => doSave(), snowy: () => winterMode && sim.winter.melt < 0.6, mud: (at, rocks) => startMud(false, at, rocks), ground: (x, z) => slideGround(x, z) });
const landW = { y: (x, z) => slideGround(x, z), wet: (x, z) => { const y = slideGround(x, z); if (y < 0.5) return true; const c = clamp((z / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp((x / WORLD + 0.5) * N | 0, 0, N - 1); return sim?.pool ? !!sim.pool[c] : island.data[c * 4 + 1] > 0.08; }, steep: (x, z) => Math.hypot(slideGround(x + 4, z) - slideGround(x - 4, z), slideGround(x, z + 4) - slideGround(x, z - 4)) / 8 };
const town = villageWorld({ me, S, sound, tip, wild, volcano, world: landW, life: () => life, view: () => view, year: () => year, hour: () => hour, air: () => thawMode ? 4 : year.air(seasonLong()), omen: () => omen, mud: () => mud, slide: (c) => startMud(false, c), fires: () => fires(), save: () => { saveLife(); doSave(); }, ground: (x, z) => slideGround(x, z) });
const herds = herdWorld({ folk: town, me, orb, S, sound, tip, wild, volcano, life: () => life, view: () => view, island: () => island, trees: treesNear, omen: () => omen, mud: () => mud, night: () => hour < 5.5 || hour > 21, ground: (x, z) => slideGround(x, z) });

/* ---------- режимы: креатив и выживание ---------- */
const GROW = { winter: 0, thaw: 1.6, summer: 1, autumn: .4 }; // трава: летом зарастает минут за 45, весной быстрее, зимой никак
const firstSeed = () => mode === 'survival' ? (Math.random() * 1e9) | 0 : 9;
const pickMode = () => new Promise((ok) => { $('msg').textContent = 'Во что играем?'; $('bar').hidden = true; $('pick').hidden = false; $('pick').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; $('pick').hidden = true; $('bar').hidden = false; ok(b.dataset.mode); }; });
function modeUI() { document.body.classList.toggle('survival', mode === 'survival'); for (const b of document.querySelectorAll('.mode button')) { const k = b.dataset.mode === mode; b.classList.toggle('on', k); b.setAttribute('aria-pressed', k); } helpUI(); }
// Правила режима. В выживании погода, время и размыв идут сами, иначе это был бы тот же креатив
function enterMode(seed, checkpoint, here) { // here: режим сменили на ходу, час и место прежние
  const on = mode === 'survival'; let old = {}; if (on && !here && !params.has('seed')) try { old = JSON.parse(store.get('life') || '{}') || {}; } catch { /* запись испорчена */ }
  if (checkpoint?.seed === seed) old = checkpoint;
  rested = !on && old.seed === seed ? old : null; life = on ? new Life(old.seed === seed ? old : {}) : null; modeUI(); $('dead').hidden = true; S.hpWas = 100; S.warned = {};
  if (on) { life.seed = seed; S.speed = 1; $('speed').textContent = 'Время ×1'; $('speed').classList.remove('on'); editor(false); clock = !params.has('hour'); if (clock) { hour = life.hour; view.setHour(hour); hourUI(); } if (!params.has('weather')) { view.weather.set('auto'); $('sky').value = 'auto'; } }
  else if (S.wasLife) { clock = store.get('clock') !== '0'; hour = +(store.get('hour') || 9.5); view.setHour(hour); hourUI(); const w = store.get('weather') || 'auto'; view.weather.set(KINDS[w] ? w : 'auto'); $('sky').value = view.weather.mode; }
  S.wasLife = on; applyEro(); clockUI(); lifeUI();
}
// Остров, вода, постройки и место человека остаются: меняются только правила и кнопки
function setMode(to) {
  if (to === mode || !S.ready || S.switching) return false;
  $('menu').hidden = true; pack(false); resetInput(); editor(false);
  const from = LONG[mode], place = slot(); rested = lifeRecord(); S.alarm = ''; if (life) omen = null;
  store.set('hour', hour.toFixed(2)); if (rested) rested.hour = hour;
  home = place; if (!guest()) store.set('world', place);
  stopImpact();mode = to; store.set('mode', to); year.t *= LONG[to] / from;
  if (seasonPick !== 'auto' && seasonPick !== year.name) { seasonPick = 'auto'; store.set('season2', 'auto'); }
  const walked = S.walk; enterMode(S.seed, rested, true); seasonUI(); hydroUI(); showUndo();
  if (life) { life.hour = hour; if (!walked) { const p = life.pos || island.start; me.x = p.x; me.z = p.z; me.look = life.pos ? p.yaw : Math.atan2(-me.x, -me.z); setWalk(true); } }
  handUI(); lifeUI(); sim.edited = true; doSave();
  tip(life ? 'Выживание. Остров тот же, береги себя' : 'Креатив. Остров тот же, инструменты справа вверху', 5000); return true;
}
document.querySelectorAll('.mode button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
let lifeT = 0;
// Жизнь и запасы посёлка пишутся в той же транзакции, что и остров.
function saveLife() { if (life && sim && !guest()) sim.edited = true; }
function lifeRecord() {
  if (!life) return rested; // креатив: жизнь ждёт возвращения
  life.hour = hour; if (S.walk && !life.dead) life.pos = { x: me.x, z: me.z, yaw: me.yaw, ...(caves.under && { y: me.y, caveAir: caves.air }) };
  life.village = town.V ? town.save() : life.village;
  return JSON.parse(JSON.stringify(life.save()));
}
const SALT = 2.6; // ниже этой высоты вода морская: сюда достаёт прибой
const fires = () => sim.parts.filter((p) => p.kind === 'fire');
// Что можно сделать кнопкой «Взять»: собрать ягоды, попить, подбросить дров
function aimDeed(hit, log) {
  const v = sim.vals, fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), ahead = (p, R) => { const x = p.x - me.x, z = p.z - me.z, d = Math.hypot(x, z); return d < R && (d < 0.8 || x * fx + z * fz > d * 0.55) ? d : Infinity; };
  const F = fires().filter((p) => ahead(p, 3) < 3)[0]; if (F && Math.abs(F.y - me.y) < 2.5) { if (sim.stock.fish > 0) return { label: 'Жарить', say: `пожарить рыбу, сырой: ${sim.stock.fish}`, act: () => { sim.stock.fish--; sim.stock.cooked++; sim.markManual(); sound.hit('crackle'); sound.hit('crackle', 0.8, 0.15); sound.hit('crackle', 0.7, 0.32); view.held.burst(F.x, F.y + 0.6, F.z, [2.4, 0.9, 0.2], 8, 1.2, 0.02, F.y); packUI(); tip(`Жареной рыбы: ${sim.stock.cooked}. Съесть можно в рюкзаке`); } }; const say = `Костёр, хватит на ${Math.max(1, Math.round(F.fuel / 60))} мин`; if (F.fuel + FUEL > FUEL_MAX) return { say }; return sim.wood > 0 ? { label: 'Дрова', say: touch ? say : `подбросить доску. ${say}`, act: () => { sim.wood--; F.fuel += FUEL; sim.markManual(); sound.hit('build', 0.6); view.held.burst(F.x, F.y + 0.6, F.z, [2.4, 0.9, 0.2], 10, 1.6, 0.02, F.y); handUI(); } } : { say: say + ', досок нет' }; }
  if (log) return null; // смотрим прямо на бревно: его и берём
  let B = null, near = 2.6; for (const b of bushesNear(me.x, me.z, 3)) if (berryBush(b.x, b.z) && life.ripe(b.id)) { const d = ahead(b, 2.6); if (d < near && Math.abs(treeBase(b) - me.y) < 2.5) { near = d; B = b; } }
  if (B) return { label: 'Ягоды', say: 'съесть ягоды', act: () => { life.eat(B.id); sound.hit('bite'); sound.hit('grass', 0.7, 0.08); view.held.burst(B.x, treeBase(B) + 0.8 * B.s, B.z, [0.62, 0.02, 0.04], 8, 1.2, 0.03, me.y); } };
  const surf = S.hand === 'hands' || S.hand === 'rod' || (winterMode && S.hand === 'axe'); let y, d, x, z, sp; if (hit && v[40] > 0.12) { [x, z, d, sp] = [hit.x, hit.z, v[40], Math.hypot(v[41], v[42])]; y = surf ? hit.y : hit.y + d; } else if (me.depth > 0.12 && D.y < -0.25) { [x, z, y, d, sp] = [me.x, me.z, v[0] + v[1], v[1], me.flow]; }
  if (d > 0.12 && !(winterMode && sim.winter.iceAt(x, z, y, d, sp) && !sim.winter.open(x, z))) return y < SALT ? { say: 'Вода солёная, поднимись выше по реке' } : { label: 'Пить', say: 'попить', act: () => { life.drink(winterMode); sound.hit('gulp'); sound.hit('gulp', 0.8, 0.22); } };
  if (winterMode && hit && !(d > 0.12) && D.y < -0.55 && life.water < 60 && sim.winter.snowAt(hit.x, hit.z, hit.y, 0) > 0.12) return { label: 'Снег', say: 'съесть снег, от него холоднее', act: () => { life.eatSnow(); sound.hit('snow', 0.5); } };
  return null;
}
function live(dt) {
  if (!S.ready) return; const H = fires(); // в креативе костёр горит вечно
  if (life) for (const p of H) if (p.fuel > 0) { p.fuel -= dt * (1 + (shelter(sim.room(p.x, p.z, p.y)) ? 0 : view.weather.at(p.x, p.z)) * 0.5); if (p.fuel <= 0) { sim.parts.splice(sim.parts.indexOf(p), 1); sim.partsVersion++; sim.markManual(); tip('Костёр догорел'); } }
  let fire = Infinity; for (const p of H) if (p.fuel > 0) fire = Math.min(fire, Math.hypot(p.x - view.cam.position.x, p.z - view.cam.position.z, p.y + 0.6 - view.cam.position.y)); if (fire < 14 && Math.random() < dt * 5) sound.hit('crackle', (1 - fire / 14) * (0.3 + 0.7 * Math.random()));
  if (life?.dead && $('dead').hidden) die();
  if (!life || catalog.open || !$('menu').hidden || life.dead || !sim.ready) return;
  const roof = sim.parts.some((p) => p.kind === 'deck' && p.y > me.y + 1.5 && Math.abs(p.x - me.x) <= 1.2 && Math.abs(p.z - me.z) <= 1.2);
  life.update(Math.min(dt, 0.5), { winter: winterMode, air: thawMode ? 4 : year.air(seasonLong()), hour, y: me.y, wind: sim.vals[23] * view.weather.gust * (1 - (S.muff || 0)), place: S.place_, cave: caves.sheltered ? S.cave_ : null, rain: caves.sheltered ? 0 : view.weather.at(me.x, me.z), roof: roof || caves.sheltered, shelter: shelter(S.room), hearth: !!S.room && H.some((p) => p.fuel > 0 && sim.room(p.x, p.z, p.y) === S.room), depth: me.depth || 0, flow: me.flow || 0, mire: me.mire || 0, flood: !!(sim.tsu || sim.flood > 0), fire: Math.min(fire, wild.dist(me.x, me.z), volcano.dist(me.x, me.z)), run: me.run });
  if (S.hpWas - life.hp > 4) { sound.hit('hurt'); kick(0.03); navigator.vibrate?.(60); $('hurt').classList.remove('show'); void $('hurt').offsetWidth; $('hurt').classList.add('show'); S.hpWas = life.hp; } else if (life.hp > S.hpWas) S.hpWas = life.hp;
  const say = (k, low, t) => { if (life[k] > low + 15) S.warned[k] = 0; else if (life[k] < low && !S.warned[k]) { S.warned[k] = 1; tip(t); } };
  say('warm', 30, winterMode ? 'Ты мёрзнешь. Разведи костёр: «Строить», потом «Костёр»' : 'Ты мёрзнешь. Нужен костёр или крыша'); say('water', 30, 'Хочется пить. Подойди к реке или озеру'); say('food', 30, 'Хочется есть. Ищи кусты с красными ягодами');
  if ((lifeT += dt) > 0.25) { S.lifeN = (S.lifeN || 0) + 1; lifeT = 0; lifeUI(); if (S.lifeN % 12 === 0) saveLife(); }
  if (life.dead) die();
}
function die() {
  if (sim.carried) putLog(); if (sim.lifted) putStone(); pack(false); stopHand(); use(false); keys.clear(); document.exitPointerLock?.(); const best = Math.max(+(store.get('best') || 0), life.time); if (!params.has('seed')) store.set('best', best);
  $('deadWhy').textContent = WHY[life.dead]; $('deadInfo').textContent = `Прожито: ${lived(life.time)}. Рекорд: ${lived(best)}.\nОстров, постройки и доски остались.`; $('dead').hidden = false; handUI(); lifeUI(); saveLife(); doSave();
}
$('again').addEventListener('click', () => { if (!life) return; life.revive(); S.alarm = ''; omen = null; if (life.wave && life.wave <= life.clock) life.wave = nextWave(life.clock, false); /* не будим волну сразу после смерти */ $('dead').hidden = true; S.hpWas = 100; S.warned = {}; hour = life.hour; view.setHour(hour); const st = sim.tsu || sim.flood > 0 ? dryStart() : island.start; me.x = st.x; me.z = st.z; me.y = me.vy = 0; me.yaw = Math.atan2(-me.x, -me.z); me.pitch = -0.12; sim.stale(); sim.winter.reset(); handUI(); lifeUI(); saveLife(); doSave(); });
// Градусник: где стоит человек, а сверху то место, на которое смотрит камера
let thermoT = 0, wasOpenWater = false;
function placeTemp() {
  const v = sim.vals, P = S.walk ? me : orb, x = P.x, z = P.z, g = S.walk ? v[0] : v[12], d = Math.max(0, S.walk ? v[1] : v[13]), y = S.walk ? Math.max(me.y, 0) : Math.max(0, g + d);
  let sea = 0, sum = 0; for (let i = 0; i < 12; i++) { const r = i < 6 ? 70 : 190, h = groundAt(x + r * Math.cos(i * 1.047), z + r * Math.sin(i * 1.047)); if (h < 0) sea += 1 / 12; if (i < 6) sum += Math.max(0, h) / 6; }
  const air = thawMode ? 4 : year.air(seasonLong()), rain = view.weather.at(x, z), home = S.walk ? shelter(S.room) : 0, base = { air, hour, y, winter: winterMode, rain, sea, hollow: sum - Math.max(0, g), shade: Math.min(1, treesNear(x, z, 9).length / 5) };
  const level = caves.under ? S.wetY : g+d, sub = S.walk && !S.wasIce && (caves.under || d>.5) ? Math.max(0,level-(me.y+1.5)) : 0, swim = S.walk && (S.dive || (me.depth||0) > (caves.under && !caves.sheltered ? .15 : 1.1));
  if (swim) return { t: waterAt({ air, depth: sub, sea: level < SALT, ice: winterMode && level >= SALT }), text: caves.under && !caves.sheltered && sub<=.4 ? `в воде · ${me.depth.toFixed(1).replace('.',',')} м` : sub > 0.4 ? `вода, глубина ${Math.round(sub)} м` : 'вода', local: base };
  if (caves.sheltered) { const q = caves.temp(airAt(base)), wet = (me.depth || 0) > 1.1; S.cave_ = { t: q.local, k: q.k }; return { t: wet ? Math.min(q.t, 8) : q.t, text: wet ? 'вода под землёй' : q.d < 1 ? 'у входа' : `под землёй, ${Math.round(q.d)} м`, local: base }; }
  let t = airAt(base); if (home) t += (winterMode ? 9 : 2) * home; let fire = Infinity; for (const p of fires()) if (p.fuel > 0) { const q = Math.hypot(p.x - x, p.z - z); fire = Math.min(fire, q); if (home && sim.room(p.x, p.z, p.y) === S.room) t = Math.max(t, 12 + 12 * home); } if (S.walk) fire = Math.min(fire, wild.dist(x, z), volcano.dist(x, z)); if (fire < 10) t = Math.max(t, Math.min(38, t + 40 / (1 + (fire / 3.5) ** 2)));
  return { t, text: home ? 'в доме' : fire < 6 ? 'у огня' : level < 2 && d > 1 ? 'над морем' : `высота ${Math.round(y)} м`, local: base };
}
function thermoUI(dt) {
  const openWater = caves.under && !caves.sheltered && me.depth>.15;
  if(openWater!==wasOpenWater){ wasOpenWater=openWater; thermoT=0; }
  if ((thermoT -= dt) > 0 || !sim?.ready) return; thermoT = 0.5; const q = placeTemp(), e = $('thermo'); S.temp = S.temp === undefined || Math.abs(q.t - S.temp) > 20 ? q.t : S.temp + (q.t - S.temp) * 0.35; const t = S.temp, say = degrees(t); S.place_ = q.local;
  e.hidden = false; e.querySelector('b').textContent = say; e.querySelector('span').textContent = q.text; e.style.setProperty('--m', (11 - 11 * clamp((t + 25) / 60, 0.06, 1)).toFixed(1)); e.style.setProperty('--t', t < 0 ? '#7fc4f5' : t < 12 ? '#9fdcc0' : t < 24 ? '#f2b45a' : '#f0705c'); e.setAttribute('aria-label', `Температура здесь ${say}, ${q.text}`);
}
$('thermo').addEventListener('click', () => { if (!sim?.ready) return; if (caves.sheltered) return tip(('Глубина: ' + Math.round(caves.deep) + ' м · ' + (caves.temp(0).vent > 0 ? 'Есть приток воздуха' : 'Нет притока воздуха вблизи') + ' · Вода охлаждает, факелы греют'), 5000); const v = sim.vals, d = S.walk ? v[1] : v[13], g = S.walk ? v[0] : v[12], a = S.place_?.air ?? 10, sea = g + d < SALT, ice = winterMode && !sea; tip(d > 1.5 ? `Вода здесь: сверху ${degrees(waterAt({ air: a, sea, ice }))}, на дне (${Math.round(d)} м) ${degrees(waterAt({ air: a, sea, ice, depth: d }))}` : 'Выше в горах холоднее, у моря ночью теплее, в низинах ночью собирается холод', 5000); });
function lifeUI() {
  $('vitals').hidden = !life; if (!life) return; for (const k of ['hp', 'food', 'water', 'warm']) { const e = $('v-' + k), x = Math.ceil(life[k]); e.style.setProperty('--v', x + '%'); e.classList.toggle('low', x < 30); e.setAttribute('aria-valuenow', x); }
  const m = Math.floor(hour * 60), feel = life.warm < 30 ? 'мёрзнешь' : life.t < 0 ? 'холодно' : life.t < 9 ? 'зябко' : life.t < 26 ? 'тепло' : 'жарко'; $('v-info').textContent = `День ${life.day}, ${NAME[year.name].toLowerCase()}, ${m / 60 | 0}:${String(m % 60).padStart(2, '0')} · ${feel}`; $('v-trend').textContent = life.trend < -1 && life.warm < 99.9 ? '▼' : life.trend > 1 && life.warm < 99.9 ? '▲' : '';
}

/* ---------- рюкзак: ветки и осколки, инструменты, еда ---------- */
function pack(on) { on &&= !!life && !life.dead; $('pack').hidden = !on; $('bag').classList.toggle('on', on); if (!on) return; resetInput(); $('menu').hidden = true; document.exitPointerLock?.(); packUI(); }
function packUI() {
  if ($('pack').hidden || !sim) return; const s = sim.stock; const detail=[...bins(s),...bins(s,rocks)].map(m=>m.name+' × '+portions(s[m.key])).join(' · '); $('packHave').textContent = `Ветки ${s.stick}, осколки камня ${s.flint}, доски ${sim.wood}, грунт ${portions(s.soil||0)}/${CAP}${s.snow ? `, снег ${s.snow}` : ''}${s.ice ? `, льдины ${s.ice}` : ''}${s.stone ? `, камни для стены ${s.stone}` : ''}`+(detail?' — '+detail:''); $('packHow').hidden = !!(sim.tools.axe && sim.tools.dig && sim.tools.rod);
  for (const b of document.querySelectorAll('#pack [data-craft]')) { const C = CRAFT[b.dataset.craft], n = sim.tools[b.dataset.craft] || 0, full = n >= C.uses; b.disabled = full || !canCraft(b.dataset.craft, s); b.querySelector('b').textContent = n ? `${C.name}, прочность ${Math.ceil(n / C.uses * 100)}%` : C.name; b.querySelector('span').textContent = full ? 'Новый' : `Ветки ${s.stick}/${C.stick}${C.flint ? `, осколки ${s.flint}/${C.flint}` : ''}. Чтобы ${C.why}`; }
  const t = town.text(); if ($('packTown').textContent !== t) $('packTown').textContent = t; $('give').hidden = !town.V?.folk.length; const by = town.by(); $('giveFood').disabled = !by || !(s.fish + s.cooked); $('giveWood').disabled = !by || sim.wood < 2; $('giveFood').querySelector('span').textContent = !by ? 'Подойди к посёлку' : s.fish + s.cooked ? 'Одна рыба' : 'Рыбы нет'; $('giveWood').querySelector('span').textContent = !by ? 'Подойди к посёлку' : sim.wood < 2 ? 'Досок нет' : `Досок: ${Math.min(10, sim.wood)}`;
  for (const [k, id] of [['cooked', 'eatCooked'], ['fish', 'eatRaw']]) { $(id).disabled = !s[k]; $(id).querySelector('span').textContent = s[k] ? `Осталось: ${s[k]}` : 'Нет'; }
}
$('bag').addEventListener('click', () => { pack($('pack').hidden); $('bag').blur(); }); $('packClose').addEventListener('click', () => pack(false));
document.querySelectorAll('#pack [data-craft]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.craft; if (!craft(k, sim.stock, sim.tools)) return; sim.markManual(); sound.start(); sound.hit('build'); sound.hit('build', 0.8, 0.14); pack(false); if (sim.lifted || sim.carried) handUI(); else selectHand(k); tip(`${CRAFT[k].name}: готово`); doSave(); }));
for (const [id, k] of [['giveFood', 'food'], ['giveWood', 'wood']]) $(id).addEventListener('click', () => { if (!town.give(k)) return; sound.hit('build', 0.6); packUI(); handUI(); });
for (const [id, k] of [['eatCooked', 'cooked'], ['eatRaw', 'fish']]) $(id).addEventListener('click', () => { if (!life || !(sim.stock[k] > 0)) return; sim.stock[k]--; life.fish(k === 'cooked'); sim.markManual(); sound.hit('bite'); sound.hit('bite', 0.8, 0.2); packUI(); lifeUI(); });

/* ---------- сохранение на устройстве ---------- */
let saveT = 0, saving = false, noSave = false;
async function captureIsland(s) {
  const meta = { year: year.save(), soak: s.damp?.save(), seed: S.seed, changed: s.changed, gen: S.gen, life: lifeRecord(), cave: caves.save() };
  return captureCheckpoint(s, meta, d => volcano.freeze(d), () => s === sim);
}
async function doSave() {
  if (graphicsError || saving || !S.ready || guest()) return false;
  if (!sim.edited) return true;
  saving = true; const s = sim, to = slot(); s.edited = false;
  try {
    const d = await captureIsland(s);
    await saveIsland(d, to);
    if (s === sim) keepLand(s, d.data, d.cover);
    // Старые версии игры читают localStorage; обновляем его только после записи острова.
    if (d.life) store.set('life', JSON.stringify(d.life));
    noSave = false; return true;
  } catch (e) {
    s.edited = true; console.warn('Не сохранилось', e); if (!noSave) { noSave = true; tip('Остров не сохранился. Попробую снова'); }
    return false;
  } finally { saving = false; }
}
function autosave(now) { if (now - saveT > 45000 && !S.down) { saveT = now; doSave(); if (clock && !life) store.set('hour', hour.toFixed(2)); } }

/* ---------- родники ---------- */
// Какой грунт под прицелом
const SOIL = ['глина', 'песок', 'галька'];
const MATS = { dirt: { mix: [0, 0, 0] }, sand: { mix: [0, 1, 0] }, clay: { mix: [1, 0, 0] }, gravel: { mix: [0, 0, 1] }, stone: { mix: [0, 0, 0], stone: true } }; // чем насыпать
function soilUI(v) { if ((S.tool !== 1 && S.tool !== 2) || v[19] < 0.5) return; let b = -1; for (let i = 0; i < 3; i++) if (v[24 + i] > 0.5 && (b < 0 || v[24 + i] > v[24 + b])) b = i; const t = 'тут: ' + (v[27] < 0.12 ? 'камень' : b < 0 ? 'земля' : SOIL[b]); if (t !== soilUI.t) $('soilV').textContent = soilUI.t = t; }
function onProbe(v) {
  soilUI(v); if (sim.u.uHandTree.value.z > 0.5 && S.walk) { for (const t of grid.get(gk(v[24], v[25])) || []) if (Math.hypot(t.x - v[24], t.z - v[25]) < 0.05) dead.set(treeKey(t), { y: v[26], k: v[27], t: performance.now() }); }
  if(S.hydroFirst&&S.tool>=5&&S.tool<=6){S.hydroAim=v[19]>=.5?{x:v[16],y:v[17],z:v[18]}:null;updateHydroPreview();}
  if(S.hydroTap && --S.hydroTap.wait <= 0){const tap=S.hydroTap;S.hydroTap=null;if(tap.tool===S.tool && S.ready)hydroPoint(v);}
  if (!S.springTap || S.springTap-- > 1) return; S.springTap = 0;
  if (v[19] < 0.5) return; const x = v[16], z = v[18], near = sim.springs.findIndex((s) => (!s.hid || s.r > 9) && Math.hypot(s.x - x, s.z - z) < Math.max(7, s.r));
  sim.snapshot(); showUndo(); if (near >= 0) { const id = sim.springs[near].riv; id === undefined ? sim.springs.splice(near, 1) : sim.springs = sim.springs.filter((s) => s.riv !== id); /* вместе с истоком закрываются и ключи этой реки */ sim.setSprings(); sim.edited = true; return tip('Родник закрыт'); }
  if (sim.springs.length >= MAX_SPRINGS) return tip('Больше родников не поместится. Нажми на старый, чтобы закрыть его');
  const q = flowQ(4), r = 2.5 + 0.55 * Math.sqrt(q); sim.dent(r + 2.5); sim.springs.push({ x, z, r, q, own: true }); sim.setSprings(); sim.edited = true; tip('Родник забил. Нажми на него ещё раз, чтобы закрыть');
}
const placeSpring = () => { S.springTap = 3; };

/* ---------- управление ---------- */
const ptr = new Map(); let gest = null, joy = null;
const isUse = () => S.tool > 0 && S.tool < 8;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (!$('menu').hidden) { $('menu').hidden = true; return; } if (!$('pack').hidden) { pack(false); return; } // касание закрывает меню, а не копает
  try { canvas.setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ }
  const p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, type: e.pointerType, moved: 0, t: performance.now() }; ptr.set(e.pointerId, p);
  if (S.walk) {
    if (e.pointerType === 'mouse') { if (document.pointerLockElement !== canvas) { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* без захвата тоже можно */ } } else if (e.button === 0) use(true); return; }
    if (!joy && e.clientX < innerWidth * 0.45) { joy = p; p.joy = true; const s = $('stick').style; s.left = e.clientX - 60 + 'px'; s.top = e.clientY - 60 + 'px'; s.bottom = 'auto'; } return;
  }
  S.px = e.clientX; S.py = e.clientY;
  if (ptr.size >= 2) { for(const v of ptr.values())v.multi=true; use(false); gest = null; return; }
  if (e.button === 0 && isUse() && !e.shiftKey) { if(S.tool>=5){p.hydro=true;return;} if (e.pointerType === 'mouse') use(true); else p.wait = setTimeout(() => { p.wait = 0; if (ptr.size === 1) use(true); }, 70); }
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptr.get(e.pointerId);
  if (S.walk) {
    if (document.pointerLockElement === canvas) { look(e.movementX * 0.0023, e.movementY * 0.0023); return; }
    if (!p) return; if (p.joy) { const dx = e.clientX - p.x0, dy = e.clientY - p.y0, l = Math.max(1, Math.hypot(dx, dy) / 46); me.mx = dx / 46 / l; me.my = dy / 46 / l; me.dash = l > (me.dash ? 1.35 : 1.6); $('stick').classList.toggle('dash', me.dash); $('stick').firstElementChild.style.transform = `translate(${me.mx * 40}px,${me.my * 40}px)`; }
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
  if(targeting&&!S.walk&&p.b===0&&!p.multi&&!ptr.size&&p.moved<12&&Math.hypot(e.clientX-p.x0,e.clientY-p.y0)<12&&e.type==='pointerup'){
    targetPoint(e.clientX,e.clientY);return;
  }
  if (p.hydro && e.type==='pointerup' && !ptr.size && p.moved<16 && !p.multi) { S.px=e.clientX;S.py=e.clientY;use(true); }
  if (p.joy) { joy = null; me.mx = me.my = 0; me.dash = false; $('stick').classList.remove('dash'); $('stick').firstElementChild.style.transform = ''; const s = $('stick').style; s.left = s.top = s.bottom = ''; }
  if (p.wait) { clearTimeout(p.wait); p.wait = 0; if (!ptr.size && e.type === 'pointerup') { use(true); S.tap = S.down; S.tapT = S.tool === 3 ? 0.5 : 0; /* одно касание льёт полсекунды */ return; /* короткое касание: ровно один мазок */ } }
  if(S.walk&&p.type!=='mouse')return;
  if (!ptr.size || S.walk && p.type === 'mouse') use(false);
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (S.walk) { setSize(S.size - Math.sign(e.deltaY)); return; } orb.dt = clamp(orb.dt * Math.exp(e.deltaY * 0.0011), 12, FAR); }, { passive: false });
function resetInput(){
  cancelTarget();
  me.dash=false; $('stick').classList.remove('dash');
  keys.clear();
  for(const p of ptr.values())if(p.wait)clearTimeout(p.wait);
  ptr.clear();joy=null;gest=null;me.mx=me.my=0;me.jump=false;
  const el=$('stick');el.style.left=el.style.top=el.style.bottom='';
  el.firstElementChild.style.transform='';
  S.swing=null;S.queue=false;S.hydroTap=null;use(false);
}
addEventListener('blur', resetInput);
const toggleAtlas=atlas(()=>S.ready&&mode==='creative'&&sim&&view?{
  sim,weather:view.weather,air:thawMode?4:year.air(seasonLong()),hour,winter:winterMode,point:S.walk?me:orb
}:null);
function openAtlas(){
  if(mode!=='creative'||!S.ready)return;
  resetInput();cancelTarget();$('menu').hidden=true;editor(false);
  if(document.pointerLockElement)document.exitPointerLock();
  toggleAtlas();
}
$('atlasB').onclick=openAtlas;
addEventListener('keydown', (e) => {
  if (catalog.open) return;
  if(e.code==='KeyM'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.matches?.('input,textarea,select')){
    openAtlas();return;
  }
  if($('geoAtlas').open)return;
  if (e.code === 'Escape') { $('menu').hidden = true; pack(false); cancelHydro(); return; }
  if (e.target.matches?.('select,input,button') || !S.ready || life?.dead) return;
  if (!$('menu').hidden || !$('pack').hidden) {
    if (e.code==='KeyR' && !$('pack').hidden && !e.repeat) pack(false);
    return;
  } if (e.code === 'Space') e.preventDefault(); keys.add(e.code); if (e.repeat) return;
  const d = /^Digit([1-8])$/.exec(e.code); if(d){
    if(S.ride||S.dive)return;
    if(handActive()&&+d[1]<=(winterMode?7:6))selectHand(HANDS[+d[1]-1]);
    else if(!life){editor(true);setTool(+d[1]);}
    return;
  }
  if (e.code === 'KeyE' && handActive()) take(); if (e.code === 'KeyG') games.toggle(); if (e.code === 'KeyR' && life && S.ready) pack($('pack').hidden); if (e.code === 'KeyF' && S.ready && !life) setWalk(!S.walk); if (e.code === 'KeyZ' && S.ready && !life) $('undo').click();
  if (e.code === 'BracketLeft') setSize(S.size - 1.5); if (e.code === 'BracketRight') setSize(S.size + 1.5);
});
addEventListener('keyup', (e) => { keys.delete(e.code); }); document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==canvas){use(false);keys.clear();}}); addEventListener('resize', () => view && resize());
document.addEventListener('visibilitychange', () => { S.paused = document.hidden; if (document.hidden) { resetInput(); use(false); if (sim) sim.edited ||= sim.changed; saveLife(); doSave(); store.set('sc2', scale.toFixed(2)); } sound.pause(document.hidden); last = performance.now(); pace.log.rest(); if (document.hidden) keepSpeed(); });
function turn(dx, dy) { orb.yaw -= dx * 0.005; orb.pitch = clamp(orb.pitch + dy * 0.004, 0.06, 1.5); }
function look(dx, dy) { me.yaw -= dx; me.pitch = clamp(me.pitch - dy, -1.5, 1.5); }
function use(on) { if(on&&(!S.ready||!$('menu').hidden||!$('pack').hidden))return; if (!on) S.handDown = S.handSnapshot = false; if (handActive()) { S.down = false; if (S.ready) press(on); return; } if (on && S.tool === 4) { placeSpring(); return; } if(on && S.tool>=5 && S.tool<=7){if(S.ready&&!S.hydroTap)S.hydroTap={tool:S.tool,px:S.px,py:S.py,wait:3};return;} sound.start(); if (on && !S.down && isUse()) { S.fresh = true; sim.snapshot(); showUndo(); } S.down = on && isUse(); S.tap = false; }

/* ---------- кнопки ---------- */
const NAMES = ['', 'Копать', 'Насыпать', 'Лить', 'Родник','Дамба','Шлюз','Насос','Управление'];
const HINT = ['', 'Веди по земле, чтобы выкопать русло', 'Выбери, чем насыпать, и веди по земле', 'Держи, чтобы лить. Сколько воды, выбери ползунком', 'Выбери, сколько воды даёт родник, и нажми на землю','Выбери два конца дамбы','Выбери два конца шлюза','Выбери водозабор и выпуск','Выбери сооружение из списка'];
let tipT; function tip(t, ms = 3600) { if (!t) return; $('tip').textContent = t; $('tip').classList.add('show'); clearTimeout(tipT); tipT = setTimeout(() => $('tip').classList.remove('show'), ms); }
function editor(on) { if (life) on = false; stopHand(); $('dock').classList.toggle('open', on); $('dock').inert = !on; $('edit').classList.toggle('on', on); $('edit').setAttribute('aria-expanded', on); if (!on) setTool(0);handUI(); }
$('edit').addEventListener('click', () => {editor(!$('dock').classList.contains('open'));$('edit').blur();});
function setTool(t) { cancelTarget(); if (t && life) return; if (t === S.tool) t = 0; /* повторное нажатие снимает выбор */ S.tool = t; S.down = false; cancelHydro(); setHydroRange(); hydroUI(); document.querySelectorAll('#tools button').forEach((b) => { b.classList.toggle('on', +b.dataset.t === t); b.setAttribute('aria-pressed', +b.dataset.t === t); }); $('sizeBox').hidden = t < 1 || t > 3; $('mats').hidden = t !== 2; $('powBox').hidden = t < 1 || t > 4; powUI(); $('act').textContent = NAMES[t]; $('act').hidden = !(S.walk && touch && t > 0 && t < 8); tip(HINT[t] + (touch && t && !S.walk && !store.get('two') ? '. Двумя пальцами крутишь камеру' : '')); if (touch && t) store.set('two', 1); handUI(); }
// Строительство по двум точкам. Кнопка «Управление» действует на выбранный объект.
let hydroHeight=5, hydroRate=30,hydroLength=0;
function cancelHydro(){ S.hydroFirst=null;S.hydroTap=null;S.hydroAim=null;S.hydroPreview=null;S.hydroPreviewKey=null; if($('hydroCancel')) $('hydroCancel').hidden=true; }
function setHydroRange(){
  const p=S.tool===7,r=$('hydroValue');r.min=p?5:1;r.max=p?500:30;r.step=p?5:1;r.value=p?hydroRate:hydroHeight;
  $('hydroLengthBox').hidden=p;$('hydroMatBox').hidden=S.tool!==5; $('hydroLabel').textContent=p?'Расход насоса':hydroLength?'Высота от первой точки':'Высота над берегами';$('hydroV').textContent=r.value+(p?' м³/с':' м');
}
function hydroUI(selected){
  const mode=S.tool,items=sim?.hydro||[],list=$('hydroList');$('hydroBox').hidden=mode<5;
  $('hydroBuild').hidden=mode===8;$('hydroManage').hidden=mode!==8;
  $('hydroCancel').hidden=!S.hydroFirst;
  $('hydroHint').textContent=mode===7?(S.hydroFirst?'2. Укажи место выпуска воды':'1. Укажи место водозабора'):(S.hydroFirst?(hydroLength?'2. Укажи направление стены':'2. Укажи второй конец стены'):'1. Укажи первый конец стены');
  const old=selected??list.value;list.replaceChildren();for(let i=0;i<items.length;i++){const o=document.createElement('option');o.value=i;const s=items[i];o.textContent=(s.hand?'Запруда':({dam:'Дамба',gate:'Шлюз',pump:'Насос'}[s.kind]))+' '+(i+1);list.append(o);}
  if(items.length) list.value=Math.min(+old||0,items.length-1);const s=items[+list.value];
  $('hydroToggle').hidden=!s||s.kind==='dam';$('hydroDelete').disabled=!s;$('hydroFix').hidden=!s||!strong(s)||!(worn(s)>0);
  $('hydroInfo').textContent=!s?'Сооружений пока нет':s.kind==='pump'?(s.on?(sim.activePumps.has(+list.value)?'Работает: ':'Неактивен на текущей сетке: '):'Выключен: ')+s.rate+' м³/с':(s.kind==='gate'?(s.open?'Открыт. ':'Закрыт. '):strong(s)?STRONG[s.mat].name+', '+(s.gone?.length?'прорвана. ':worn(s)>.02?'расшатана. ':'цела. '):'')+'Гребень: '+s.crest.toFixed(1)+' м над морем';
  if(s)$('hydroToggle').textContent=s.kind==='gate'?(s.open?'Закрыть':'Открыть'):(s.on?'Выключить':'Включить');
}
function hydroChanged(){sim.setHydro();sim.changed=sim.edited=true;sim.lightDirty=2;sim.readWet();showUndo();hydroUI();doSave();}
function updateHydroPreview(){
  if(!S.hydroFirst||!S.hydroAim||S.tool<5||S.tool>6||(!hydroLength&&S.hydroAim.y<-6)){S.hydroPreview=null;S.hydroPreviewKey=null;return;}
  const s=planHydro(S.tool===5?'dam':'gate',S.hydroFirst,S.hydroAim,hydroHeight,hydroRate,hydroLength);
  const key=[s.kind,Math.round(s.b.x/sim.L),Math.round(s.b.z/sim.L),Math.round(s.crest*4)].join(':');
  if(key===S.hydroPreviewKey)return;
  if(s.kind==='dam'&&STRONG[$('hydroMat').value])s.mat=$('hydroMat').value;S.hydroPreviewKey=key;S.hydroPreview=validHydro(sim.hydro,s,sim.N)?null:s;
}
function hydroPoint(v){
  if(v[19]<.5){tip('Точка вне карты');return;}
  const b={x:v[16],y:v[17],z:v[18]},kind=['dam','gate','pump'][S.tool-5];
  if(!kind)return;
  if(b.y < -6 && !(S.hydroFirst&&hydroLength&&kind!=='pump')){tip('Сооружения работают на суше и мелководье');return;}
  if(!S.hydroFirst){S.hydroFirst=b;hydroUI();return;}
  const a=S.hydroFirst,s=planHydro(kind,a,b,hydroHeight,hydroRate,hydroLength);if(kind==='dam'&&STRONG[$('hydroMat').value])s.mat=$('hydroMat').value;
  const err=validHydro(sim.hydro,s,sim.N);if(err){tip(err);return;}
  sim.snapshot();sim.hydro.push(s);cancelHydro();hydroChanged();tip(NAMES[S.tool]+' построен'+(S.tool===5?'а':'')+'; управление в меню «Креатив»');
}
$('hydroValue').addEventListener('input',e=>{const value=+e.target.value;if(S.tool===7)hydroRate=value;else hydroHeight=value;$('hydroV').textContent=value+(S.tool===7?' м³/с':' м');updateHydroPreview();});
$('hydroLength').addEventListener('input',e=>{hydroLength=+e.target.value;$('hydroLengthV').textContent=hydroLength?hydroLength+' м':'По точкам';setHydroRange();hydroUI();updateHydroPreview();});
$('hydroCancel').addEventListener('click',()=>{cancelHydro();hydroUI();});
$('hydroList').addEventListener('change',()=>hydroUI());
$('hydroToggle').addEventListener('click',()=>{if(!S.ready)return;const i=+$('hydroList').value,s=sim.hydro[i];if(!s||s.kind==='dam')return;sim.snapshot();if(s.kind==='gate')s.open=!s.open;else s.on=!s.on;hydroChanged();hydroUI(i);});
$('hydroMat').value=['log','stone',''].includes(store.get('dam'))?store.get('dam'):'stone';$('hydroMat').addEventListener('change',e=>{store.set('dam',e.target.value);S.hydroPreviewKey=null;updateHydroPreview();});
$('hydroFix').addEventListener('click',()=>{const i=+$('hydroList').value,s=S.ready&&sim.hydro[i];if(!s||!strong(s))return;sim.snapshot();repair(s);hydroChanged();hydroUI(i);sound.hit('build');tip('Дамба снова цела');});
$('hydroDelete').addEventListener('click',()=>{if(!S.ready)return;const i=+$('hydroList').value;if(!sim.hydro[i])return;sim.snapshot();sim.hydro.splice(i,1);hydroChanged();});
function setMat(m) { S.mat = m; document.querySelectorAll('#mats button').forEach((b) => { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-pressed', b.dataset.m === m); }); }
document.querySelectorAll('#mats button').forEach((b) => b.addEventListener('click', () => { setMat(b.dataset.m); store.set('mat', S.mat); })); setMat(MATS[store.get('mat')] ? store.get('mat') : 'dirt');
// Сила инструмента: для воды это объём в секунду, он не зависит от размера пятна; для земли скорость
const POW = { 1: 50, 2: 50, 3: 62, 4: 40 }; for (const t in POW) POW[t] = clamp(+(store.get('pow' + t) ?? POW[t]) || 0, 0, 100);
const flowQ = (t = 3) => t === 4 ? 3 * 100 ** (POW[4] / 100) : 5 * 600 ** (POW[3] / 100); // льём от 5 до 3000 кубометров в секунду, родник даёт от 3 до 300
function power() { if (S.tool !== 3) return 5 * 6 ** (POW[S.tool] / 50 - 1); const R = Math.max(S.size, sim.L * 1.35); return Math.min(30, flowQ() / (1.2 * Math.PI * R * R / 3)); }
function powUI() { if (!POW[S.tool] && POW[S.tool] !== 0) return; $('pow').value = POW[S.tool]; const wet = S.tool > 2; $('powN').textContent = wet ? 'Вода' : 'Скорость'; const q = flowQ(S.tool), n = q < 20 ? Math.round(q) : q < 200 ? Math.round(q / 5) * 5 : Math.round(q / 50) * 50; $('powV').textContent = wet ? `${n.toLocaleString('ru')} м³/с` : `×${(6 ** (POW[S.tool] / 50 - 1)).toFixed(1).replace('.', ',')}`; }
$('pow').addEventListener('input', (e) => { POW[S.tool] = +e.target.value; powUI(); store.set('pow' + S.tool, POW[S.tool]); });
function setSize(v) { S.size = clamp(v, 2.5, 26); $('size').value = S.size; }
function walkHint() {
  tip(touch ? 'Слева — движение, справа — обзор. Для бега тяни за край круга.' : 'WASD — идти, 1–6 — инструменты, левая кнопка — удар, E — взять или положить');
}
function setWalk(on, hint = true) {
  cancelTarget();
  sim.winter.reset(); $('winterInfo').hidden=true;
  if(on){me.vy=0;sound.start();}
  if (!on) { S.under = null; S.muff = 0; } if (!on && sim?.lifted) putStone(); stopHand();if (!on && sim?.carried) putLog(); pack(false); games.leave(); S.walk = on; use(false); if(on)editor(false); $('walk').textContent = on ? 'Сверху' : 'Пешком'; $('walk').classList.toggle('on', on); $('cross').hidden = !on; $('stick').hidden = !(on && touch); $('act').hidden = !(on && touch && S.tool > 0 && S.tool < 8); $('jump').hidden = !(on && touch); if (!on) $('ride').hidden = true;
  if (on) { me.y = 0; sim.stale(); me.yaw = orb.yaw; if (me.look !== undefined) { me.yaw = me.look; me.pitch = -0.12; me.look = undefined; } else { me.x = orb.x; me.z = orb.z; } if (S.size > 8) setSize(4); if (hint) walkHint(); }
  else { document.exitPointerLock?.(); orb.x = me.x; orb.z = me.z; orb.yaw = me.yaw; orb.dt = Math.min(orb.dt, 90); orb.dist = 20; orb.lift = 0; orb.pitch = 0.5; }
  handUI();
}
const ERO = [[0, 'выключен'], [1, 'обычный'], [4, 'сильный'], [12, 'бешеный']];
function applyEro() { const e = ERO[+$('ero').value]; $('eroV').textContent = e[1]; if (sim) sim.erosion = life ? 1 : e[0]; }
document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => setTool(+b.dataset.t)));
$('size').addEventListener('input', (e) => { S.size = +e.target.value; });
$('ero').value = store.get('ero') ?? 1; $('ero').addEventListener('input', () => { applyEro(); store.set('ero', $('ero').value); });
// Меню: разделы и ряды кнопок вместо выпадающих списков. Сам список остаётся в разметке, кнопки только переключают его
let page = 'game';
function menuPage(name = page) { if (life && (name === 'sky' || name === 'wrath')) name = 'game'; page = name; for (const b of document.querySelectorAll('#menu [data-tab]')) { b.classList.toggle('on', b.dataset.tab === name); b.setAttribute('aria-selected', b.dataset.tab === name); } for (const s of document.querySelectorAll('#menu [data-page]')) s.classList.toggle('on', s.dataset.page === name); segUI(); }
function segUI() { for (const s of document.querySelectorAll('#menu select[data-seg]')) { let g = s.nextElementSibling; if (!g?.classList.contains('seg')) { g = document.createElement('div'); g.className = 'seg'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', s.closest('.pair')?.firstElementChild.textContent || s.previousElementSibling?.textContent || ''); s.after(g); g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.value === s.value) return; s.value = b.value; s.dispatchEvent(new Event('change', { bubbles: true })); segUI(); }); g.append(...[...s.options].map((o) => Object.assign(document.createElement('button'), { value: o.value }))); }
  [...s.options].forEach((o, i) => { const b = g.children[i], on = o.selected; if (b.textContent !== o.textContent) b.textContent = o.textContent; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); } }
for (const b of document.querySelectorAll('#menu [data-tab]')) b.addEventListener('click', () => { menuPage(b.dataset.tab); b.blur(); });
$('menuX').addEventListener('click', () => { $('menu').hidden = true; });
$('menuB').addEventListener('click', () => { pack(false); resetInput(); $('menu').hidden = !$('menu').hidden; if (!$('menu').hidden) { menuPage(); otherUI(); } fpsUI(); $('menuB').blur(); });
// Раньше у каждого режима был свой остров. Второй не пропал, на него можно перейти
const elsewhere = () => slot() ? '' : '.survival';
async function otherUI() { $('other').hidden = guest() || !await hasIsland(elsewhere()).catch(() => false); }
$('other').addEventListener('click', async () => { if (!S.ready || S.switching) return; S.switching = true; const to = elsewhere(); try { while (saving) await nextFrame(); sim.edited = true; if (!await doSave()) return tip('Остров не сохранился, поэтому остаёмся здесь'); store.set('world', to); store.set('life', ''); location.reload(); } finally { S.switching = false; } });
function speedReport() {
  const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), gpu = gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return ['Physica 3D, скорость (кадров за секунду)', ...pace.log.lines, `Графика: ${$('gfx').selectedOptions[0]?.textContent}, текстуры ${hd?'HD':'обычные'}, точность воды ${N}, чёткость ${Math.round(scale * 100)}%`, `Экран ${innerWidth}×${innerHeight}, точек ${devicePixelRatio}, ${Math.round(1000 / pace.vs)} Гц`, `Видеокарта: ${gpu}`].join('\n');
}
$('speedCopy').addEventListener('click', async () => { const t = speedReport(); try { await navigator.clipboard.writeText(t); tip('Скопировано. Вставь в чат с Claude'); } catch { $('speedText').value = t; $('speedText').hidden = false; $('speedText').focus(); $('speedText').select(); } $('speedCopy').blur(); });
function fpsUI() { if (!$("menu").hidden) segUI(); const L = pace.log.lines; $('speedLog').textContent = L.join('\n'); $('speedLog').hidden = $('speedCopy').hidden = !L.length; const p = pace; $('fps').textContent = p.fps ? `Нарисовано ${p.fps} кадров за секунду (экран ${Math.round(1000 / p.vs)} Гц)\nСамый долгий кадр ${p.gap} мс, чёткость ${Math.round(scale * 100)}%` : ''; const w = view.weather, v = Math.round(w.vec.z * 7); const near = w.tell(view.cam.position.x, view.cam.position.z); $('windV').textContent = `${NAME[year.name]}${pinned() ? '' : ', сезоны идут сами'}. ${KINDS[w.kind].name}. Ветер ${w.side}, ${v} м/с${near ? '. ' + near : ''}`; }
$('blastB').addEventListener('click',()=>chooseTarget('blast'));
$('meteorB').addEventListener('click',()=>chooseTarget('meteor'));
$('cancelAim').addEventListener('click',cancelTarget);
addEventListener('keydown',e=>{if(e.code==='Escape')cancelTarget();});
$('walk').addEventListener('click', () => { if (S.ready && !life) S.walk?setWalk(false):chooseTarget('spawn'); $('walk').blur(); });
$('speed').addEventListener('click', () => { S.speed = { 1: 3, 3: 8, 8: 0, 0: 1 }[S.speed]; $('speed').textContent = S.speed ? `Время ×${S.speed}` : 'Пауза'; $('speed').classList.toggle('on', S.speed !== 1); });
$('slide').addEventListener('click', () => { $('menu').hidden = true; if (slide) tip('Одна лавина уже идёт'); else if (!startSlide(true)) tip('Здесь нет крутых заснеженных склонов, подойди к горе'); });
$('rockfallB').addEventListener('click',()=>{
  $('menu').hidden=true;
  if(mud||sim.tsu||sim.flood>0)tip('Дождись окончания текущего события');
  else if(!startMud(true,null,true))tip('Для обвала нужен крутой каменистый склон');
});
$('caveB').addEventListener('click', () => { $('menu').hidden = true; if (!S.walk) setWalk(true); const q = caves.goto(); if (!q) return tip('На этом острове пещер не нашлось: возьми кирку и выкопай свою'); sim.stale(); selectHand('pick'); tip(`Вход в пещеру впереди, ход около ${q.len} м. Факел в темноте загорится сам`, 6000); });
$('mudB').addEventListener('click', () => { $('menu').hidden = true; if (mud) tip('Склон уже движется'); else if (!startMud(true)) tip(sim.tsu || sim.flood > 0 ? 'Подожди, пока уйдёт волна' : 'Рядом нет подходящего склона, подойди к горе'); });
$('ventB').addEventListener('click', () => { $('menu').hidden = true; wakeVolcano(); });
$('boltB').addEventListener('click', () => { $('menu').hidden = true; boltNear(); });
$('tsu').addEventListener('click', () => { $('menu').hidden = true; if (sim.tsu) { sim.calmSea(); return tip('Море успокаивается, вода стекает с острова'); } tsunami(+$('tsuH').value); }); $('mega').addEventListener('click', () => { $('menu').hidden = true; tsunami(62); });
for (const [id, key] of [['tsuH', 'tsuH'], ['tsuN', 'tsuN'], ['tsuFrom', 'tsuFrom']]) { const v = store.get(key); if (v) $(id).value = v; $(id).addEventListener('input', () => { store.set(key, $(id).value); surgeUI(); }); }
function surgeUI() { $('tsuHV').textContent = $('tsuH').value + ' м'; $('tsu').textContent = sim?.tsu ? 'Остановить цунами' : 'Пустить цунами'; $('mega').disabled = !!sim?.tsu; } surgeUI();
// Подсказки по ходу волны и итог, когда вода сошла
let stage = null;
function surge() {
  if (stage === null) return; const w = sim.tsu, now = w ? phase(w) : sim.flood > 0 ? 'back' : 'done'; if (now === stage) return; const was = stage; stage = now;
  if (now === 'near') tip('Волна у берега!'); else if (now.startsWith('next')) tip(now === 'next2' ? 'Подходит вторая волна' : 'Подходит третья волна'); else if (now === 'back') { surgeUI(); if (was !== 'calm') tip('Волна прошла, вода стекает обратно в море'); }
  else if (now === 'done') { stage = null; surgeUI(); const s = sim; s.toll().then((t) => { if (s !== sim) return; const text = report(t); $('tsuLast').textContent = 'Последнее цунами. ' + text; $('tsuLast').hidden = false; tip(text, 9000); }, () => {}); }
}
function tsunami(high) { // волна приходит с той стороны, где берег ближе всего к камере; сверху камера сама встаёт лицом к морю
  if (sim.tsu) return tip('Волна уже идёт. Останови её в меню или дождись конца');
  const side = $('tsuFrom').value, yaw0 = S.walk ? me.yaw : orb.yaw, turn = Math.random() * 6.283, p = side === 'look' ? { x: -Math.sin(yaw0), z: -Math.cos(yaw0) } : side === 'any' ? { x: Math.sin(turn), z: Math.cos(turn) } : S.walk ? me : Math.hypot(orb.x, orb.z) > 150 ? orb : island.start;
  const {x:ox, z:oz, r} = coast(p.x, p.z, WORLD, groundAt);
  const mega = high > 30; sim.snapshot(); showUndo(); /* разрушения можно отменить */ const waves = +$('tsuN').value; sim.tsunami(-ox, -oz, -r, high, waves); stage = ''; $('tsuLast').hidden = true; surgeUI(); tip(`${waves > 1 ? `Идёт серия из ${waves} волн` : 'Идёт волна'}, заданная высота ${high} м${mega ? '. Беги в горы!' : ''}`);
  if (S.walk) return; const x = ox * (r - 10), z = oz * (r - 10), yaw = Math.atan2(-ox, -oz); let best = null; // ищем место, откуда берег не загорожен холмами
  for (const pitch of [0.2, 0.3, 0.42]) for (const a of [0.45, -0.45, 0.8, -0.8, 0.1, 1.1, -1.1]) { if (best) break; let ok = true; for (let d = 40; d <= 250 && ok; d += 8) ok = groundAt(x + Math.sin(yaw + a) * Math.cos(pitch) * d, z + Math.cos(yaw + a) * Math.cos(pitch) * d) + 9 < Math.sin(pitch) * d + 2; /* камера видит берег */ if (ok) best = [a, pitch]; }
  const [a, pitch] = best || [0.45, 0.6]; fly = { x, z, yaw: yaw + a, pitch, dist: mega ? 420 : 235, t: 0 };
}
// Редкое цунами в «Выживании»: толчок, море уходит, есть около полутора минут, чтобы подняться
let omen = null;
function omenWorld(dt) {
  const u = sim.u.uEbb, w = sim.tsu, low = omen?.stage === 'ebb' || omen?.stage === 'wave' && w && w.pos < w.hit - 160 ? LOW : 0; if (dt > 0) u.value = Math.abs(low - u.value) < 0.01 ? low : u.value + (low - u.value) * (1 - Math.exp(-dt / (low ? 14 : 5)));
  if (!life || life.dead || !(dt > 0)) { if (!life) omen = null; return; }
  if (!omen) { if (!life.wave) life.wave = nextWave(life.clock, true); if (life.clock < life.wave || w || sim.flood > 0 || mud || volcano.lava) return; startOmen(); return; }
  const e = omen.step(dt), t = performance.now() / 1000, k = omen.shake * 0.002; if (k) { if (S.walk) { view.cam.rotation.x += Math.sin(t * 37) * k; view.cam.rotation.y += Math.sin(t * 31 + 1) * k * 0.8; } if ((omen.roar = (omen.roar || 0) - dt) < 0) { omen.roar = 1.6; sound.hit('roar', 0.8); } }
  if (e === 'ebb') tip(`Море уходит от берега: идёт цунами! Поднимись выше ${omen.safe} м`, 9000);
  else if (e === 'wave') { life.wave = nextWave(life.clock, false); saveLife(); /* только сейчас: если закрыть игру раньше, предупреждение повторится */ const p = omen.from; sim.tsunami(-p.x, -p.z, -p.r, omen.height, omen.waves); stage = ''; surgeUI(); }
  if (omen.stage !== 'quake' && (w || omen.stage === 'ebb')) { const up = Math.round(me.y); S.alarm = up >= omen.safe ? `Цунами: ты на высоте ${up} м, здесь безопасно` : `Цунами! Ты на высоте ${up} м, нужно выше ${omen.safe} м`; }
  if (omen.stage === 'wave' && !sim.tsu) { S.alarm = ''; omen = null; if (!life.dead) tip('Волна прошла, ты уцелел. Спускайся осторожно: вода ещё стекает', 7000); }
}
function startOmen(from = null) {
  const a = Math.atan2(me.z, me.x) + (Math.random() - 0.5) * 0.7, p = { x: Math.cos(a), z: Math.sin(a) }; /* с той стороны, где человек */ omen = new Omen({ ...pickWave(), ...from, from: coast(p.x, p.z, WORLD, groundAt) });
  if (S.walk) kick(0.006); navigator.vibrate?.([200, 80, 300]); sound.hit('roar'); sound.hit('thud', 1, 0.2); tip('Земля дрожит! Следи за морем', 6000);
}
// Пока волна на суше, начинать заново на берегу нельзя: ищем ближнее высокое ровное место
function dryStart() { const s = island.start, y = (x, z) => groundAt(x, z); for (let r = 0; r < 1600; r += 25) for (let k = 0; k < 16; k++) { const x = s.x + r * Math.cos(k * 0.3927), z = s.z + r * Math.sin(k * 0.3927), h = y(x, z); if (h > 38 && Math.abs(y(x + 8, z) - h) + Math.abs(y(x, z + 8) - h) < 4 && island.data[(clamp((z / WORLD + 0.5) * N | 0, 0, N - 1) * N + clamp((x / WORLD + 0.5) * N | 0, 0, N - 1)) * 4 + 1] < 0.05) return { x, z }; } return s; }
// Где берег на луче из центра карты
let fly = null; for (const e of ['pointerdown', 'wheel', 'keydown']) addEventListener(e, () => { fly = null; }, { passive: true, capture: true });
function flight(dt) {
  if (!fly || S.walk) { fly = null; return; } fly.t += dt; const k = 1 - Math.exp(-dt * 1.6); let a = (fly.yaw - orb.yaw) % (Math.PI * 2); if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2;
  orb.x += (fly.x - orb.x) * k; orb.z += (fly.z - orb.z) * k; orb.yaw += a * k; orb.pitch += (fly.pitch - orb.pitch) * k; orb.dt += (fly.dist - orb.dt) * k; if (fly.t > 5) fly = null;
}
function wakeVolcano() {
  if (volcano.lava) return tip('Вулкан уже проснулся'); if (sim.tsu || sim.flood > 0) return tip('Подожди, пока уйдёт волна'); sim.snapshot(); showUndo(); const E = volcano.start(true); if (!E) return tip('На этом острове нет подходящей горы');
  if (!S.walk) { const p = E.path[Math.min(E.path.length - 1, 24)] || E; fly = { x: (E.x + p.x) / 2, z: (E.z + p.z) / 2, yaw: Math.atan2(E.dx, E.dz) + 0.45, pitch: 0.36, dist: 520, t: 0 }; } tip('Земля дрожит: гора просыпается', 5000); return E;
}
// Молния в ближайший лес перед камерой: в сухую погоду от неё начнётся пожар
function boltNear() {
  const P = S.walk ? { x: me.x - Math.sin(me.yaw) * 70, z: me.z - Math.cos(me.yaw) * 70 } : orb, L = treesNear(P.x, P.z, S.walk ? 60 : 420).filter((t) => t.kind !== 'palm'); if (!L.length) return tip('Рядом нет леса'); let best = null; for (let i = 0; i < Math.min(60, L.length); i++) { const t = L[Math.random() * L.length | 0], n = treesNear(t.x, t.z, 24).length - 0.05 * Math.hypot(t.x - P.x, t.z - P.z); if (!best || n > best.n) best = { t, n }; }
  const t = best.t; sim.snapshot(); showUndo(); const c = wild.strike(t.x, t.z); if (!S.walk) fly = { x: t.x, z: t.z, yaw: orb.yaw, pitch: 0.36, dist: 170, t: 0 }; tip(c ? 'Молния подожгла лес! Огонь пойдёт по ветру, потушить можно водой' : winterMode ? 'Молния ударила, но в снегу ничего не горит' : 'Молния ударила, но лес мокрый и не загорелся', 6000); return c;
}
let sure = -1e9;
$('fresh').addEventListener('click', () => {
  if (performance.now() - sure > 4000) { sure = performance.now(); $('fresh').textContent = 'Этот остров пропадёт. Нажми ещё раз'; setTimeout(() => { $('fresh').textContent = 'Новый остров'; }, 4000); return; }
  sure = -1e9; $('fresh').textContent = 'Новый остров'; $('menu').hidden = true; if (S.walk) setWalk(false); store.set('life', ''); newIsland((Math.random() * 1e9) | 0).catch((e) => { console.error(e); fail('Не получилось создать остров: ' + e.message); }); });
$('undo').addEventListener('click', () => { if (S.ready && sim.restore()) { stopImpact(); S.down = false; stopHand(); handUI();cancelHydro(); hydroUI(); if (stage !== null) stage = null; mud = null; wild.clear(); volcano.clear(); $('tsuLast').hidden = true; surgeUI(); tip('Вернул как было'); showUndo(); if (S.under) { S.under = {}; } } });
function showUndo() { $('undo').disabled = !sim.undo.length; }
const sndUI = () => { $('snd').textContent = sound.on ? 'Выключить звук' : 'Включить звук'; };
$('snd').addEventListener('click', () => { sound.toggle(); store.set('snd', sound.on ? 1 : 0); sndUI(); }); sndUI();
$('textures').value = hd ? '1' : '0';
$('textures').addEventListener('change', (e) => {
  const next=e.target.value==='1';
  if(!S.ready || next===hd){ e.target.value=hd?'1':'0'; return; }
  busy('Создаю текстуры', () => {
    view.setTextures(next);
    if(renderer.getContext().isContextLost())return;
    hd=next;
    store.set('textures',hd?'1':'0');
    tick(.001);
  });
});
$('gfx').value = tier; $('gfx').addEventListener('change', (e) => { recovery=false; store.set('gpuRecovery','0'); store.set('g4', e.target.value); store.set('gmax', ''); busy('Меняю графику', () => { // остров и вода остаются на месте, меняется только рисование
  tier = +e.target.value; const old = view; view = new View(renderer, tier, hd); for(let i=0;i<impactViews.length;i++)impactViews[i]=meteorView(view); view.weather = old.weather; view.cam.position.copy(old.cam.position); view.cam.rotation.copy(old.cam.rotation); view.waves = old.waves; old.dispose(); view.setHour(hour); view.setIsland(sim, island); keepSpeed(); pace.log = new Speed(oldSpeed()); scale = 1; cuts = []; bad = 1; badT = -1e9; rest = 25000; goal = 16.7; ema = 16; resize(); tick(0.001); }); });
async function busy(text, work) { if (!S.ready) return; S.ready = false; $('msg').textContent = text; $('bar').firstElementChild.style.width = '50%'; $('load').classList.remove('off'); await nextFrame(); await nextFrame(); if(graphicsError)return; try { await work(); if(graphicsError)return; renderer.getContext().finish(); last = performance.now(); scaleT = last + 1500; S.ready = true; $('load').classList.add('off'); } catch (e) { console.error(e); fail('Не получилось: ' + e.message); } }
$('hour').addEventListener('input', (e) => { hour = +e.target.value; view.setHour(hour); hourUI(); }); $('hour').addEventListener('change', () => store.set('hour', hour));
$('dayMinutes').value=dayMinutes; $('dayMinutes').addEventListener('change',e=>{dayMinutes=+e.target.value;store.set('dayMinutes',dayMinutes);});
function clockUI() { $('clock').textContent = clock ? 'Остановить время суток' : 'Пустить время суток'; } clockUI(); $('clock').addEventListener('click', () => { clock = !clock; store.set('clock', clock ? 1 : 0); clockUI(); });
$('sky').addEventListener('change', (e) => { view.weather.set(e.target.value); store.set('weather', e.target.value); });
function hourUI() { if (document.activeElement !== $('hour')) $('hour').value = hour; const m = Math.floor(hour * 60 + 0.01); $('hourV').textContent = `${m / 60 | 0}:${String(m % 60).padStart(2, '0')}`; }
if(recovery || N===512)$('qual').add(new Option('Мини','512'),0);
$('qual').value = N; $('qual').addEventListener('change', async (e) => {
  const n = +e.target.value;
  if (!S.ready || S.switching || n === N) { e.target.value = N; return; }
  S.switching = true; resetInput(); const walk = { x: me.x, y: 0, z: me.z }; let rebuilding = false;
  $('msg').textContent = 'Сохраняю остров'; $('load').classList.remove('off');
  try {
    while (saving) await nextFrame();
    // Не создаём новый остров, если GPU не смог прочитать старый. Сначала сохраняем исходную сетку.
    const d = await captureIsland(sim), moved = resample(d, n);
    if (!guest()) { await saveIsland(d, slot()); if (d.life) store.set('life', JSON.stringify(d.life)); }
    N = n; store.set('n3', n); rebuilding = true;
    await newIsland(d.seed, { ...moved, changed: true });
    sim.edited = true; doSave();
    if (!life) { Object.assign(me, walk); me.look = undefined; }
  } catch (x) {
    console.error(x); if (rebuilding) fail('Не получилось сменить точность: ' + x.message);
    else { e.target.value = N; $('load').classList.add('off'); tip('Не удалось сохранить остров. Точность не изменена'); }
  } finally { S.switching = false; }
});
const groups = [
  ['Дом', ['bar','deck','panel','door','fire']],
  ['Укрепления', ['earthwall','logwall','rockwall','wall']],
  ['Плот', ['rail','oar','sail','anchor']],
  ['Снег и лёд', ['icewall','snowwall','snowroof']],
  ['Шахта', ['post','ladder','torch']]
];
const partButtons = new Map([...$('handBuild').querySelectorAll('button')].map(b => [b.dataset.part,b]));
function fillCatalog() {
  const frag = document.createDocumentFragment();
  for (const [title, kinds] of groups) {
    const row = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = title;
    row.append(heading);
    for (const k of kinds) {
      const source = partButtons.get(k);
      if (source.hidden) continue;
      const btn = document.createElement('button');
      btn.dataset.kind = k;
      btn.setAttribute('aria-pressed', String(S.buildKind === k));
      const mat = SNOWY[k] ? matOf(k) : k === 'earthwall' ? 'soil' : k === 'rockwall' ? 'stone' : 'wood';
      const label = {soil:'Грунт', wood:'Доски', stone:'Камень', ice:'Лёд', snow:'Снег'}[mat];
      const have = (mat === 'wood' ? sim.wood : sim.stock[mat]) || 0, cost = PRICE[k]();
      const stock = document.createElement('small');
      if (k === 'wall' && sim.L > MAX_HAND_CELL) stock.textContent = 'Повысь точность воды';
      else stock.textContent = cost ? label + ' ' + have + ' / ' + cost : 'Бесплатно';
      btn.classList.toggle('poor', have < cost);
      btn.append(source.firstChild.textContent, stock);
      row.append(btn);
    }
    if (row.children.length > 1) frag.append(row);
  }
  $('partGroups').replaceChildren(frag);
}
function choosePart(b) {
  if (!b || b.hidden) return;
  if (catalog.open) catalog.close();
  S.buildKind = b.dataset.part;
  stopHand(); handUI();
  b.scrollIntoView({block:'nearest',inline:'nearest'});
  b.blur();
}
$('allParts').onclick = () => {
  resetInput(); stopHand(); document.exitPointerLock?.();
  fillCatalog(); catalog.showModal();
  catalog.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
};
$('closeCatalog').onclick = () => catalog.close();
$('partGroups').onclick = e => choosePart(partButtons.get(e.target.closest('button')?.dataset.kind));
for (const b of partButtons.values()) b.onclick = () => choosePart(b);
$('take').addEventListener('pointerdown', (e) => { e.preventDefault(); take(); });
document.querySelectorAll('#handTools button').forEach(b=>b.addEventListener('click',()=>{selectHand(b.dataset.hand);b.blur();}));
$('act').addEventListener('pointerdown', (e) => { e.preventDefault(); $('act').setPointerCapture(e.pointerId); use(true); }); for (const t of ['pointerup', 'pointercancel','lostpointercapture']) $('act').addEventListener(t, () => use(false));
$('jump').addEventListener('pointerdown', (e) => { e.preventDefault(); if($('menu').hidden&&$('pack').hidden)me.jump = true; });
$('ride').addEventListener('pointerdown', (e) => { e.preventDefault(); if(!$('menu').hidden||!$('pack').hidden)return; sound.start(); games.toggle(); });
const full = () => document.fullscreenElement; $('full').hidden = !document.fullscreenEnabled; $('full').addEventListener('click', () => { (full() ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); }); document.addEventListener('fullscreenchange', () => { $('full').textContent = full() ? 'Выйти из полного экрана' : 'Во весь экран'; });
// ползунок отпускает клавиатуру, иначе стрелки крутят его, а не камеру
document.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('change', () => r.blur()));
const helpUI = () => { $('help').textContent = mode === 'survival' ? 'Ешь красные ягоды с кустов, пей из рек и озёр, грейся у костра. Руками ломай ветки с деревьев и отбивай осколки от камней: в рюкзаке из них выйдут топор, лопата, кирка и удочка. Лопатой набирают грунт. Его можно высыпать или потратить на земляную стену. Киркой копают шахты и ходы: ставь крепь, иначе свод рухнет. Доски: сруби дерево, раздели ствол и расколи бревно. Рыбу жарь на костре. В доме с крышей и закрытой дверью тепло. Пока открыто меню, голод и холод ждут.' + (touch ? '' : ' WASD: идти, Shift: бежать, 1–6: руки, топор, лопата, кирка, стройка, удочка, E: взять, съесть, попить, открыть дверь, R: рюкзак.') : touch ? 'Один палец крутит камеру, два двигают и приближают.\nИнструменты и режим игры лежат в «Креативе» справа вверху: выбери один, и палец начнёт работать. Нажми на него ещё раз, чтобы убрать.' : 'Левая кнопка: инструмент. Правая: крутить камеру. Колесо: ближе и дальше. WASD: двигаться. Пешком: 1–6 руки, топор, лопата, кирка, стройка, удочка; левая кнопка бьёт и бросает, E берёт и кладёт бревно или камень и открывает дверь. Креатив: 1–8, [ и ]: размер. F: пешком, Z: отменить.'; };
setTool(0);

if (boot()) {
  window.game = { tickMeteor, get meteor(){return meteor;}, caves, town, herds, floats, wild, volcano, wakeVolcano, slideGround, boltNear, get year() { return year; }, changeSeason, dryStart, games, startSlide, slideNow: () => slide, startMud, mudNow: () => mud, shedTree, press, strike, angler, plan, getWalls, pack, get life() { return life; }, startOmen, get omen() { return omen; }, take,  setMode, live, S, doSave, orb, me, tick, setWalk, setTool, selectHand, get sim() { return sim; }, get view() { return view; }, get island() { return island; }, aim };
  const start = async () => {
    if (!mode) { mode = await pickMode(); store.set('mode', mode); } modeUI();
    // Браузер не даёт хранилище (инкогнито, запрет сайта): играем без записи, а не отказываем в запуске
    const saved = guest() ? null : await loadIsland(recovery ? null : N, slot()).catch((e) => { console.warn('Остров не прочитан', e); noStore = true; return null; });
    N=recoveryGrid(N,saved,recovery);
    $('qual').value=N;
    if (noStore) setTimeout(() => tip('Браузер не даёт прочитать сохранение. Играть можно, но остров не запишется', 9000), 4000);
    if (mode !== 'survival' && !saved?.life && saved?.changed === false && (saved.gen !== GEN || saved.moved)) return newIsland(saved.seed);
    if (saved) return newIsland(saved.seed, saved);
    return newIsland(+(params.get('seed') || firstSeed()));
  };
  start().then(() => { if (!graphicsError && !params.has('still')) requestAnimationFrame(frame); }, (e) => { console.error(e); fail('Не получилось запустить игру: ' + e.message); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
