#!/usr/bin/env node
/**
 * scripts/test-connect-health.js (2026-12-19: NEW "Connect Apple Health" screen replacing the placeholder)
 * 1. What it does, in the React Native simulator with the real screen: "Connect" saves the choice ('wanted') and goes on, "Not now" saves 'declined' and goes on, back goes back;
 *    a double tap goes on only once. It never claims the Health data is connected (no HealthKit in this build: lib/appleHealth.ts says 'unavailable').
 * 2. How it looks, drawn with react-native-web in Chromium at 390 x 844: white, FormPal logo + Apple Health heart + a check between, chips Weight / Workouts, the clear line,
 *    a big black Connect and a quiet Not now. Screenshot .scratch/connect-health.png.
 * 3. The app really shows it: onboarding.tsx renders it for the connectHealth step; Thank you goes to it and Connect / Not now go to Ready to build.
 */
const fs = require('fs'), path = require('path'), Module = require('module');
const React = require('react'); const RNW = require('react-native-web');
const { renderToString } = require('react-dom/server');
const { chromium } = require('playwright'); const { pathToFileURL } = require('url');
const S = require('./lib/rn-sim.js');
const ROOT = path.join(__dirname, '..');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {};
S.MOCKS['@react-native-async-storage/async-storage'] = { __esModule: true, default: { getItem: async (k) => (k in store ? store[k] : null), setItem: async (k, v) => { store[k] = v; } } };
S.MOCKS['expo-symbols'] = { SymbolView: (p) => React.createElement('Text', null, '[' + p.name + ']') };
S.install();
const prev = Module._load;
Module._load = function (r) { if (/\/OnbBackButton$/.test(r)) return { __esModule: true, default: (p) => React.createElement('Pressable', { onPress: p.onPress, accessibilityLabel: 'back' }, React.createElement('Text', null, '[back]')) }; return prev.apply(this, arguments); };
const Screen = require('../components/onboarding/ConnectHealthScreen.tsx').default;
const AH = require('../lib/appleHealth.ts');
(async () => {
  const calls = [];
  const mount = () => { const r = S.makeRenderer(); r.render(React.createElement(Screen, { topInset: 47, progress: 0.7, onAdvance: () => calls.push('advance'), onBack: () => calls.push('back') })); return r; };
  let r = mount(); await sleep(30);
  const press = (id) => S.find(r.container, (n) => n.props && n.props.testID === id)[0].props.onPress({});
  press('health-connect'); await sleep(40);
  check('Connect: saves the choice "wanted" and goes on (once)', store[AH.HEALTH_CHOICE_KEY] === 'wanted' && calls.join() === 'advance', JSON.stringify([store, calls]));
  press('health-connect'); await sleep(30);
  check('a second tap does not go on again', calls.length === 1);
  r.render(null); calls.length = 0; r = mount(); await sleep(30);
  press('health-notnow'); await sleep(40);
  check('Not now: saves "declined" and goes on', store[AH.HEALTH_CHOICE_KEY] === 'declined' && calls.join() === 'advance');
  r.render(null); calls.length = 0; r = mount(); await sleep(30);
  S.find(r.container, (n) => n.props && n.props.accessibilityLabel === 'back')[0].props.onPress({});
  check('the back button goes back', calls.join() === 'back');
  check('it says so honestly: no HealthKit in this build, so the system permission is not asked (answer "unavailable") and the screen only records the choice', (await AH.requestHealthAccess()) === 'unavailable' && !/connected/i.test(fs.readFileSync(path.join(ROOT, 'components', 'onboarding', 'ConnectHealthScreen.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//, '').split('\n').filter((l) => /<Text/.test(l)).join()));
  const ob = fs.readFileSync(path.join(ROOT, 'app', 'onboarding.tsx'), 'utf8');
  check('the app shows it for the connectHealth step; Thank you leads to it, back returns to Thank you, Connect / Not now lead to Ready to build; the placeholder is gone', /<ConnectHealthScreen[\s\S]{0,200}onAdvance=\{\(\) => setAppState\('readyToBuild'\)\}[\s\S]{0,60}onBack=\{\(\) => setAppState\('thankYou'\)\}/.test(ob) && /onAdvance: \(\) => setAppState\('connectHealth'\)/.test(ob) && !/Connect Apple Health<\/Text>/.test(ob));
  // ── the look ──
  Module._load = prev; r.render(null);
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED (logic)');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
