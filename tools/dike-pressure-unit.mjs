// Запуск: node tools/dike-pressure-unit.mjs
import assert from 'node:assert/strict';
import { load, strainPiece, pieces } from '../js/dike.js';
import { makeHydroMaps } from '../js/hydro.js';

const dam = () => ({kind:'dam', mat:'log', crest:9, a:{x:-126,z:0}, b:{x:126,z:0}});
const sample = (d, vx=0, vz=0, g=0) => ({g,d,vx,vz});
const dry = sample(0), w = dam();
const parallel = sample(4,14), hit = sample(4,0,14);
assert.equal(load(w,parallel,dry),4);
assert.equal(load(w,sample(4,0,-14),dry),4);
assert.ok(load(w,hit,dry)>12);
assert.equal(load(w,hit,sample(4,0,-14)),0);
assert.equal(load(w,dry,sample(4,0,-14)),load(w,hit,dry));
assert.equal(load(w,sample(4),sample(0,0,0,8)),0);
assert.equal(load(w,sample(1,0,0,6),dry),1);
assert.equal(load(w,sample(15),sample(12)),0);
// Диагональ и изменение порядка концов не меняют физику.
const slope = {...w,b:{x:0,z:126}};
assert.equal(load(slope,sample(4,10,10),dry),4);
const reversed = {...slope,a:slope.b,b:slope.a};
assert.equal(load(slope,hit,dry),load(reversed,dry,hit));
const before = makeHydroMaps([w],1024).walls.size;
for(let i=0;i<pieces(w);i++) {
  for(let j=0;j<300;j++) assert.equal(strainPiece(w,i,parallel,dry,.2),false);
}
assert.equal(makeHydroMaps([w],1024).walls.size,before);
for(let j=0;j<100;j++) strainPiece(w,14,sample(8),dry,.2);
assert.deepEqual(w.gone,[14]);
const after = makeHydroMaps([w],1024).walls.size;
assert.ok(after>0 && after<before);
console.log('OK: боковое течение, напор, подпор, склон, локальный пролом');
