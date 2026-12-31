import assert from 'node:assert/strict';
import {Winter} from '../js/winter.js';
import {Avalanche,route,pick} from '../js/avalanche.js';
import {partCost,snowCost,partBox,wear,partBack} from '../js/build.js';
import {findRooms} from '../js/house.js';
const run=(w,s,t,fall=0)=>{for(let i=0;i<s;i++){w.climate(1,t);w.snowfall(1,fall,.5);}};
// Оттепель: снег сходит за минуты, мороз и снегопад возвращают его медленнее.
const w=new Winter(null,5),full=w.snowAt(3,3,20,0),other=w.snowAt(9,9,20,0);w.relief.add(3,3,2,1);
run(w,60,6);const mid=w.melt;assert(mid>.15&&mid<.4,'melt '+mid);assert(w.snowAt(9,9,20,0)<w.snowAt(3,3,20,0));assert(w.icicle>.7);
run(w,300,6);assert(w.melt===1&&w.snowAt(9,9,20,0)===0&&w.cold===0&&w.icicle<.35);assert(w.relief.at(3,3)<.4);
run(w,60,-8,1);assert(w.melt>.6&&w.melt<.9&&w.cold>0,"снег ложится не разом");run(w,300,-8,1);assert(w.melt===0&&w.snowAt(9,9,20,0)>=.9*other&&w.snowAt(3,3,20,0)>=full*.9);
const back=new Winter(JSON.parse(JSON.stringify(w.save())));assert.equal(back.melt,w.melt);
// Льдины не исчезают разом: тают после целого льда.
const f=new Winter(null,5),wait=(n)=>{for(let i=0;i<n;i++)f.update(.05);};
// Снежная кладка: комья вместо досок, комната держит, вода её размывает раньше дерева.
const wall={kind:'panel',mat:'snow',x:0,z:0,y:0,ax:'x',base:true},plank={...wall,mat:undefined};
assert(partCost(wall)===0&&snowCost(wall)===4&&partCost(plank)===3&&snowCost(plank)===0&&partBack(wall)===0);
assert(partBox(wall).hi.z>partBox(plank).hi.z);
const S=[[0,-1,'x'],[0,1,'x'],[-1,0,'z'],[1,0,'z']].map(([x,z,ax])=>({...wall,x,z,ax})),R=findRooms([...S,{kind:'deck',mat:'snow',x:0,z:0,y:2.28}]);
assert.equal(R.length,1);assert(R[0].roof);
const wet={g:0,d:1,vx:0,vz:0};let t=0;while(!wear(wall,wet,1)&&t<999)t++;assert(t>30&&t<200,'t '+t);for(let i=0;i<t;i++)assert(!wear(plank,wet,1));
// Лавина: склон 40° и ровное дно. Идёт вниз, разгоняется, останавливается, весь снег ложится.
const ground=(x,z)=>x<0?120:x<140?120-x*.8:8+Math.max(0,.0*(x-140));
const way=route(ground,5,0);assert(way.at(-1).x>140&&way.at(-1).y<=8.01);
let seed=1;const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
const best=pick(ground,{x:190,z:0},rnd);assert(best&&best.path[0].y>30);assert.equal(pick(()=>20,{x:0,z:0},rnd),null,'На ровном лавин нет');
const a=new Avalanche(ground,{x:5,z:0},rnd);let laid=0,top=0,low=0,time=0;
while(a.live&&time<60){a.step(.05,(p,m)=>{laid+=m;if(p.x>120)low+=m;});top=Math.max(top,a.speed);time+=.05;}
assert(top>14&&top<40,'v '+top);assert(time<50,'t '+time);assert(Math.abs(laid-a.lanes.length)<.6+a.lanes.length*.1,'laid '+laid);assert(low/laid>.6,'low '+low/laid);
const b=new Avalanche(ground,{x:5,z:0},rnd);b.step(3);assert(b.hit(b.lanes[5].x,0)&&!b.hit(-200,0));
console.log('OK: оттепель, снежная кладка, лавина. Скорость до',top.toFixed(0),'м/с, путь',time.toFixed(0),'с');
