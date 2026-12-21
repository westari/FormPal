#!/usr/bin/env node
/**
 * scripts/test-profile-launch.js (round 16) The real Profile page with the shipped scripts:
 *  - Privacy Policy and Terms of Use rows (tap posts openUrl with the one constant address)
 *  - no Developer rows in an App Store build (dev false), they show in a dev build
 *  - the version line at the very bottom, small and grey, with the commit id and r16 (what the phone runs)
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const { open, data, patch } = require('./lib/prof-common.js');
const LEGAL = require('../constants/legal.ts');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
// the version line, from the real file with a stand-in for expo-constants
const Module = require('module'); const prev = Module._load;
Module._load = function (r) { if (r === 'expo-constants') return { __esModule: true, default: { expoConfig: { version: '1.0.0', extra: { gitSha: 'abc1234', gitDirty: false }, ios: {} } } }; return prev.apply(this, arguments); };
const V = require('../lib/buildVersion.ts'); Module._load = prev;
check('version line: "FormPal 1.0.0 · abc1234 · r16"', V.versionLine() === 'FormPal 1.0.0 · abc1234 · r16', V.versionLine());
(async () => {
  const { b, p, msgs, ready } = await open('full');
  check('the Profile page is ready', ready);
  const d = { ...data('full'), appVersion: V.versionLine(), dev: false, legal: { privacy: LEGAL.PRIVACY_URL, terms: LEGAL.TERMS_URL } };
  await p.evaluate(patch.athltSetDataJs(d)); await p.waitForTimeout(800);
  const find = (t) => p.evaluate((t) => { const e = [...document.querySelectorAll('#dc-root *')].find((x) => x.children.length === 0 && x.textContent.trim() === t); if (!e) return false; e.scrollIntoView({ block: 'center' }); return true; }, t);
  const hasRows = await p.evaluate(() => { const t = document.getElementById('dc-root').innerText; return { priv: /Privacy Policy/.test(t), terms: /Terms of Use/.test(t), dev: /Reset onboarding|ARKit body|Calibrate an exercise/.test(t) }; });
  check('Privacy Policy and Terms of Use rows are on Profile; no developer rows in a store build', hasRows.priv && hasRows.terms && !hasRows.dev, JSON.stringify(hasRows));
  for (const [label, url] of [['Privacy Policy', LEGAL.PRIVACY_URL], ['Terms of Use', LEGAL.TERMS_URL]]) {
    await find(label); msgs.length = 0;
    await p.evaluate((t) => { const e = [...document.querySelectorAll('#dc-root *')].find((x) => x.children.length === 0 && x.textContent.trim() === t); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }, label); await p.waitForTimeout(200);
    check(`tapping "${label}" posts openUrl with the real address`, msgs.some((m) => m.type === 'openUrl' && m.url === url), JSON.stringify(msgs.filter((m) => m.type === 'openUrl')));
  }
  const ver = await p.evaluate(() => { const e = [...document.querySelectorAll('#dc-root *')].find((x) => x.children.length === 0 && /r16/.test(x.textContent)); if (!e) return null; const cs = getComputedStyle(e); const all = [...document.querySelectorAll('#dc-root *')].filter((x) => x.children.length === 0 && x.textContent.trim()); const last = all[all.length - 1]; return { text: e.textContent, size: cs.fontSize, color: cs.color, isLast: last === e }; });
  check('the version line shows on Profile in small text', !!ver && parseFloat(ver.size) <= 14, JSON.stringify(ver));
  await p.screenshot({ path: '.scratch/profile-bottom.png' });
  await b.close();
  const o2 = await open('full'); await o2.p.evaluate(patch.athltSetDataJs({ ...data('full'), dev: true })); await o2.p.waitForTimeout(800);
  const dev = await o2.p.evaluate(() => /Reset onboarding/.test(document.getElementById('dc-root').innerText)); check('a development build still shows the developer rows', dev); await o2.b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
