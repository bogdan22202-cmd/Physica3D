import assert from 'node:assert/strict';
import {Winter,ice,snow,material,mudUnderfoot,MAX_CHIPS} from '../js/winter.js';
import {WinterView} from '../js/winter-view.js';
import {Sound} from '../js/sound.js';
import * as T from '../lib/three.min.js';

assert.equal(snow(1,1,0,0),0);
assert.equal(snow(1,1,5,.1),0);
assert(snow(6,0,5,0)>.8);
assert.equal(ice(0,0,0,3,0),0);
assert.equal(ice(0,0,4,1,3),0);
assert.equal(ice(0,0,1.2,1.5,0),0); // прибой у берега: дно ниже моря
assert(ice(0,0,4,1,0)>ice(0,0,4,1,1));

// Плёнка воды, мокрый наст и затопление. На сухой стороне глубина
// из соседней клетки реки не должна срезать сугроб целиком.
const dry=snow(6,0,5,0),slush=snow(6,0,5,.05);
assert.equal(snow(6,0,5,.015),dry);
assert(slush>0&&slush<dry);
assert.equal(snow(6,0,5,.2,.1),dry);
assert.equal(snow(6,0,5,1,.6),0);
const field=Array.from({length:4096},(_,i)=>snow(i%64,Math.floor(i/64),5,0));
assert(Math.min(...field)>.04 && Math.min(...field)<.15);
assert(Math.max(...field)>1.25 && Math.max(...field)<1.56);
assert(ice(0,0,4,.09,0)<=.09);
assert(ice(0,0,4,.3,2.25)>.025);
assert.equal(ice(0,0,4,.07,0),0);

function fracture(fps,h,run=false,carry=false,impact=0){
  const w=new Winter();
  for(let i=1;i<=fps*10;i++){
    if(w.load(0,0,2,h,.15,0,1/fps,run,carry,i===1?impact:0)==='shatter')return i/fps;
  }
  return Infinity;
}
const slow=fracture(60,.08);
assert(Number.isFinite(slow));
assert(Math.abs(slow-fracture(30,.08))<=.034);
assert(Math.abs(slow-fracture(144,.08))<=.017);
assert(fracture(60,.08,true)<slow);
assert(fracture(60,.08,false,true)<slow);
assert(fracture(60,.08,false,false,3)<slow);
assert.equal(fracture(60,.22,true,true),Infinity);
const w=new Winter();
for(let i=0;i<200;i++)w.stamp(0,i,0);
assert.equal(w.tracks.length,180);
assert(w.packed(0,199)&&!w.packed(0,1));
const axe=()=>w.load(0,199,4,.105,.1,.1,0,false,false,0,true,.4);
const play=(w,s)=>{for(let i=0;i<s*60;i++){w.stress(1/60,()=>{});w.update(1/60);}};
assert.equal(axe(),'iceCrack');play(w,.6);
assert.equal(axe(),'shatter');play(w,.9);
assert(w.pieces.length>0&&w.holes.length>=w.pieces.length&&w.chips.length<=MAX_CHIPS);
const data=JSON.parse(JSON.stringify(w.save()));
const restored=new Winter(data);
assert.equal(restored.pieces.length,w.pieces.length);
assert(restored.packed(0,199));
assert.equal(new Winter({sites:[{x:5,z:5,r:1.35,damage:1}]}).holes.length>0,true); // прежнее сохранение
const u={},camera={x:0,z:199};
const renderer=new WinterView({u,add:(s,m)=>m},()=>new T.RawShaderMaterial());
restored.active=true;
renderer.update(restored,u,camera,true);
assert.equal(restored.save().ice.floes.length,w.pieces.length);
w.active=true;
renderer.update(w,u,camera,true);
const count=[...w.pieces,...w.chips].reduce((n,p)=>n+6*p.faces.length+12*p.shape.length,0);
assert.equal(renderer.mesh.geometry.drawRange.count,count);
assert(count<=renderer.mesh.geometry.attributes.position.count);
assert(renderer.lines.geometry.instanceCount>=w.sheet.edges.size);
assert(renderer.data.some(v=>v>0));
assert(renderer.mesh.geometry.attributes.position.array.every(Number.isFinite));
assert(w.pieces.every(p=>Math.abs(p.y-4)<.15));
w.active=false;
renderer.update(w,u,camera,true);
assert(!renderer.mesh.visible&&u.uFreeze.value===0);
play(w,70);
assert.equal(w.chips.length,0);
assert(w.pieces.length>0&&w.pieces.every(p=>Math.hypot(p.dx,p.dz)<.05));
// Камень, уровень воды под льдинами, вес человека и таяние.
{
  const w=new Winter(null,3);
  const run=(n,deep,lift=0)=>{for(let i=0;i<n;i++){const p=w.probe({set(){}});if(p){const a=new Float32Array(160);for(let k=0;k<40;k++)a.set([4+lift-deep,deep,0,0],k*4);p.samples=a;}w.stress(1/60,()=>{});w.update(1/60);}};
  w.boulder(1,0,0,1,3,1.2);run(60,3);
  assert.equal(w.holes.length,0); // глубоко: камень проходит подо льдом
  for(let k=1;k<5;k++){w.boulder(2,20+1.6*k,0,1,3,1.2);run(30,.8);}
  run(120,.8);
  assert(w.holes.length>2&&w.open(26.4,0));
  run(360,1.3,.5);
  assert(w.pieces.every(p=>Math.abs(p.level-4.5)<.03&&Math.abs(p.y-4.5)<.15)); // вода поднялась вместе с льдинами
  const f=w.pieces.reduce((a,b)=>b.area>a.area?b:a);f.h=200/(83*f.area);
  const x=f.x+f.r*.2;assert(w.stand(f,x,f.z,80));
  for(let i=0;i<90;i++){w.stand(f,x,f.z,80);w.stress(1/60,()=>{});w.update(1/60);}
  assert(f.tx>.002&&w.top(f,x,f.z)<w.top(f,f.x-f.r*.2,f.z));
  assert(!w.stand(f,x,f.z,300));
  w.thaw();assert(!w.pieces.length&&!w.open(26.4,0)&&!w.sheet.edges.size);
}
const a=new Float32Array(44);
assert.equal(material(a,true),'wood');
assert.equal(material(a,false),'rock');
a[35]=1;assert.equal(material(a,false),'earth');
a[33]=.75;assert.equal(material(a,false),'sand');
a[34]=.7;assert.equal(material(a,false),'gravel');
a[36]=.8;assert.equal(material(a,false),'grass');
a[1]=.2;assert.equal(material(a,false),'splash');
const snd=new Sound(true),events=[];
snd.hit=(...args)=>events.push(args);
snd.step('snow',.7);
assert(events.length===2&&events[1][2]>0);
console.log('OK: снег, следы, сохранение, лёд, топор, осколки, материалы. Пролом 8 см за',slow,'с, с бревном за',fracture(60,.08,false,true),'с.');

// Груз в руках, в полёте и над водой не оставляет след. При касании
// остаётся колея, которая переживает сохранение и не растёт в покое.
import {stepStone,fromRock} from '../js/stones.js';
import {bootprint,TRAIL} from '../js/snow-look.js';
{
  const w=new Winter(undefined,7), ground={g:5,d:0,vx:0,vz:0};
  const rock=fromRock({x:1,z:0,s:.28,sx:1,sy:1,sz:1,r:0},'a',8);
  rock.state='carried';
  stepStone(rock,.02,ground,{winter:w});
  rock.state='move';rock.vx=1;
  stepStone(rock,.02,ground,{winter:w});
  assert.equal(w.tracks.length,0);
  for(let i=0;i<200;i++)stepStone(rock,.02,ground,{winter:w});
  assert(w.tracks.some(t=>t.kind==='stone'&&t.x!==t.bx));
  const count=w.tracks.length;
  for(let i=0;i<50;i++)stepStone(rock,.02,ground,{winter:w});
  assert.equal(w.tracks.length,count);
  const tree={state:'fallen',x:-2,z:2,y:5,angle:Math.PI/2,yaw:0,length:4,radius:.24};
  w.trunkMark(tree,Array(3).fill({...ground,d:1}));
  w.trunkMark({...tree,state:'carried'},Array(3).fill(ground));
  w.trunkMark({...tree,state:'log',y:12},Array(3).fill(ground));
  assert.equal(w.tracks.length,count);
  w.trunkMark(tree,Array(3).fill(ground));
  assert(w.tracks.some(t=>t.kind==='trunk'));
  w.stamp(0,0,0);w.stamp(0,-1,0,true);
  const copy=new Winter(w.save()), {size,span,flat}=TRAIL;
  assert(copy.packed(-1,2)&&!copy.packed(-1,3));
  const pixels=new Uint8Array(size*size).fill(flat);
  for(const mark of copy.tracks)bootprint(pixels,mark,{x:0,y:0});
  const at=(x,z)=>pixels[Math.floor(size/2+z*size/span)*size+Math.floor(size/2+x*size/span)];
  assert(at(-1,2)>flat&&at(-1,3)===flat&&at(-1,2.31)<flat);
  assert(at(.115,-1.06)>at(-.115,-.06)&&at(-.115,-.06)>flat);
}

// Фронт воды проходит по одной точке. Даже на тонком снегу валик расти не должен.
for(let x=-10;x<=10;x++)for(let z=-10;z<=10;z++)for(const depth of [.08,.2,.7,1.6]){
  let last=snow(x,z,7,0,0);
  for(let i=1;i<=80;i++){
    const wet=i/80,now=snow(x,z,7,depth*wet,wet);
    assert(now<=last+1e-9,'Набегающая вода подняла снег');
    last=now;
  }
}
assert(ice(0,0,7,.27,3.1)>.04,'У берега сохраняется лёд');
assert.equal(ice(0,0,7,1.2,3.1),0,'Середина быстрой реки открыта');
assert.equal(ice(0,0,7,.27,4.3),0,'Порог не замерзает');
for(let k=0;k<100;k++){
  const d=.08+k*.01;
  assert(ice(k,-k,5,d,2.85)<=d);
  assert.equal(ice(k,-k,.5,.8,2.85),0);
}

// Снегопад заносит следы и поднимает сугробы, без снега они оседают медленно.
{
  const w=new Winter();w.stamp(0,0,0,false);
  assert.equal(w.filled(w.tracks[0]),0,'Свежий след не засыпан');
  const before=w.snowAt(3,4,7,0,0);
  for(let i=0;i<120;i++)w.snowfall(1,1,1);
  assert(w.filled(w.tracks[0])>.3&&w.filled(w.tracks[0])<1);
  const size=TRAIL.size,center={x:0,y:0},deep=(left)=>{const d=new Uint8Array(size*size).fill(TRAIL.flat);bootprint(d,w.tracks[0],center,left);return d.reduce((a,b)=>Math.max(a,b),0);};
  assert(deep(1)>deep(.4)&&deep(.4)>TRAIL.flat&&deep(0)===TRAIL.flat,'Под снегом след мельче');
  assert(w.snowAt(3,4,7,0,0)>before,'Метель намела снег');
  const copy=new Winter(JSON.parse(JSON.stringify(w.save())));
  assert(Math.abs(copy.pile-w.pile)<.01&&Math.abs(copy.fall-w.fall)<.01,'Снег сохраняется');
  for(let i=0;i<60;i++)w.snowfall(1,1,1);
  assert.equal(w.tracks.length,0,'Засыпанный след исчезает');
  const top=w.pile;w.snowfall(100,0,0);assert(w.pile<top&&w.pile>0);
}

const deposit=new Float32Array(44);
deposit[37]=.14; deposit[38]=-1;
const clay=mudUnderfoot(deposit,false,0,0);
assert.equal(material(deposit,false),'splash');
assert.equal(material(deposit,true),'wood');
assert.equal(mudUnderfoot(deposit,true,0,0).drag,0);
assert.equal(mudUnderfoot(deposit,false,.5,0).drag,0);
assert.equal(mudUnderfoot(deposit,false,0,.5).drag,0);
deposit[38]=1;
assert.equal(material(deposit,false),'sand');
assert(clay.drag>mudUnderfoot(deposit,false,0,0).drag);
assert(clay.sink>mudUnderfoot(deposit,false,0,0).sink);
assert.equal(mudUnderfoot(deposit,true,0,0).sink,0);
