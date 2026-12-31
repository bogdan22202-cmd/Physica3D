// Проверка: игра запускается, вода не взрывается, земля не теряется. Запуск: node tools/smoke.js
const http = require('http'), fs = require('fs'), path = require('path');
let pw; try { pw = require('playwright'); } catch { pw = require(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright'); }
const n = +(process.env.N || 512); // N=1024 проверяет штатную сетку, но идёт в несколько раз дольше
const root = path.join(__dirname, '..'), types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
(async () => {
  const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`http://localhost:${srv.address().port}/?still&n=${n}&warm=${process.env.WARM || 100}&seed=7&g=${process.env.G || 0}${process.env.MEGA ? '&mega' : ''}`); await p.waitForFunction('window.game && game.S.ready', null, { timeout: 120000 });
  const res = await p.evaluate(async () => {
    const s = game.sim, N = s.N, read = () => { const t = [...s.av, ...s.ag].find((x) => x.textures[0] === s.A), a = new Float32Array(N * N * 4); game.view.r.readRenderTargetPixels(t, 0, 0, N, N, a); let land = 0, bad = 0, river = 0, crest = 0; for (let i = 0; i < a.length; i += 4) { land += a[i] + a[i + 2]; if (!(Math.abs(a[i]) + a[i + 1] < 500) || a[i + 1] < 0) bad++; if (a[i] < 0) crest = Math.max(crest, a[i] + a[i + 1]); if (a[i] > 2 && a[i + 1] > 0.05) river++; } return { land, bad, river, crest }; };
    const a = read(); for (let i = 0; i < 100; i++) s.step(); game.tick(0.02); const b = read(); document.getElementById(location.search.includes('mega') ? 'mega' : 'tsu').click(); s.DT = 0.15; /* крупнее, чем в игре: иначе тест кончится раньше, чем волна дойдёт до берега */ const end = s.time + (s.tsu.hit - s.tsu.from) / s.tsu.speed + 75; let crest = 0; while (s.time < end) { s.step(40); crest = Math.max(crest, read().crest); await new Promise((r) => setTimeout(r, 0)); } game.tick(0.02); return [a, b, { ...read(), crest, hit: s.hitOn, toll: await s.toll() }]; // потом цунами
  });
  const [a, z, t] = res, drift = Math.max(Math.abs(z.land - a.land), Math.abs(t.land - a.land)) / n ** 2; if (z.bad || t.bad) errs.push('Сломанных клеток: ' + z.bad + ', при цунами ' + t.bad); if (drift > 0.002) errs.push('Земля теряется: ' + drift + ' м на клетку'); const top = process.env.MEGA ? 62 : 24; if (t.crest > top * 1.6 + 10) errs.push(`Водяной столб ${t.crest.toFixed()} м при волне ${top} м`); const least = process.env.MEGA ? 90 : 60; if (!t.hit || t.toll.area < least) errs.push(`Волна слабая: затоплено ${t.toll.area.toFixed()} га, нужно от ${least}`); if (z.river < 200 * (n / 1024) ** 2) errs.push('Реки пересохли: ' + z.river);
  console.log(errs.length ? errs.join('\n') : 'OK: ошибок нет', JSON.stringify(res)); await b.close(); srv.close(); process.exit(errs.length ? 1 : 0);
})();
