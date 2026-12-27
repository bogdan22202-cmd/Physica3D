// Остров создаётся в отдельном потоке: пока процессор считает рельеф, видеокарта собирает программы
import { generateIsland } from './island.js';
onmessage = (e) => { const o = generateIsland(e.data.N, e.data.seed, e.data.ver); postMessage(o, [o.data.buffer, o.veg.buffer, o.shore.data.buffer, o.soil.buffer]); };
