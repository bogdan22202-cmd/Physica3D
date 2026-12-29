import assert from 'node:assert/strict';
import {Relief,CELL,SPAN,MAX_CELLS,toHalf} from '../js/relief.js';
import {Winter} from '../js/winter.js';
// Половинная точность, которую понимает видеокарта.
for(const [v,h] of [[0,0],[1,0x3c00],[-2,0xc000],[.5,0x3800]])assert.equal(toHalf(v),h);
const r=new Relief();
// Выкопанное и насыпанное одинаковым мазком даёт ноль.
const a=r.add(3,4,1.4,-.5);assert(a<-.5&&r.at(3,4)<-.45&&r.at(6,4)===0);
const b=r.add(3,4,1.4,.5);assert(Math.abs(a+b)<1e-9&&Math.abs(r.at(3,4))<1e-9);
r.put(9,9,NaN);assert.equal(r.get(9,9),0,'Нечисло не попадает в карту');
// Снег не выкопать глубже, чем он лежит.
r.add(0,0,1,-5,(x,z,v)=>Math.max(-.7,v));assert(Math.abs(r.at(0,0)+.7)<1e-9);
// Метель: горка с подветренной стороны выше, растёт понемногу и не выше предела.
const d=new Relief(),wall=[{x:0,z:0,r:.6,h:1.5}];
d.drift(wall,1,0,.02);const first=d.at(1.6,0);for(let i=0;i<200;i++)d.drift(wall,1,0,.02);
assert(first>0&&first<.03&&d.at(1.6,0)>.6&&d.at(1.6,0)<1.1);assert(d.at(1.6,0)>d.at(-1.6,0)&&d.at(1.6,0)>d.at(0,2.5));
const room=new Relief();room.drift(wall,1,0,.5,()=>true);assert.equal(room.cells.size,0,'В комнату снег не наметает');
// Сохранение и карта для видеокарты.
const copy=new Relief(JSON.parse(JSON.stringify(d.save())));assert(Math.abs(copy.at(1.6,0)-d.at(1.6,0))<.01);
const out=new Uint16Array(SPAN*SPAN);d.fill(out,-32,-32);assert.equal(out[64*SPAN+64+4],toHalf(d.get(4,0)));
d.settle(.5);assert(d.at(1.6,0)<.6);
const big=new Relief();for(let i=0;i<200;i++)for(let j=0;j<200;j++)big.put(i,j,1);assert(big.cells.size<=MAX_CELLS);
// Снег на земле, на деревьях, в сохранении.
const w=new Winter(),y=w.snowAt(5,5,8,0);w.relief.add(5,5,1.5,.6);assert(Math.abs(w.snowAt(5,5,8,0)-y-.6)<.02);assert.equal(w.snowAt(5,5,8,2),0,'В глубокой воде снега нет');assert.equal(w.snowAt(5,5,-1,0),0);
assert.equal(w.laden('t'),1);assert(w.shake('t',0,0,.5)===.5&&w.laden('t')===.5&&w.shake('t',0,0,1)===.5&&w.laden('t')===0);
for(let i=0;i<120;i++)w.snowfall(1,1,1);assert.equal(w.laden('t'),1,'Снегопад снова засыпал дерево');
const back=new Winter(JSON.parse(JSON.stringify(w.save())));assert(Math.abs(back.snowAt(5,5,8,0)-w.snowAt(5,5,8,0))<.02);
console.log('OK: рельеф снега, метель, снег на деревьях. Клетка',CELL,'м');
