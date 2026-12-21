#!/usr/bin/env node
/**
 * scripts/test-photo-remove.js (2026-12-19: "Progress photos: add a way to delete a photo, with a confirm")
 * The real Progress tab screen (app/(tabs)/progress.tsx) in the React Native simulator with 2 saved photos: a tap on a photo on the page opens it full screen, the red
 * trash button asks "Remove this photo?" (Cancel / Remove), Cancel keeps it, Remove takes it out of the phone's list and the page's list is rebuilt without it.
 */
const Module = require('module'); const React = require('react'); const S = require('./lib/rn-sim.js');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const store = {};
S.MOCKS['@react-native-async-storage/async-storage'] = { __esModule: true, default: { getItem: async (k) => (k in store ? store[k] : null), setItem: async (k, v) => { store[k] = v; }, removeItem: async (k) => { delete store[k]; } } };
S.MOCKS['expo-symbols'] = { SymbolView: (p) => React.createElement('Text', null, '[' + p.name + ']') };
const alerts = []; const RNm = S.MOCKS['react-native']; RNm.Alert = { alert: (t, m, b) => alerts.push({ t, m, b }) };
const removed = [];
S.MOCKS['expo-file-system'] = { File: class { constructor(u) { this.uri = u; this.exists = true; } delete() { removed.push(this.uri); } copy() {} async base64() { return ''; } }, Directory: class { constructor() { this.exists = true; } create() {} }, Paths: { document: 'doc' } };
S.install();
const prev = Module._load;
Module._load = function (r) { if (/components\/GlassBackButton$/.test(r)) return { __esModule: true, default: () => null, GLASS_BACK_SIZE: 44 }; return prev.apply(this, arguments); };
const PP = require('../lib/progressPhotos.ts');
const Progress = require('../app/(tabs)/progress.tsx').default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  store[PP.PROGRESS_PHOTOS_KEY] = JSON.stringify([{ id: 'a1', ts: 2, pose: 'front', uri: 'file:///doc/a1.jpg', thumb: null }, { id: 'b2', ts: 1, pose: 'side', uri: 'file:///doc/b2.jpg', thumb: null }]);
  const r = S.makeRenderer(); r.render(React.createElement(Progress)); await sleep(400);
  const wv = S.find(r.container, (n) => n.type === 'WebView')[0];
  check('the Progress tab is up with its page', !!wv);
  wv.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'viewPhoto', id: 'a1' }) } }); await sleep(60);
  const trash = S.find(r.container, (n) => n.props && n.props.testID === 'photo-remove')[0];
  check('tapping a photo opens it full screen with a red trash button', !!trash && S.textOf(trash).includes('trash'));
  trash.props.onPress(); await sleep(30);
  check('the trash button asks first: "Remove this photo?" with Cancel and Remove (Remove is the destructive one)', alerts.length === 1 && alerts[0].t === 'Remove this photo?' && alerts[0].b.map((b) => b.text).join() === 'Cancel,Remove' && alerts[0].b[1].style === 'destructive', JSON.stringify(alerts[0] && alerts[0].b.map((b) => b.text)));
  check('nothing is removed just by asking', JSON.parse(store[PP.PROGRESS_PHOTOS_KEY]).length === 2 && removed.length === 0);
  alerts[0].b[0].onPress && alerts[0].b[0].onPress(); await sleep(30);
  check('Cancel keeps the photo', JSON.parse(store[PP.PROGRESS_PHOTOS_KEY]).length === 2);
  alerts[0].b[1].onPress(); await sleep(250);
  const left = JSON.parse(store[PP.PROGRESS_PHOTOS_KEY]);
  check('Remove takes that photo out of the list (the other one stays) and removes its file from the phone', left.length === 1 && left[0].id === 'b2' && removed.join() === 'file:///doc/a1.jpg', JSON.stringify([left.map((x) => x.id), removed]));
  check('the full-screen view closes and the page is rebuilt without it', !S.find(r.container, (n) => n.props && n.props.testID === 'photo-remove').length);
  const gone = await PP.removeProgressPhoto('zzz');
  check('removing a photo that is not there does nothing (returns false)', gone === false);
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
