// Остров создаётся в отдельном потоке: пока процессор считает рельеф, видеокарта собирает программы.
// Тем же путём ищутся места для природных пещер: { caves: {...} } возвращает готовую запись js/cave.js
import { generateIsland } from './island.js';
import { hollows } from './cave-grow.js';
onmessage = (e) => {
  if (e.data.caves) { const c = hollows(e.data.caves); return postMessage(c, [c.keys.buffer, c.data.buffer, c.water.buffer, c.cut.buffer]); }
  const o = generateIsland(e.data.N, e.data.seed, e.data.ver); postMessage(o, [o.data.buffer, o.veg.buffer, o.shore.data.buffer, o.soil.buffer]);
};
