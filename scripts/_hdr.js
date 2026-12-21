// opens the 4 tab pages with real injection and screenshots the top 230px; prints title/date measurements
const path = require('path'), fs = require('fs');
const { openHome } = require('./lib/home-harness.js');
const { openProgress, makeData } = require('./lib/progress-harness.js');
const { open: openProfile } = require('./lib/prof-common.js');
require('./lib/ts-node-loader.js')();
const OUT = path.join(__dirname, '..', '.scratch', 'hdr');
const MEASURE = () => {
  const out = [];
  const els = [...document.querySelectorAll('div,span,h1,h2')].filter(e => e.children.length === 0 && /^(Home|Train|Progress|Profile|Good (morning|afternoon|evening).*|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, \w+ \d+|\w{3},? \d+ \w+)$/i.test((e.textContent || '').trim()));
  for (const e of els) { const r = e.getBoundingClientRect(); if (r.top > 260 || r.width === 0) continue; const c = getComputedStyle(e);
    out.push({ t: e.textContent.trim().slice(0, 30), x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10, h: Math.round(r.height * 10) / 10, fs: c.fontSize, fw: c.fontWeight, ff: c.fontFamily.split(',')[0], ls: c.letterSpacing, col: c.color, lh: c.lineHeight }); }
  return out;
};
(async () => {
  const h = await openHome(); await h.page.screenshot({ path: path.join(OUT, 'home.png'), clip: { x: 0, y: 0, width: 390, height: 230 } }); console.log('HOME', JSON.stringify(await h.page.evaluate(MEASURE), null, 1)); await h.browser.close();
  const p = await openProgress(makeData()); await p.page.screenshot({ path: path.join(OUT, 'progress.png'), clip: { x: 0, y: 0, width: 390, height: 230 } }); console.log('PROGRESS', JSON.stringify(await p.page.evaluate(MEASURE), null, 1)); await p.browser.close();
  const f = await openProfile('full'); await f.p.screenshot({ path: path.join(OUT, 'profile.png'), clip: { x: 0, y: 0, width: 393, height: 230 } }); console.log('PROFILE', JSON.stringify(await f.p.evaluate(MEASURE), null, 1)); await f.b.close();
})();
