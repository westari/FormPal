/**
 * scripts/lib/strength-drive.js
 * Drives the REAL assets/app screens/strengthassesment.html in Chromium with real gestures (mouse wheel on the value wheel, taps on the arrow), the way a person
 * enters his numbers, with a given capture script injected (the app's STRENGTH_CAPTURE_JS, or an old copy), and returns what the page POSTED to the app.
 * entries = [pushups, pullups, squats, deadliftLbs, deadliftReps] as steps to turn each wheel (the wheel's step = 1 rep; 5 lbs on the deadlift weight).
 */
const path = require('path'); const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const E = require('./onboarding-extract.js');
const FILE = path.resolve(__dirname, '..', '..', 'assets', 'app screens', 'strengthassesment.html');

async function drive(captureJs, plan, opts = {}) {
  const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage();
  await pg.addInitScript('window.__posts=[];window.ReactNativeWebView={postMessage:function(m){window.__posts.push(m)}};');
  await pg.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await pg.goto(pathToFileURL(FILE).href); await pg.waitForTimeout(2200);
  await pg.evaluate(E.load().DC_PAGE_INJECT);
  if (captureJs) await pg.evaluate(captureJs);
  await pg.waitForTimeout(700);
  const wheelCentre = async (k) => pg.evaluate((k) => { const els = [...document.querySelectorAll('#dc-root div[style*="38px"][style*="tabular-nums"]')]; const v = els[k]; if (!v) return null; const r = v.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k);
  const spin = async (k, steps) => { const c = await wheelCentre(k); if (!c) throw new Error('no wheel ' + k); await pg.mouse.move(c.x, c.y); for (let i = 0; i < Math.abs(steps); i++) { await pg.mouse.wheel(steps > 0 ? 60 : -60, 0); await pg.waitForTimeout(100); } };
  const next = async () => { await pg.evaluate(() => { const el = [...document.querySelectorAll('#dc-root div')].find((e) => /cursor:\s*pointer/.test(e.getAttribute('style') || '') && e.querySelector('svg path[d^="M2 2 L10.6"]')); if (el) el.click(); }); await pg.waitForTimeout(600); };
  // moves in the page's order: push-ups, pull-ups, squats, deadlift (weight wheel, then reps wheel)
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i];
    if (p.unsure) await pg.evaluate(() => { const el = [...document.querySelectorAll('#dc-root div')].find((e) => /Not sure/.test(e.textContent || '') && e.children.length <= 2 && /cursor:\s*pointer/.test(e.getAttribute('style') || '')); el && el.click(); });
    for (let k = 0; k < p.wheels.length; k++) if (p.wheels[k]) await spin(k, p.wheels[k]);
    if (i < plan.length - 1) await next();
  }
  await pg.waitForTimeout(500);
  const posts = await pg.evaluate(() => window.__posts);
  if (opts.screenshot) await pg.screenshot({ path: opts.screenshot });
  await br.close();
  return posts;
}
module.exports = { drive };
