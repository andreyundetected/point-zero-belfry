const { chromium } = require('playwright'); const { createServer } = require('vite');
(async () => {
  const srv = await createServer({ server: { port: 5170, host: '127.0.0.1' }, logLevel: 'error' }); await srv.listen();
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: 1280, height: 640 } });
  await p.addInitScript(() => { try { localStorage.setItem('okno.lang', 'ru'); localStorage.setItem('okno.settings', JSON.stringify({ quality: 'low', sens: 1, volume: 0.7, fov: 70, hints: true })); } catch (e) {} });
  await p.goto('http://127.0.0.1:5170/?noprologue=1&at=-5,-0.6,8,4.2&y=1.0&t=09:00'); await p.waitForFunction('window.done', null, { timeout: 300000 }); await p.waitForTimeout(8000);
  const r = await p.evaluate(() => ({ shadow: window.renderer.shadowMap.enabled, people: window.game.npcs.maxPeople, w: window.renderer.domElement.width })); console.log(JSON.stringify(r));
  await p.screenshot({ path: process.argv[2] }); await b.close(); await srv.close();
})();
