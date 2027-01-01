import assert from 'node:assert/strict';
import { updateRooms, flood, bottom } from '../js/house.js';
import { Bank } from '../js/bank.js';

const edge = (ax, x, z) => ({ kind:'panel', ax, x, z, y:0, g:0 });
const perimeter = [edge('z',0,1), edge('z',4,1),
  ...[1,3].flatMap(x => [edge('x',x,0), edge('x',x,2)])];
const partition = edge('z',2,1);
const split = [...perimeter, partition];
const volume = rooms => rooms.reduce((sum, r) => sum + r.area * Math.max(0, (r.level ?? bottom(r)) - bottom(r)), 0);

// Снести перегородку до первой пробы соседнего помещения и вернуть обратно.
const rooms = updateRooms([], split);
assert.equal(rooms.length, 2);
rooms[0].level = 1;
const joined = updateRooms(rooms, perimeter);
assert.equal(joined.length, 1);
assert.equal(volume(joined), 4);
assert.equal(volume(updateRooms(joined, split)), 4);
assert(updateRooms(joined, perimeter.slice(1)).some(r => r.breach && !r.roof));

// Через порог не может вытечь больше воды, чем есть над полом.
const door = { ...partition, kind:'door', open:true };
const room = (floor, level) => ({ area:1, floor, level, walls:[door], doors:[door], top:4, roof:true });
for (const reverse of [false,true]) {
  const high = room(2,2.1), low = room(0,0);
  flood(reverse ? [low,high] : [high,low], 0.3);
  assert(low.depth > 0 && low.depth + high.depth <= 0.100001);
  assert(high.level >= high.floor);
}

// Лёд уже напряжён, хотя подреза и переноса снега ещё нет.
const bank = new Bank();
bank.cells.set(0, { lost:0, load:0, cut:0, stress:0.8, age:1 });
assert.equal(new Bank(bank.save()).sample(0,0,'stress'), 0.8);
console.log('OK: пролом, перегородка, порог, нагрузка на береговой лёд');
