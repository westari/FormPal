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
  console.log('bodyMap sizes', await p.evaluate(() => [window.__athltData.bodyMap.front.length, window.__athltData.bodyMap.back.length]));
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
  await tapAt(`() => document.querySelector('#dc-root a[style*="padding: 18px 18px 14px"]')`);
  await p.waitForTimeout(1500);
  const { profile } = await cdp.send('Profiler.stop');
  const self = {}; const byId = {}; profile.nodes.forEach(n => byId[n.id] = n);
  const dt = profile.timeDeltas; profile.samples.forEach((id, i) => { const n = byId[id]; const k = n.callFrame.functionName + ':' + n.callFrame.lineNumber; self[k] = (self[k] || 0) + (dt[i] || 0); });
  console.log(Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + ' ' + (v / 1000).toFixed(0) + 'ms').join('\n'));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
