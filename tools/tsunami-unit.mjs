// Ход цунами: волна доходит, заканчивается вовремя, останавливается без скачка. Запуск: node tools/tsunami-unit.mjs
import assert from 'node:assert/strict';
import { plan, heightAt, calm, phase, report, GAP, DRAIN } from '../js/tsunami.js';
const seen = [];
for (const height of [8, 24, 62, 80]) for (const waves of [1, 2, 3]) for (const hit of [-1600, -2500]) {
  const w = plan({ hit, height, waves }), all = (w.fade1 - w.from) / w.speed, name = `${height} м, волн ${waves}, берег ${hit}`;
  assert(w.from < hit - 500, name + ': рождается далеко от берега'); assert(heightAt(w, hit) > height * 0.98, name + ': у берега в полную силу');
  const last = (waves - 1) * GAP; assert(heightAt(w, hit + last) > height * 0.98, name + ': последняя волна тоже доходит');
  assert(heightAt(w, w.fade1) < 1e-9, name + ': в конце моря не держит'); assert(all < 260, name + `: идёт ${all.toFixed()} с, это долго`); assert(Math.abs(w.flood - all - DRAIN) < 1e-6);
  const S = new Set(); for (w.pos = w.from; w.pos < w.fade1; w.pos += 5) S.add(phase(w)); assert.deepEqual([...S], ['draw', 'near', 'land', ...(waves > 1 ? ['next2'] : []), ...(waves > 2 ? ['next3'] : [])], name);
  seen.push(Math.round(all));
  for (const at of [w.from + 40, hit, w.fade0 + 300]) { const q = plan({ hit, height, waves }); q.pos = at; const was = heightAt(q, at); calm(q); assert(Math.abs(heightAt(q, at) - was) <= height * 0.011, name + ': остановка без скачка'); assert(heightAt(q, at + 150) < 1e-9); assert((q.fade1 - at) / q.speed < 13 || at > w.fade0); }
}
assert.match(report({ area: 120, top: 31, soil: 3.8e6, trees: 900, rocks: 40 }), /120 га.*31 м.*3,8 млн.*900.*40/); assert.match(report({ area: 0, top: 0, soil: 0 }), /не пострадала/);
console.log('OK: цунами длится от', Math.min(...seen), 'до', Math.max(...seen), 'секунд');
