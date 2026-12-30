// Разлом льда: граф без пересечений, куски без потерь площади, неповторимость, зависимость от удара.
import assert from 'node:assert/strict';
import {Sheet,strikeIce,rng,measure,inside} from '../js/fracture.js';
import {Winter,hitPower,pieceSize,MAX_FLOES,MAX_CHIPS} from '../js/winter.js';

const crossed=g=>{
  const E=[...g.edges],t=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  for(let i=0;i<E.length;i++)for(let j=0;j<i;j++){
    const p=E[i],q=E[j];if([q.a,q.b].includes(p.a)||[q.a,q.b].includes(p.b))continue;
    if(t(p.a,p.b,q.a)*t(p.a,p.b,q.b)<-1e-12&&t(q.a,q.b,p.a)*t(q.a,q.b,p.b)<-1e-12)return true;
  }
  return false;
};
const run=(w,seconds)=>{const ev=[];for(let i=0;i<seconds*60;i++){w.stress(1/60,(e,p)=>ev.push(e));w.update(1/60);}return ev;};
const shapes=new Set();let floes=0;
for(let s=1;s<=80;s++){
  // Далеко от начала координат, как на настоящем озере.
  const w=new Winter(null,s*7919),X=2311.7,Z=-918.3;
  for(let k=0;k<3;k++){w.load(X,Z,50,.11,0,0,0,false,false,0,true,s*.37);run(w,.5);}
  assert(!crossed(w.sheet),'трещины пересеклись');
  assert(w.open(X,Z)||w.holes.length,'после трёх ударов нет пролома');
  assert(w.holes.length>0&&w.pieces.length>0);
  shapes.add(w.holes.map(h=>h.area.toFixed(4)).join());
  for(const p of w.pieces){
    assert(Math.abs(measure(p.shape).area-p.area)<1e-9&&Math.abs(p.mass-p.area*(917*p.h+185*p.powder))<1e-6);
    const sum=p.faces.reduce((n,f)=>n+measure(f.map(i=>p.shape[i])).area,0);
    assert(Math.abs(sum-p.area)<.02*p.area+1e-4,'льдина закрыта не полностью');
  }
  // Льдину можно расколоть, площадь при этом почти не меняется (мелочь уходит в крошку).
  const big=w.pieces.reduce((a,b)=>b.area>a.area?b:a),n=w.pieces.length,before=w.pieces.reduce((n,p)=>n+p.area,0);
  let hits=0;while(w.pieces.includes(big)&&hits<6){w.chop(big,big.x,big.z,s,.24,.6);hits++;}
  const after=w.pieces.reduce((n,p)=>n+p.area,0);
  if(!w.pieces.includes(big))floes++;
  assert(after<=before+1e-6&&after>before-.25);
  run(w,3);
  assert(w.pieces.every(p=>[p.x,p.z,p.y,p.yaw,p.tx,p.tz].every(Number.isFinite)&&Math.abs(p.y-50)<.2));
  assert(w.pieces.length<=MAX_FLOES&&w.chips.length<=MAX_CHIPS);
  const back=new Winter(JSON.parse(JSON.stringify(w.save())));
  assert.equal(back.pieces.length,w.pieces.length);assert.equal(back.sheet.edges.size,w.sheet.edges.size);
  assert(w.holes.every(h=>{const m=measure(h.poly);return w.open(m.x,m.z)===back.open(m.x,m.z);}));
}
assert.equal(shapes.size,80,'разломы повторяются');
assert(floes>=76,'льдины почти не колются: '+floes);
// Чем тяжелее и быстрее предмет и чем короче касание, тем сильнее удар; толстый лёд крепче и ломается крупнее.
assert(hitPower(300,4,.11,2.5)>hitPower(300,2,.11,2.5)&&hitPower(300,4,.11,2.5)>hitPower(60,4,.11,2.5));
assert(hitPower(300,4,.11,0)>hitPower(300,4,.11,2.5)&&hitPower(300,4,.11,0)>hitPower(300,4,.2,0));
assert(pieceSize(.2)>pieceSize(.08));
// Бревно ломает лёд вдоль себя: пролом вытянут по бревну.
let along=0,across=0;
for(let s=1;s<=40;s++){
  const w=new Winter(null,s*31);w.drop({ax:-1.3,az:0,bx:1.3,bz:0,mass:300,v:4.4,r:.25},4,.11);run(w,1.5);
  for(const e of w.sheet.edges){const dx=Math.abs(e.a.x-e.b.x),dz=Math.abs(e.a.z-e.b.z),x=(e.a.x+e.b.x)/2,z=(e.a.z+e.b.z)/2;if(Math.abs(x)<1.2&&Math.abs(z)<.4){along+=dx;across+=dz;}}
}
// Лёгкий предмет только царапает.
{const w=new Winter(null,3);w.drop({ax:0,az:0,bx:.3,bz:0,mass:3,v:1.5},4,.15);run(w,1);assert.equal(w.holes.length,0);}
// Три удара по сторонам треугольника соединяются в кусок, даже если центр никто не трогал.
let cut=0;
for(let s=1;s<=30;s++){
  const w=new Winter(null,s*17);
  for(let k=0;k<2;k++)for(let i=0;i<6;i++){const a=i*Math.PI/3,x=.6*Math.cos(a),z=.6*Math.sin(a);if(!w.open(x,z))w.load(x,z,4,.11,0,0,0,false,false,0,true,a+Math.PI/2);run(w,.45);}
  if(w.open(0,0))cut++;
}
assert(cut>=26,'обрубленный кусок не отделяется: '+cut);
// Трещины не выходят на берег: видеокарта сообщила, что справа земля.
for(let s=1;s<=20;s++){
  const w=new Winter(null,s*5);w.drop({ax:0,az:0,bx:0,bz:0,mass:300,v:5},12,.1);
  const p=w.probe(new Float32Array(32));p.samples=new Float32Array(160);
  for(let i=0;i<8;i++)for(let j=0;j<5;j++){const x=p.span*(j+1)/5*Math.cos(i*Math.PI/4);p.samples.set(x>1?[12.5,0,0,0]:[10,2,0,0],4*(i*5+j));}
  run(w,1);assert([...w.sheet.nodes].every(n=>n.x<2.6),'трещина ушла на берег');
}
// Полынья в быстрой воде: льдина разгоняется медленно.
{const w=new Winter(null,9);w.drop({ax:0,az:0,bx:0,bz:0,mass:300,v:4},4,.12,.8,0);run(w,1);const p=w.pieces.reduce((a,b)=>b.area>a.area?b:a);p.dx=p.dz=p.spin=0;run(w,2);assert(Math.hypot(p.dx,p.dz)<.12,'льдина плывёт слишком быстро');}
console.log('OK: 80 разных разломов, раскалывание льдин, вырубленный контур',cut+'/30, берег, вес, сохранение. Вдоль бревна',(along/across).toFixed(2));
