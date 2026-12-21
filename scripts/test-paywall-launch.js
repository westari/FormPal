#!/usr/bin/env node
/**
 * scripts/test-paywall-launch.js (round 16) The launch paywall on the REAL page (assets/app screens/paywallv2.html) with the shipped scripts:
 *  - prices: $14.99 a month, $59.99 a year, $5.00 / mo on the yearly card; no old price left anywhere on the page or in the app code
 *  - "Live camera coaching on N exercises. We're always working on adding more." with N = the real count of camera exercises (constants/cameraExercises.ts)
 *  - the link "Wondering if your exercises are in there? See all N" posts cameralist; Terms / Privacy Policy post the real page addresses
 *  - the list screen shows exactly N exercises, grouped by muscle, no duplicates
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const path = require('path'), fs = require('fs'); const { pathToFileURL } = require('url'); const { chromium } = require('playwright');
const PW = require('./lib/paywall-harness.js');
const { paywallExtrasJs } = require('../lib/paywallExtras.ts');
const C = require('../constants/cameraExercises.ts'); const L = require('../lib/cameraExerciseList.ts'); const X = require('../constants/exercises.ts'); const LEGAL = require('../constants/legal.ts');
const D = require('../constants/exerciseDefinitions.ts').EXERCISE_DEFINITIONS;
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const N = C.cameraExerciseCount();
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const posts = []; await p.exposeFunction('__post', (m) => posts.push(m));
  await p.addInitScript(() => { window.ReactNativeWebView = { postMessage: (m) => window.__post(m) }; });
  await p.route(/fonts\.g/, (r) => r.abort());
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'assets', 'app screens', 'paywallv2.html')).href); await p.waitForSelector('#dc-root');
  await p.evaluate(PW.DC); await p.evaluate(PW.TIDY); await p.evaluate(paywallExtrasJs()); await p.waitForTimeout(1200);
  const text = await p.evaluate(() => document.getElementById('dc-root').innerText);
  check('prices: $14.99 monthly card, $59.99 yearly, $5.00 / mo, "then $59.99/year"', /\$14\.99 \/ mo/.test(text) && /\$59\.99 billed annually/.test(text) && /\$5\.00 \/ mo/.test(text) && /then \$59\.99\/year/.test(text), text.split('\n').filter((l) => /\$/.test(l)).join(' | '));
  check('no old price on the page ($19.99, $79.99, $6.67)', !/19\.99|79\.99|6\.67/.test(text));
  check(`the camera line says the REAL count (${N}) and the promise`, text.includes(`Live camera coaching on ${N} exercises. We're always working on adding more.`));
  check(`the link says "Wondering if your exercises are in there? See all ${N}"`, text.includes(`Wondering if your exercises are in there? See all ${N}`));
  await p.evaluate(() => document.querySelector('[data-pw-camlink]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
  check('tapping the link posts "cameralist" (the app opens the list)', posts.includes('cameralist'), JSON.stringify(posts));
  // switch to the monthly card: the footer line follows
  await p.evaluate(() => { const e = [...document.querySelectorAll('#dc-root *')].find((d) => d.children.length === 0 && /Monthly Plan/.test(d.textContent)); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }); await p.waitForTimeout(300);
  const t2 = await p.evaluate(() => document.getElementById('dc-root').innerText);
  check('monthly card selected: "Free for 7 days, then $14.99/month"', /then \$14\.99\/month/.test(t2), t2.split('\n').filter((l) => /then/.test(l)).join('|'));
  await p.evaluate(() => { for (const t of ['Terms', 'Privacy Policy']) { const e = [...document.querySelectorAll('#dc-root a,#dc-root div,#dc-root span')].find((d) => d.children.length === 0 && d.textContent.trim() === t); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } });
  check('Terms and Privacy Policy post the real addresses', posts.includes('openurl:' + LEGAL.TERMS_URL) && posts.includes('openurl:' + LEGAL.PRIVACY_URL), JSON.stringify(posts));
  await b.close();
  // the list
  const groups = L.cameraExercisesByMuscle(); const all = groups.flatMap((g) => g.names);
  check(`the list screen holds exactly ${N} exercises, no duplicates, every one grouped`, all.length === N && new Set(all).size === N, `${all.length} in ${groups.map((g) => g.label + ' ' + g.names.length).join(', ')}`);
  const ids = X.EXERCISE_CATALOG.map((e) => e.id);
  check('ONE list: every id on it is a catalog exercise with a camera definition, and the catalog badge (isFormCheckable) equals "is on the list"', C.CAMERA_EXERCISE_IDS.every((i) => ids.includes(i) && D[i]) && X.EXERCISE_CATALOG.every((e) => e.isFormCheckable === C.hasCameraCoaching(e.id)));
  check('legal addresses are one constant: both under the same base, privacy.html and terms.html', LEGAL.PRIVACY_URL.endsWith('/privacy.html') && LEGAL.TERMS_URL.endsWith('/terms.html') && LEGAL.PRIVACY_URL.startsWith(LEGAL.LEGAL_BASE_URL));
  const SRC = ['app', 'lib', 'components', 'constants'].flatMap((d) => fs.readdirSync(path.join(__dirname, '..', d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f) && !/generated|muscle(Map|Shape)Paths|Inline/.test(f)).map((f) => fs.readFileSync(path.join(__dirname, '..', d, f), 'utf8')));
  check('no old price anywhere in the app code', !SRC.some((t) => /\$19\.99|\$79\.99|\$6\.67/.test(t)));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
