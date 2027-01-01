// Человек под землёй без картинки: копает шахту и ход, ставит лестницу и крепь, выбирается, плывёт, тонет, возвращается из записи
import assert from 'node:assert/strict'; import { Cave } from '../js/cave.js'; import { caveWorld } from '../js/cave-world.js';
const me = { x: 0, y: 30, z: 0, vy: 0, yaw: 0, pitch: 0, mx: 0, my: 0, bob: 0 }, S = { walk: true, hand: 'pick' }, keys = new Set(), N = 64, L = 84, nop = () => {}, tips = [], took = { d: 0 };
const V = { held: { burst: nop }, dust: { emit: nop }, cam: { position: { set(x, y, z) { Object.assign(this, { x, y, z }); } }, rotation: { set: nop } } }; let life = null, lake = 0;
const sim = { N, L, ready: true, winter: {}, wood: 9, stock: { stick: 1, flint: 0 }, stale: nop, fellTree: nop, patch: (i, j, n, A) => { for (let k = 0; k < n * n; k++) { A[k * 4] = 30; A[k * 4 + 1] = lake; A[k * 4 + 3] = 1.5; } return Promise.resolve(true); }, sink: (q) => { for (const [, , m] of q) took.d += m; } };
const c = caveWorld({ me, S, keys, sound: { hit: nop, step: nop }, tip: (t) => tips.push(t), kick: nop, ground: () => 30, trees: () => [], base: nop, life: () => life, view: () => V, once: nop, ui: nop, stock: nop, changed: nop, count: () => 1, mark: nop, wear: nop, wet: () => false, held: () => 0, drop: nop, info: nop, enter: nop }); c.begin(sim);
const dir = () => { const p = Math.cos(me.pitch); return { x: -Math.sin(me.yaw) * p, y: Math.sin(me.pitch), z: -Math.cos(me.yaw) * p }; }, eye = () => ({ x: me.x, y: me.y + 1.72, z: me.z });
const act = (kind = 'pick', part = 'post') => { const a = c.aim(eye(), dir(), kind, part, true); if (a?.T) c.strike(a.T, eye(), dir()); return a; }, tick = async (n) => { for (let i = 0; i < n; i++) { if (!c.walk(1 / 30)) me.y = Math.max(me.y, 30); c.step(1 / 30); if (i % 10 === 0) await 0; } };
await tick(12); me.pitch = -1.45; for (let i = 0; i < 6; i++) { assert.equal(act().say, i ? 'Копать шахту вниз' : 'Сколоть верхний слой'); await tick(30); } assert(S.under && me.y < 25, `шахта: ${me.y}`); const bottom = me.y;
me.pitch = -0.05; for (let i = 0; i < 8; i++) { act(); me.my = -1; await tick(25); me.my = 0; } assert(me.z < -7, `ход вбок: ${me.z}`); assert(Math.abs(me.y - bottom) < 0.6, 'пол хода ровный'); assert(S.muff > 0.5, 'в ходе тихо'); assert(sim.stock.stone > 0, 'камень добыт');
const beforeDig = c.cave.rev; S.hand="dig"; assert(!act("dig")?.T); assert.equal(c.cave.rev,beforeDig); S.hand="pick";
const t = c.temp(-20); assert(t.t > 4, `под землёй не мороз: ${t.t}`);
me.pitch = -0.9; const post = act('wall', 'post'); assert.equal(c.cave.props.length, 1, post.say); const s = c.cave.props[0]; assert(s.y1 - s.y0 > 1.6 && s.y1 - s.y0 < 2.8);
const kept = c.save(); assert(kept.keys.length && kept.props.length === 1);
// обратно к шахте, лестница и наверх
me.yaw = Math.PI; me.pitch = -0.1; me.my = -1; await tick(70); me.my = 0; me.x = 0; me.z = 0.1; await tick(10); assert(c.cave.near(me.x, me.y + 1, me.z).open, 'под шахтой небо'); me.pitch = -0.2; const lad = act('wall', 'ladder'); assert.equal(c.cave.props.length, 2, lad.say); assert(c.cave.props[1].y1 > 30.4);
me.pitch = 0.3; me.my = -1; await tick(260); me.my = 0; assert(!S.under && me.y >= 29.9, `по лестнице наверх: ${me.y} ${me.z}`);
// запись и возвращение под землю
c.begin(sim, kept); await tick(12); me.x = 0; me.z = -6; me.y = 0; c.wake({ x: 0, y: bottom, z: -6 }); await tick(10); assert(S.under && me.y < 26, 'вернулся в ход'); assert.equal(c.cave.props.length, 1);
// вода сверху: озеро над шахтой стекает вниз, человек всплывает, а под водой кончается воздух
const was = took.d; lake = 1; life = { hp: 100, hurt(n, w) { this.hp -= n; this.why = w; }, land: nop }; await tick(900); assert(me.depth > 1.2, `ход затоплен: ${me.depth}`); await tick(1500); assert(life.hp < 100 && life.why === 'drown', `воздух кончился: ${life.hp}`); assert(took.d < was - 0.001, 'озеро отдало воду');
console.log('OK: шахта, ход, крепь, лестница, запись, вода');
// Контрольный снимок в момент, когда затопленный ход оставляет меньше 10 секунд воздуха.
c.begin(sim, kept); lake = 0; life.hp = 100; me.x = 0; me.z = -6; me.vy = 0;
c.wake({ x: 0, y: bottom, z: -6 }); await tick(10);
assert.equal(c.air, 30);
lake = 1; await tick(900);
const pos = { x: me.x, y: me.y, z: me.z, caveAir: c.air };
assert(c.air > 0 && c.air < 10, 'герой под водой');
const fuel = sim.stock.stick;
c.show(V, 0.1, null);
assert.equal(V.caveNow.hand, 0);
assert.equal(sim.stock.stick, fuel);
const volume = c.cave.volume(), record = c.save();
c.begin(sim, record); c.wake(pos);
assert.equal(c.air, pos.caveAir);
assert(Math.abs(c.cave.volume() - volume) < 0.00001);
console.log('Вода', volume, c.cave.volume(), 'воздух', pos.caveAir, c.air, 'ветки', fuel, sim.stock.stick);

// Запоздалое чтение поверхности предыдущего мира не должно запустить шаг нового.
{
  const originalPatch = sim.patch;
  const pending = [];
  sim.patch = () => new Promise(resolve => pending.push(resolve));
  c.begin(sim, kept); c.step(0.1);
  c.begin(sim, kept); c.step(0.1);
  assert.equal(pending.length, 2);
  pending[0](true); await Promise.resolve(); c.step(0.1);
  assert.equal(c.cave.spans.length, 0);
  pending[1](true); await Promise.resolve(); c.step(0.1);
  assert(c.cave.spans.length > 0);
  sim.patch = originalPatch;
}

// Открытая затопленная выемка не перекрывает небо и не даёт укрытия.
{
  c.begin(sim,kept);
  Object.assign(me,{x:0,y:29.8,z:0,vy:0});
  c.wake(me);
  await tick(12);
  const col=c.cave.near(0,29.8,0);
  assert(col?.open);
  col.w=30.9-col.f;
  Object.assign(me,{x:0,y:29.8,z:0,vy:0});
  c.walk(.01);
  c.show(V,.01,null);
  assert(me.depth>.15);
  assert(!S.info.includes('под землёй'));
  assert.equal(c.sheltered,false);
  assert.equal(V.deep,false);
  assert.equal(V.caveSub,null);
}
