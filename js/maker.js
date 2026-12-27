// Остров создаётся в отдельном потоке: пока процессор считает рельеф, видеокарта собирает программы
import { generateIsland } from './island.js';
onmessage = (e) => { const o = generateIsland(e.data.N, e.data.seed); postMessage(o, [o.data.buffer, o.veg.buffer, o.shore.data.buffer]); };
