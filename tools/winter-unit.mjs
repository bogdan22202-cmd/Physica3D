import assert from 'node:assert/strict';
import {Winter,ice,snow,material} from '../js/winter.js';
import {WinterView} from '../js/winter-view.js';
import {Sound} from '../js/sound.js';
import * as T from '../lib/three.min.js';

assert.equal(snow(1,1,0,0),0);
assert.equal(snow(1,1,5,.1),0);
assert(snow(6,0,5,0)>.8);
assert.equal(ice(0,0,0,3,0),0);
assert.equal(ice(0,0,4,1,2),0);
assert(ice(0,0,4,1,0)>ice(0,0,4,1,1));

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
const axe=()=>w.load(0,199,4,.105,.1,.1,0,false,false,0,true);
assert.equal(axe(),'iceCrack');
assert.equal(axe(),'shatter');
assert.equal(axe(),'');
assert.equal(w.pieces.length,12);
const data=JSON.parse(JSON.stringify(w.save()));
const restored=new Winter(data);
assert.equal(restored.site(0,199).damage,1);
assert(!restored.site(3,199));
assert(restored.packed(0,199));
const u={},camera={x:0,z:199};
const renderer=new WinterView({u,add:(s,m)=>m},()=>new T.RawShaderMaterial());
w.active=true;
w.update(1.5);
renderer.update(w,u,camera,true);
assert.equal(renderer.mesh.geometry.drawRange.count,12*48);
assert(renderer.mesh.geometry.attributes.position.array.every(Number.isFinite));
assert(renderer.data.some(v=>v>0));
assert(w.pieces.every(p=>Math.abs(p.y-4)<.15));
w.active=false;
renderer.update(w,u,camera,true);
assert(!renderer.mesh.visible&&u.uFreeze.value===0);
w.update(13);
assert.equal(w.pieces.length,0);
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
