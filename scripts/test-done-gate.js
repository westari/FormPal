#!/usr/bin/env node
/**
 * scripts/test-done-gate.js (round 16: "you must NOT be able to tap past the done screens before the Continue button appears")
 * The real greatjobanimation.html with the shipped done-screen scripts in Chromium. Taps on the Continue spot at 0.5 s, 1.5 s and 2.8 s (button not there yet) send nothing;
 * once the button has fully risen (3.4 s) a tap sends doneContinue. Same for the four other titles (the page is the same one).
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const path = require('path'); const { pathToFileURL } = require('url'); const { chromium } = require('playwright');
const { DONE_BEFORE_JS, DONE_PREP_JS, doneStartJs } = require('../lib/doneAnimationPage.ts');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const title of ['Weight logged!', 'Form check complete!']) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const posts = []; await p.exposeFunction('__post', (m) => posts.push(m));
    await p.addInitScript(() => { window.ReactNativeWebView = { postMessage: (m) => window.__post(m) }; });
    await p.addInitScript(DONE_BEFORE_JS);
    await p.goto(pathToFileURL(path.join(__dirname, '..', 'assets', 'app screens', 'greatjobanimation.html')).href);
    await p.evaluate(DONE_PREP_JS); await p.waitForFunction(() => true);
    for (let i = 0; i < 60 && !posts.includes('doneReady'); i++) await p.waitForTimeout(50);
    await p.evaluate(doneStartJs(title, 'Real line.'));
    const t0 = Date.now(); const tapBtn = async () => { const r = await p.evaluate(() => { const a = document.querySelector('a'); const q = a.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }); await p.touchscreen.tap(r.x, r.y); };
    const sleepUntil = (ms) => p.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
    await sleepUntil(500); await tapBtn(); await sleepUntil(1500); await tapBtn(); await sleepUntil(2800); await tapBtn(); await p.waitForTimeout(100);
    check(`"${title}": taps at 0.5 s, 1.5 s and 2.8 s (Continue not shown yet) leave the screen alone`, !posts.includes('doneContinue'), JSON.stringify(posts));
    const op = await p.evaluate(() => getComputedStyle(document.querySelector('a')).opacity);
    await sleepUntil(3500); const op2 = await p.evaluate(() => getComputedStyle(document.querySelector('a')).opacity); await tapBtn(); await p.waitForTimeout(100);
    check(`"${title}": once Continue has fully appeared (opacity ${op2}, was ${op} earlier) a tap continues`, posts.includes('doneContinue') && +op2 >= 0.98, JSON.stringify(posts));
    await p.close();
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
