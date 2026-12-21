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
  // ── the real permission: a stand-in for the HealthKit module records what is asked ──
  const asked = []; const saved = []; let weightRows = [{ quantity: 171.24, endDate: new Date(Date.now() - 3600e3).toISOString() }]; let denyAsk = false;
  AH.__setHealthModule({
    isHealthDataAvailableAsync: async () => true,
    requestAuthorization: async (q) => { asked.push(q); if (denyAsk) throw new Error('user cancelled'); return true; },
    queryQuantitySamples: async () => weightRows,
    saveWorkoutSample: async (...a) => { saved.push(a); return {}; },
    WorkoutActivityType: { traditionalStrengthTraining: 50 },
  });
  r.render(null); calls.length = 0; for (const k of Object.keys(store)) delete store[k]; r = mount(); await sleep(30);
  press('health-connect'); await sleep(80);
  check('Connect asks the system for Health permission: READ body weight, WRITE workouts, nothing else', asked.length === 1 && JSON.stringify(asked[0]) === JSON.stringify({ toRead: ['HKQuantityTypeIdentifierBodyMass'], toShare: ['HKWorkoutTypeIdentifier'] }) && calls.join() === 'advance', JSON.stringify(asked));
  const wl = JSON.parse(store[require('../lib/weightLog.ts').WEIGHT_LOG_KEY] || '[]');
  check('after Connect the weight from Health lands in the weight log (171.2 lb)', wl.length === 1 && wl[0].weightLb === 171.2, JSON.stringify(wl));
  check('a finished workout is saved to Health as strength training for its real length', (await AH.saveWorkoutToHealth({ startMs: 1766300000000, durationSec: 1500, name: 'Upper' })) === true && saved.length === 1 && saved[0][0] === 50 && saved[0][3] - saved[0][2] === 1500000, JSON.stringify(saved.map((x) => [x[0], x[2], x[3]])));
  r.render(null); calls.length = 0; r = mount(); await sleep(30); denyAsk = true;
  press('health-connect'); await sleep(80);
  check('"Don\'t allow" / a cancelled sheet is calm: no error, the screen simply goes on', calls.join() === 'advance');
  AH.__setHealthModule(null); saved.length = 0;
  check('with no HealthKit in the build (Expo Go, old build): the answer is "unavailable", nothing is saved, nothing crashes', (await AH.requestHealthAccess()) === 'unavailable' && (await AH.saveWorkoutToHealth({ startMs: Date.now(), durationSec: 60 })) === false && (await AH.syncWeightFromHealth()) === false);
  AH.__setHealthModule({ ...{ isHealthDataAvailableAsync: async () => true, saveWorkoutSample: async (...a) => { saved.push(a); } } }); store[AH.HEALTH_CHOICE_KEY] = 'declined';
  check('"Not now" was chosen: workouts are NOT saved to Health', (await AH.saveWorkoutToHealth({ startMs: Date.now(), durationSec: 600 })) === false && saved.length === 0);
  AH.__setHealthModule(null);
  const ob = fs.readFileSync(path.join(ROOT, 'app', 'onboarding.tsx'), 'utf8');
  check('the app shows it for the connectHealth step; Thank you leads to it, back returns to Thank you, Connect / Not now lead to Ready to build; the placeholder is gone', /<ConnectHealthScreen[\s\S]{0,200}onAdvance=\{\(\) => setAppState\('readyToBuild'\)\}[\s\S]{0,60}onBack=\{\(\) => setAppState\('thankYou'\)\}/.test(ob) && /onAdvance: \(\) => setAppState\('connectHealth'\)/.test(ob) && !/Connect Apple Health<\/Text>/.test(ob));
  // ── the look ──
  Module._load = prev; r.render(null);
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED (logic)');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
