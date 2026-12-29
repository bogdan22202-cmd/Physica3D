// Проверка: полынья замерзает и вскрывается, сосульки, удары камней на льду, ледяные детали. node tools/ice-unit.mjs
import assert from 'node:assert/strict';
import {Winter} from '../js/winter.js';
import {Icicles,hangers,aimIcicle} from '../js/icicles.js';
import {stepStone,radius} from '../js/stones.js';
import {icy,iceCost,partCost} from '../js/build.js';
import {iceShape} from '../js/ice-build.js';
const lake=[50,1.5,0],cut=()=>{const w=new Winter(undefined,5);w.active=true;w.cold=1;w.temp=-7;w.strike({x:0,z:0,y:51.5,h:.17,vx:0,vz:0,power:2.4,size:1.6,dir:.4,deepen:1});for(let i=0;i<90;i++){w.stress(.05,()=>{});w.update(.05);}return w;};
const at=(w,x=0,z=0)=>w.iceAt(x,z,51.5,1.5,0);
{
  const w=cut();assert(w.holes.length>0,'пролом есть');const h=w.holes.find(h=>h.area>.3),x=(h.x0+h.x1)/2,z=(h.z0+h.z1)/2,full=at(w,x+30,z);assert(w.gap(x,z)&&w.open(x,z));
  // Барахтаемся: не схватывается
  w.stir(x,z);for(let i=0;i<10;i++)w.refreeze(1);assert.equal(h.young,0);
  let last=0,t=0;while(w.holes.includes(h)&&t<400){w.refreeze(1);t++;assert(h.young>=last-1e-9);last=h.young;if(t===100){assert(!w.open(x,z)&&w.gap(x,z));assert(at(w,x,z)<full*.95);}}
  assert(t>150&&t<300,'замёрзла за '+t+' с');assert(!w.gap(x,z));
  for(const e of w.sheet.edges)if(e.l!==e.r)assert(w.holes.length,'кромка без полыньи');
  // Заново ломается на том же месте
  w.strike({x,z,y:51.5,h:.17,vx:0,vz:0,power:2.4,size:1.6,dir:1,deepen:1});for(let i=0;i<90;i++){w.stress(.05,()=>{});w.update(.001);}assert(w.holes.length&&w.sunk(x,z,(a,b)=>w.gap(a,b)),'снова пролом');
  console.log('  полынья закрылась за',t,'с');
}
{ // сохранение помнит корку; тонкая корка человека не держит, тёплый воздух её съедает
  const w=cut();for(let i=0;i<30;i++)w.refreeze(1);const v=new Winter(JSON.parse(JSON.stringify(w.save())));assert(Math.abs(v.holes[0].young-w.holes[0].young)<.01);
  const h=w.holes.find(h=>h.area>.3),x=(h.x0+h.x1)/2,z=(h.z0+h.z1)/2,ice=at(w,x,z);let e='',t=0;while(e!=='shatter'&&t<20){e=w.load(x,z,51.5,ice,0,0,.05,false,false,0);t+=.05;}assert(t<20&&w.open(x,z),'корка проломилась');assert(w.chips.length>5);
  const u=cut();for(let i=0;i<60;i++)u.refreeze(1);u.temp=6;const was=u.holes[0].young;for(let i=0;i<20;i++)u.refreeze(1);assert(u.holes[0].young<was);
}
{ // сосульки
  const p={kind:'deck',x:0,z:0,y:3,g:.5},I=new Icicles(),L=hangers(p,[p],1);assert(L.length>12);assert.equal(hangers({...p,g:2.5},[p],1).length,0);
  const h=L[0],o={x:h.x,y:h.y-h.len/2,z:h.z+2},hit=aimIcicle([p],1,o,{x:0,y:0,z:-1},3.6);assert(hit&&hit.p===p);
  const n=I.knock(p,[p],1,h);assert.equal(I.drops.length,n);assert.equal(hangers(p,[p],1).length,0);let land=0;for(let i=0;i<200;i++)I.step(.02,()=>.5,e=>{if(e==='land')land++;});assert.equal(land,n);assert.equal(I.drops.length,0);
  for(let i=0;i<300;i++)I.grow([p],1,-7);assert.equal(p.bare,0);assert.equal(hangers(p,[p],1).length,L.length);
}
{ // кёрлинг: импульс сохраняется, лежачий камень уезжает, на льду остаются царапины
  const w=new Winter(undefined,3);w.active=true;w.cold=1;const s={g:50,d:1.5,vx:0,vz:0,gx:0,gz:0},S=(x,vx)=>({x,z:0,y:51.5+.3,vx,vy:0,vz:0,s:.35,sx:1,sy:.8,sz:1,r:0,w:0,k:0,m:0,state:vx?'move':'rest',q:s}),a=S(0,4),b=S(4,0),L=[a,b];let best=0,knock=0;
  for(let i=0;i<400;i++)for(const c of L)stepStone(c,.02,s,{stones:L,winter:w,on:(e)=>{if(e==='hit')knock++;}}),best=Math.max(best,b.vx);
  assert(best>1.8&&knock>0,'удар передан '+best);assert(b.x>6&&Math.abs(a.x-b.x)>radius(a)*1.8);assert(w.sheet.hair.some(h=>h[5]<0),'царапины');console.log('  второй камень уехал на',(b.x-4).toFixed(1),'м');
}
{
  const p={kind:'panel',mat:'ice',x:0,y:0,z:0,ax:'x'};assert(icy(p)&&iceCost(p)===3&&partCost(p)===0);const g=iceShape([p],[],{x:0,z:5});assert(g.P.length>600&&g.P.every(Number.isFinite)&&g.N.length===g.P.length&&g.Q.length/4===g.P.length/3);
}
console.log('OK: полынья, корка, сосульки, камни на льду, ледяная стена.');
