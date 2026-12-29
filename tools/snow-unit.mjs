// Проверка: снежки, комья и снеговик, снег с крыш, санки, коньки. node tools/snow-unit.mjs
import assert from 'node:assert/strict';
import {Shots,newBall,stepBall,seat,above,tower,shoveBalls,slideRoof,roofSnow,stepSlab,newSled,stepSled,skate,GROWN,WILD} from '../js/snowplay.js';
import {copyManual} from '../js/manual.js';
const flat={ground:()=>0,snow:()=>.4,ice:()=>null,water:()=>false,eat(){},blocks:()=>null};
{ // снежок летит по дуге, попадает в стену, дерево и землю
  const wall={kind:'panel',ax:'x',x:0,y:0,z:-6},S=new Shots(),got=[];const W={ground:()=>0,trees:()=>[],parts:[wall],balls:[]};
  S.toss({x:0,y:1.6,z:0},{x:0,y:0,z:-1});for(let i=0;i<60;i++)S.step(.02,W,(e,b,o)=>got.push([e,o]));assert.equal(got.length,1);assert.equal(got[0][0],'part');assert.equal(S.splats.length,1);assert(Math.abs(S.splats[0].z+5.92)<.05,'лепёшка на стене '+S.splats[0].z);S.fade([],[],0);assert.equal(S.splats.length,0);
  S.toss({x:0,y:1.6,z:0},{x:0,y:0,z:1});for(let i=0;i<150;i++)S.step(.02,W,e=>got.push([e]));assert.equal(got[1][0],'ground');assert(S.list.length===0);
  S.toss({x:0,y:1.6,z:0},{x:1,y:.1,z:0});for(let i=0;i<60;i++)S.step(.02,{...W,trees:()=>[{x:8,z:0,y:0,s:1}]},e=>got.push([e]));assert.equal(got[2][0],'tree');
}
{ // ком растёт от толкания и останавливается, предел размера есть
  const b=newBall(0,.3,-.6),L=[b],me={x:0,y:0,z:0};b.id='b1';let was=b.r;for(let i=0;i<900;i++){me.z-=2*.03;shoveBalls(L,me,.03);stepBall(b,.03,flat,L);assert(b.r>=was);was=b.r;}
  assert(b.r>.5&&b.r<=GROWN+.02,'вырос до '+b.r);assert(Math.abs(Math.hypot(...b.q)-1)<1e-6);for(let i=0;i<400;i++)stepBall(b,.03,flat,L);assert.equal(b.state,'rest');console.log('  ком вырос до',b.r.toFixed(2),'м');
}
{ // с горы катится сам, растёт и разбивается о дерево
  const hill={...flat,ground:(x)=>-.5*x};const b=newBall(0,.2,0,.3);b.id='b1';b.vx=1;b.state='move';let hit=null,top=0;
  for(let i=0;i<900&&!b.dead;i++){stepBall(b,.03,{...hill,blocks:b=>b.x>110-b.r?{x:110,z:b.z+.01,r:.2,kind:'tree'}:null},[b],(e,o,k,B)=>{if(e==='burst')hit=B;});top=Math.max(top,Math.hypot(b.vx,b.vz));}
  assert(b.dead&&hit?.kind==='tree');assert(top>7&&b.r>.6&&b.r<=WILD+.05,'скорость '+top+' размер '+b.r);
}
{ // снеговик: три кома стоят друг на друге, снизу убрали, верх падает
  const a=newBall(0,.46,0,.5),b=newBall(1,.3,0,.36),c=newBall(2,.2,0,.25),L=[a,b,c];[a.id,b.id,c.id]=['b1','b2','b3'];
  assert.equal(seat(a,[a,b],b),null,'большой на маленький не ставим');for(const q of [b,c]){const s=seat(q,L.filter(o=>o===a||o===b),{x:a.x,z:a.z});assert(s);Object.assign(q,{x:s.x,y:s.y,z:s.z,on:s.on.id});}
  assert.equal(tower(a,L).length,3);assert.equal(above(b,L),c);for(let i=0;i<60;i++)for(const q of L)stepBall(q,.03,flat,L);assert(c.y>b.y&&b.y>a.y&&c.state==='rest');
  const me={x:-.6,y:0,z:0};shoveBalls(L,me,.03);assert(Math.hypot(a.vx,a.vz)===0&&me.x<-.79,'снеговика телом не сдвинуть');const M=copyManual({balls:L});assert.equal(M.balls.length,3);assert.notEqual(M.balls[0].q,a.q);
  L.splice(0,1);for(let i=0;i<120;i++)for(const q of L)stepBall(q,.03,flat,L);assert(b.y<.6&&!b.on);
}
{ // крыша: пласт съезжает, второй раз нечему, под навесом снега нет
  const p={kind:'deck',x:0,y:2.5,z:0,g:0},q={kind:'deck',x:2,y:2.5,z:0,g:0},P=[p,q];const L=slideRoof(p,P,1,{x:9,z:0});assert.equal(L.length,9);assert(L[0].nx!==1,'к соседней крыше не едет');assert.equal(slideRoof(p,P,1,{x:0,z:5}).length,0);
  let n=0;for(let i=0;i<200;i++)for(const s of L)if(!s.dead)stepSlab(s,.02,()=>0,e=>{if(e==='land')n++;});assert.equal(n,9);assert(L.every(s=>Math.max(Math.abs(s.x),Math.abs(s.z))>1.05),'падают за краем');
  assert.equal(roofSnow({kind:'deck',x:0,y:.3,z:0,g:0},[],1),0);assert.equal(roofSnow(q,[q,{kind:'deck',x:2,y:5,z:0}],1),0);
}
{ // санки: с горы разгоняются, на ровном встают, поперёк не едут, трамплин подбрасывает
  const run=(top,t,f=0,s=newSled(0,top(0,0),0,-Math.PI/2),rub=.035)=>{let air=0;for(let i=0;i<t/.03;i++){stepSled(s,.03,f,0,top,rub);if(s.air)air+=.03;assert(Number.isFinite(s.x+s.y+s.z));}s.t=air;return s;};
  const a=run(x=>-.3*x,8);assert(a.v>12&&a.x>40&&Math.abs(a.z)<.5,'разгон '+a.v);const b=run(()=>0,3,1);assert(b.v>1.5&&b.v<4);run(()=>0,14,0,b);assert(b.v<.05,'встали');
  const c=newSled(0,0,0,0);run(x=>-.3*x,2,0,c);assert(Math.abs(c.x)<a.x*.3,'поперёк склона держат');const d=run(x=>x<30?-.35*x:-10.5+(x<34?(x-30)*.35:-6),7);assert(d.t>.25,'прыжок '+d.t);
}
{ // коньки: разгон, накат, занос переводится в поворот
  const v={x:0,z:0};for(let i=0;i<200;i++)skate(v,0,1,false,.03);const top=-v.z;assert(top>8&&top<11,'скорость '+top);for(let i=0;i<60;i++)skate(v,0,0,false,.03);assert(-v.z>top*.7,'накат');
  for(let i=0;i<60;i++)skate(v,.02*i,0,false,.03);const yaw=Math.atan2(-v.x,-v.z);assert(yaw>.7,'повернул '+yaw);for(let i=0;i<60;i++)skate(v,1.2,-1,false,.03);assert(Math.hypot(v.x,v.z)<3);
}
console.log('снежные игры: всё сходится');
