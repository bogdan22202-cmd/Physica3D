import assert from 'node:assert/strict';
import { Weather, MAX_CELLS } from '../js/weather.js';
// Дождь приходит к человеку, где бы он ни был, и кончается вместе с погодой
let seed = 1; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647; // повторяемый прогон
const run = (w, s) => { for (let i = 0; i < s * 20; i++) w.update(0.05); }, share = (w, s) => { let n = 0; for (let i = 0; i < s; i++) { run(w, 1); assert(w.cells.length <= MAX_CELLS); if (w.at(w.focus.x, w.focus.z) > 0.3) n++; } return n / s; };
for (const kind of ['rain', 'storm']) {
  let wet = 0, dry = 0; for (let k = 0; k < 40; k++) {
    const w = new Weather(kind); w.focus = { x: 0, z: 0 }; run(w, 60); wet += share(w, 240) / 40;
    w.focus = { x: -1500, z: 1400 }; run(w, 90); dry += share(w, 200) / 40; // ушёл далеко: туча приходит и туда
    w.set('clear'); run(w, 60); assert.equal(w.cells.length, 0); assert.equal(w.at(0, 0), 0); assert.equal(w.rain, 0);
  }
  console.log(kind, 'под дождём', wet.toFixed(2), 'после ухода', dry.toFixed(2)); assert(wet > 0.4 && dry > 0.4);
}
console.log('OK: тучи находят человека, дождь кончается.');
