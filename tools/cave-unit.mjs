// Пещеры: рытьё, сетка, вода, свет, обвал, крепь, сохранение и природные ходы
import assert from 'node:assert/strict';
import { Cave, bite, grow } from '../js/cave.js';
const flat = () => 20, dry = { outside: () => ({ h: 20, d: 0 }), table: () => -99, soft: () => false, give() {} };
const tunnel = (c, x0, x1, y = 10, r = 1.05, z = 0.5) => { for (let x = x0; x <= x1; x += 0.5) c.hall(x, y, z, r); };
// Ход: внутри воздух, снаружи порода, пол ровный
let c = new Cave(); tunnel(c, 0, 12); assert(c.sd(6, 11, 0.5) > 0.5 && c.sd(6, 11, 4) < 0 && c.sd(6, 8, 0.5) < 0); const s = c.at(6.2, 11, 0.5); assert(Math.abs(s.f - 10) < 0.1 && s.c - s.f > 1.9 && s.c - s.f < 2.5);
// Сетка замкнутая: у каждого ребра два треугольника, нормали смотрят в воздух
{ const edge = new Map(); let tri = 0; const id = (P, i) => [0, 1, 2].map((k) => Math.round(P[i * 3 + k] * 1e3)).join();
  for (const K of c.dirty) { const m = c.mesh(K); if (!m) continue; for (let i = 0; i < m.I.length; i += 3) { tri++; const t = [m.I[i], m.I[i + 1], m.I[i + 2]], q = t.map((v) => [m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]]), u = q[1].map((v, k) => v - q[0][k]), w = q[2].map((v, k) => v - q[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const N = [0, 1, 2].map((k) => m.N[t[0] * 3 + k]); c.bad = (c.bad || 0) + (n[0] * N[0] + n[1] * N[1] + n[2] * N[2] < -1e-9); for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = id(m.P, t[a]), B = id(m.P, t[b]), e = A < B ? A + '|' + B : B + '|' + A; edge.set(e, (edge.get(e) || 0) + 1); } } }
  const open = [...edge.values()].filter((v) => v % 2).length; assert(tri > 400); assert.equal(open, 0, 'дыры в сетке: ' + open); assert(c.bad < tri * 0.02, `вывернутых ${c.bad} из ${tri}`); }
// Вода стекает вниз и сохраняется
c = new Cave(); tunnel(c, 0, 8, 10); tunnel(c, 8, 16, 8.6); c.build(8, 0, 60, flat); const a = c.at(1.5, 11, 0.5); a.w = 1.5; let v0 = c.volume(); for (let i = 0; i < 2400; i++) c.water(0.05, { ...dry }); const lost = v0 - c.volume(); assert(lost >= 0 && lost < 0.1, 'пропало ' + lost); assert(c.at(12.5, 9.5, 0.5).w > 0.03 && c.at(1.5, 11, 0.5).w < 0.06);
// Сообщающиеся сосуды: сифон из двух шахт выравнивает уровень
c = new Cave(); tunnel(c, 0, 10, 4); for (const x of [0.5, 10.5]) for (let y = 5; y < 21; y += 0.5) c.ball(x, y, 0.5, 1); c.build(5, 0, 60, flat); let gave = 0; const lake = { ...dry, outside: (x) => ({ h: 20, d: x < 5 ? 1 : 0 }), give: (x, z, v) => { gave += v; } }; for (let i = 0; i < 3000; i++) c.water(0.05, lake);
{ const L = c.level(c.at(0.5, 10, 0.5)), Rr = c.level(c.at(10.5, 10, 0.5)); assert(Rr > 19, 'правая шахта ' + Rr); assert(L >= Rr - 0.4); assert(gave < 0); }
// Свет: у входа светло, в глубине темно
c = new Cave(); tunnel(c, 0, 40, 10); const hill = (x) => x < 3 ? 10 : 30; c.build(20, 0, 80, hill); assert(c.skyAt(2, 11, 0.5) > 0.7 && c.skyAt(38, 11, 0.5) < 0.1); c.props.push({ kind: 'torch', x: 30, y: 11.5, z: 0.5 }); c.light(); assert(c.near(28, 11, 0.5).glow > 0.6 && c.near(10, 11, 0.5).glow === 0);
// Обвал: узкий ход в земле стоит, широкий зал рушится, с крепью стоит, в камне стоит
const room = (w, prop) => { const c = new Cave(); for (let x = 0; x <= w; x += 0.7) for (let z = 0; z <= w; z += 0.7) c.hall(x, 10, z, 1.05); if (prop) for (let x = 1; x < w; x += 2) for (let z = 1; z < w; z += 2) c.props.push({ kind: 'post', x, z, y0: 10, y1: 12.1 }); return c; };
const lasts = (c, soft) => { let n = 0; for (let i = 0; i < 160; i++) { if (c.builtRev !== c.rev) c.build(3, 3, 60, () => 60); const e = c.strain(0.5, () => soft, () => 0.5); if (e?.fall) { c.fall(e.fall); n++; } } return n; };
c = new Cave(); tunnel(c, 0, 20); assert.equal(lasts(c, true), 0); const fell = lasts(room(7), true); assert(fell > 0); assert.equal(lasts(room(7, true), true), 0); assert.equal(lasts(room(6), false), 0);
{ const d = room(7); let n = 0, late = 0; for (let i = 0; i < 1200; i++) { if (d.builtRev !== d.rev) d.build(3, 3, 60, () => 60); const e = d.strain(0.5, () => true, () => 0.5); if (e?.fall) { d.fall(e.fall); n++; if (i > 900) late++; } } assert(n < 90 && late < 12, `обвал не затихает: ${n}, ${late}`); }
// Кирка: десяток ударов дают ход, в который пролезает человек
c = new Cave(); let x = 0; for (let i = 0; i < 14; i++) { const o = { x, y: 11.7, z: 0.5 }, d = { x: 1, y: 0, z: 0 }, p = c.ray(o, d, 3, () => i ? 30 : 11) || { x: x + 1, y: 11.7, z: 0.5 }; bite(c, o, d, 10, p, true, false); x = Math.max(x, p.x - 0.8); } assert(x > 3, 'прошли ' + x); { const q = c.at(3.5, 11, 0.5); assert(q && q.c - q.f > 1.85 && Math.abs(q.f - 10) < 0.15); }
// Сохранение и отмена
c = room(5, true); c.build(3, 3, 60, flat); c.at(2.5, 11, 2.5).w = 0.7; const d = new Cave(structuredClone(c.save())); assert.equal(d.chunks.size, c.chunks.size); assert.equal(d.sd(2.2, 11, 2.2), c.sd(2.2, 11, 2.2)); assert(Math.abs(d.at(2.5, 11, 2.5).w - 0.7) < 1e-5); assert.equal(d.props.length, c.props.length);
const was = c.sd(2, 14, 2), keep = c.snap(); c.ball(2, 14, 2, 1.5); assert(c.sd(2, 14, 2) > was); c.restore(keep); assert.equal(c.sd(2, 14, 2), was);
// Отрицательные координаты и подземелье ниже моря
c = new Cave(); c.hall(-1500.3, -9, -900.7, 1.1); assert(new Cave(c.save()).at(-1500.3, -8, -900.7)); assert(c.sd(-1500.3, -8, -900.7) > 0);
// Природные пещеры: нашлись, не близко друг к другу, одинаковые при том же числе, потолок не выходит наружу дальше входа
const H = (x, z) => { const u = x - 600 * Math.round(x / 600), v = z - 600 * Math.round(z / 600); return 75 * Math.exp(-(u * u + v * v) / 14000) + 4; }, env = { ground: H, soil: () => 0.5, dry: () => true, free: () => true, half: 900 }; c = new Cave(); const n = grow(c, 7, env, 4), t0 = performance.now(), c2 = new Cave(); grow(c2, 7, env, 4); const ms = performance.now() - t0; assert(n >= 2, 'пещер ' + n); assert.deepEqual(c.sites, c2.sites);
for (const q of c.sites) { let top = 0, all = 0; for (const L of c.cols.values()) for (const s of L) if (Math.hypot(s.x - q.x, s.z - q.z) < 130) { all++; if (s.c > H(s.x, s.z)) { top++; assert(Math.hypot(s.x - q.x, s.z - q.z) < 14, 'дыра в горе вдали от входа'); } } assert(top > 2 && all > 60, `вход ${top}, ход ${all}`); }
console.log(`OK: пещер ${n}, кусков ${c.chunks.size}, запись ${(c.save().data.length / 1024).toFixed(0)} КБ, рост ${ms.toFixed(0)} мс, обвал ${fell} кусков`);
// Натуральный свод без подкопа. Быстрое течение или вес над тонкой кровлей делают его уязвимым.
for (const cause of ['dry', 'wash', 'load', 'supported', 'deep']) {
  const roomC = room(7, cause === 'supported');
  roomC.cut.clear();
  roomC.build(3, 3, 60, () => cause === 'deep' ? 30 : 13);
  for (const s of roomC.spans) { s.w = 0.6; s.vx = cause === 'wash' ? 3 : 0; }
  let fall = false;
  for (let i = 0; i < 20; i++) {
    const q = roomC.strain(0.5, () => false, () => 0.5, () => ({span: 4, load: ['dry','wash'].includes(cause) ? 0 : 1}));
    if (q?.fall) { fall = true; break; }
  }
  assert.equal(fall, cause === 'wash' || cause === 'load', cause);
}
{
  const d = new Cave(); tunnel(d, 0, 12); d.build(5, 0, 30, x => x < 2 ? 10.4 : 20);
  const end = d.at(10.5, 11, 0.5);
  assert(end.vent > 0);
  for (const s of d.spans) if (s.i === 5) s.w = 3;
  d.ventilate(); assert.equal(end.vent, 0);
  d.props.push({kind:'torch',x:10.5,y:11,z:0.5});
  d.light(); assert.equal(end.glow, 1);
  end.w = 2; d.light(); assert.equal(end.glow, 0);
  end.w = 0.004; assert(Math.abs(new Cave(d.save()).volume() - d.volume()) < 1e-5);
}
console.log('OK: подмыв, нагрузка, крепь, вентиляция, свет, тонкий слой воды');

// Сухой устьевой столбик на склоне выше соседней отметки поверхности.
{
  const d = new Cave(); d.hall(0.5, 10, 0.5, 1.05); d.build(0, 0, 20, () => 9);
  let gave = 0;
  d.water(0.1, { ...dry, outside: () => ({h: 9, d: 0}), give: (x, z, v) => { gave += v; } });
  assert.equal(gave, 0); assert(d.spans.every(s => s.w === 0));
}
{
  const d = new Cave(); tunnel(d, 0, 8); d.build(0, 0, 20, flat);
  d.spans[0].w = 1; d.water(0.1, dry);
  const flow = d.links.map(l => l.q);
  assert(flow.some(q => q !== 0));
  d.build(1, 0, 20, flat);
  assert.deepEqual(d.links.map(l => l.q), flow, 'течение при сдвиге окна');
}
{
  const d = new Cave(); d.hall(0.5, 10, 0.5, 1.05); d.build(0.5, 0.5, 0.1, flat);
  const s = d.spans[0], full = s.c - s.f;
  const aquifer = { ...dry, table: () => s.c + 2 };
  for (const excess of [0.5, 0.05]) {
    const start = s.w = full + excess;
    d.water(0.1, aquifer);
    assert(excess > 0.2 ? s.w < start : s.w > start, 'направление фильтрации');
  }
}
{
  const d = room(7); d.build(3, 3, 60, flat);
  let calls = 0; const reach = d.reach.bind(d);
  d.reach = () => { calls++; reach(); };
  const check = () => d.strain(0.5, () => false, () => 0.5);
  for (let i = 0; i < 8; i++) check();
  assert.equal(calls, 1);
  d.props.push({kind:'post', x:3.5, z:3.5, y1:12.1}); d.propRev++;
  check(); assert.equal(calls, 2); assert.equal(d.at(3.5, 11, 3.5).arm, 0);
  d.build(3, 3, 60, flat); check(); assert.equal(calls, 3);
}
console.log('OK: сухой склон, течение, напор, пересчёт опор');

// Удар под углом, при котором раньше до второго скола нельзя было дотянуться.
{
  const test = new Cave(), eye = {x:0,y:21.72,z:0};
  const d = {x:0,y:-Math.sin(.94),z:-Math.cos(.94)};
  const p = test.ray(eye,d,3.4,flat);
  bite(test,eye,d,20,p,false,false,true);
  const next = test.ray(eye,d,3.4,flat);
  assert(next && next.t<3.4 && next.y<p.y-.18 && next.y>p.y-.9);
  assert(test.sd(p.x+.9,p.y-.1,p.z)<0);
}

// Трещины сухого свода остаются после сохранения, крепь останавливает разрушение.
{
  const d=room(4), soil=()=>true, sand=()=>({sand:true});
  d.build(2,2,30,()=>12.6);
  const q=d.strain(.5,soil,()=>.5,sand).warn;
  assert(q && q.crack>0);
  const copy=new Cave(d.save()), saved=copy.at(q.x,q.c-.1,q.z);
  assert(Math.abs(saved.crack-q.crack)<.001);
  copy.props.push({kind:'post',x:q.x,z:q.z,y0:q.f,y1:q.c});
  copy.build(2,2,30,()=>12.6);
  copy.strain(.5,soil,()=>.5,sand);
  assert(saved.crack<q.crack);
  let event;
  for(let n=0;n<30&&!event;n++)event=d.strain(.5,soil,()=>.5,sand)?.fall;
  assert(event);
  const f=d.fall(event,event.h);
  assert(f.v>0 && f.f>event.f);
}
// Два и более входа не могут взять больше воды, чем доступно на поверхности.
{
  const d=room(4);d.build(2,2,30,()=>11);
  const source={left:.25};let debit=0;
  const env={...dry,outside:()=>({h:11,d:1,source}),give:(x,z,v)=>{debit-=v;}};
  d.water(.025,env);
  assert(d.volume()>0 && d.volume()<.25);
  for(let n=0;n<10;n++)d.water(.1,env);
  assert.equal(source.left,0);
  assert(Math.abs(debit-.25)<1e-6);
  assert(d.volume()<=.250001);
}

// Одинаковый напор, разные породы под выработкой.
{
  const {soils}=await import('../js/geology.js');
  const seep=m=>{
    const d=room(2);d.build(1,1,20,flat);
    d.water(.1,{...dry,table:()=>14,seep:()=>m.seep});
    return d.volume();
  };
  assert(seep(soils[1])>10*seep(soils[2]));
}

// Корень натёка привязан к реальному своду, а после разрушения опоры исчезает.
{
  const {anchor}=await import('../js/cave-view.js');
  const d=new Cave();d.hall(0,10,0,1.4,3);
  const floor=anchor(d,0,9.84,0,1),roof=anchor(d,0,13.1,0,-1);
  assert(floor!=null && roof!=null);
  assert(Math.abs(d.sd(0,floor,0))<.01 && Math.abs(d.sd(0,roof,0))<.01);
  d.ball(0,roof,0,2);
  assert.equal(anchor(d,0,roof,0,-1),null);
}
// Контакты пластов меняют высоту независимо и сохраняют порядок.
{
  const {layerAt}=await import('../js/geology.js');
  const boundaries=new Set(),widths=new Set();
  for(let i=-20;i<=20;i++){
    let prev=0,clay=0;
    for(let cm=0;cm<300;cm++){
      const id=layerAt(i*.17,2,cm*.01,3,[.1,0,0,.2]).id;
      assert(id>=prev&&id<=3);
      if(id===2&&prev===0)boundaries.add(cm);
      if(id===2)clay++;
      prev=id;
    }
    assert(prev===3&&clay>0);widths.add(clay);
  }
  assert(widths.size>10&&boundaries.size>10);
}
