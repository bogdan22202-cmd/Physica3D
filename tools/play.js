// Общая обвязка для проверок в браузере: сервер, Chromium и открытая игра без цикла кадров
const http = require('http'), fs = require('fs'), path = require('path');
let pw; try { pw = require('playwright'); } catch { pw = require(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright'); }
const root = path.join(__dirname, '..'), types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
exports.open = async (query, view = { width: 640, height: 360 }, o = {}) => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }); await new Promise((r) => srv.listen(0, r));
  const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), c = await b.newContext({ viewport: view, ...o }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errs.push(m.text().slice(0, 1500)));
  await p.goto(`http://localhost:${srv.address().port}/?still&seed=7&${query}`); await p.waitForFunction('window.game && game.S.ready', null, { timeout: 200000 }).catch((e) => errs.push(e.message));
  // шаги игры с ожиданием ответов видеокарты
  await p.evaluate(() => { window.go = async (n, dt = 0.05) => { for (let i = 0; i < n; i++) { game.tick(dt); await new Promise((r) => setTimeout(r, 0)); } }; }).catch(() => {});
  return { p, errs, shot: (name) => p.evaluate(() => { game.tick(0.001); return document.getElementById('c').toDataURL('image/jpeg', 0.85); }).then((u) => fs.writeFileSync(name, Buffer.from(u.split(',')[1], 'base64'))), close: async () => { await b.close(); srv.close(); } };
};
