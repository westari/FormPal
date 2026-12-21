#!/usr/bin/env node
require('./lib/ts-node-loader.js')();
global.__DEV__ = false;
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const H = require('../lib/dcWebviewHelpers.ts');
const { dcLogicPatchJs, athltSetDataJs } = require('../lib/dcLogicPatch.ts');
const INJ = process.env.INJECT_FILE ? require(path.resolve(process.env.INJECT_FILE)) : require('../lib/progressInject.ts');
const { makeData } = require('./lib/progress-harness.js');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const OLD = !!process.env.INJECT_FILE;
// two different pictures so "filled" and "which one" can be told apart
const png = (c) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="90" height="120"><rect width="90" height="120" fill="${c}"/><circle cx="45" cy="45" r="20" fill="#fff"/></svg>`).toString('base64');

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const msgs = [];
  await p.exposeFunction('__post', (d) => { try { msgs.push(JSON.parse(d)); } catch {} });
  await p.addInitScript(() => { window.ReactNativeWebView = { postMessage: (d) => window.__post(d) }; });
  await p.addInitScript(H.DC_VIEWPORT_JS + H.DC_NO_ZOOM_JS + H.CONSOLE_FORWARD_JS + H.DC_SETTLE_JS + dcLogicPatchJs(INJ.PROGRESS_LOGIC_EXT) + INJ.PROGRESS_DOM_JS);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const data = makeData(); const now = Date.now(), DAY = 86400000;
  data.photos = [0, 1, 2, 3, 4, 5].map(i => ({ id: 'p' + i, ts: now - i * 9 * DAY, pose: ['front', 'side', 'back'][i % 3], thumb: png(['#c0392b', '#2980b9', '#27ae60'][i % 3]) }));
  data.insets = { top: 62, bottom: 34 };
  await p.goto(pathToFileURL(path.join(ROOT, 'assets', 'app screens', 'progress.html')).href, { waitUntil: 'commit' });
  const t0 = Date.now(); let pushed = false;
  while (!(await p.evaluate(() => document.documentElement.hasAttribute('data-pready')).catch(() => false)) && Date.now() - t0 < 25000) { if (!pushed && msgs.some(m => m.type === 'needData')) { pushed = true; await p.evaluate(athltSetDataJs(data)); } await p.waitForTimeout(50); }
  await p.waitForTimeout(900);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  // per-frame probe: from "now" until stop, one record per animation frame
  await p.evaluate(() => {
    window.__probe = (fn) => { window.__rows = []; window.__on = true; const t = performance.now(); (function loop() { if (!window.__on) return; try { window.__rows.push(Object.assign({ t: Math.round(performance.now() - t) }, fn())); } catch (e) { window.__rows.push({ t: -1, err: String(e) }); } requestAnimationFrame(loop); })(); };
    window.__stop = () => { window.__on = false; return window.__rows; };
  });
  const tapAt = async (finder) => {
    const pt = await p.evaluate(`(() => { const e = (${finder})(); e.scrollIntoView({ block: 'center' }); return 1; })()`);
    await p.waitForTimeout(250);
    const r = await p.evaluate(`(() => { const e = (${finder})(); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await p.touchscreen.tap(r.x, r.y);
  };
  // open muscle map: per-frame gaps
  await p.evaluate(() => { window.__gaps = []; let last = performance.now(); (function l() { const n = performance.now(); window.__gaps.push(Math.round(n - last)); last = n; if (window.__g) requestAnimationFrame(l); })(); window.__g = true; });
  await p.evaluate(() => { window.__g = false; });
  await p.evaluate(() => { window.__gaps = []; window.__g = true; let last = performance.now(); (function l() { const n = performance.now(); window.__gaps.push(Math.round(n - last)); last = n; if (window.__g) requestAnimationFrame(l); })(); });
  await p.evaluate(() => { window.__t0 = performance.now(); });
  await tapAt(`() => document.querySelector('#dc-root a[style*="padding: 18px 18px 14px"]')`);
  await p.waitForTimeout(1200);
  const gaps = await p.evaluate(() => { window.__g = false; return window.__gaps; });
  console.log('frame gaps ms (4x CPU):', gaps.join(','));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
