#!/usr/bin/env node
/**
 * scripts/test-connect-health-look.js (2026-12-19) How the new "Connect to Apple Health" screen looks: react-native-web in Chromium, 390 x 844, the screen's own layout.
 * White; FormPal logo and Apple Health heart side by side with a check between; chips Weight and Workouts; the title and the clear line; a big black Connect; a quiet Not now.
 * Screenshot: .scratch/connect-health.png (copied to reports/connect-health.png)
 */
const Module = require('module'); const React = require('react'); const RNW = require('react-native-web');
const { renderToString } = require('react-dom/server'); const { chromium } = require('playwright'); const { pathToFileURL } = require('url');
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const path = require('path'), fs = require('fs'); const h = React.createElement; const ROOT = path.join(__dirname, '..');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const FakeImage = ({ source, style, testID }) => h('img', { src: source && source.uri, 'data-testid': testID, style: { objectFit: 'contain', ...RNW.StyleSheet.flatten(style) } });
const RN = new Proxy(RNW, { get: (t, k) => (k === 'useWindowDimensions' ? () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) : k === 'Image' ? FakeImage : t[k]) });
const GL = { check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'scalemass.fill': '<rect x="4" y="5" width="16" height="15" rx="4" fill="#111114"/>', 'figure.run': '<circle cx="14" cy="5" r="2" fill="#111114"/><path d="M10 20l3-6 3 2 2-5M9 11l4-2 3 3"/>', checkmark: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' };
const FAKE = {
  'react-native': RN, react: React,
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) },
  'expo-symbols': { SymbolView: ({ name, style, tintColor }) => h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: tintColor, strokeWidth: 2, style: { ...RNW.StyleSheet.flatten(style) }, dangerouslySetInnerHTML: { __html: GL[name] || '' } }) },
  '../../lib/haptics': { impactAsync() {}, selectionAsync() {}, ImpactFeedbackStyle: { Medium: 1 } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() } },
  '../../assets/images/formpal-logo.png': { uri: pathToFileURL(path.join(ROOT, 'assets', 'images', 'formpal-logo.png')).href },
  './OnbBackButton': { __esModule: true, default: () => h(RNW.View, { style: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#f1f1f4' } }) },
};
const prev = Module._load; Module._load = function (r) { if (FAKE[r]) return FAKE[r]; return prev.apply(this, arguments); };
(async () => {
  const Screen = require('../components/onboarding/ConnectHealthScreen.tsx').default;
  const { AppRegistry } = RNW; AppRegistry.registerComponent('App', () => () => h(Screen, { topInset: 47, progress: 0.72, onAdvance() {}, onBack() {} }));
  const { element, getStyleElement } = AppRegistry.getApplication('App');
  const file = path.join(ROOT, '.scratch', 'connect-health.html');
  fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf8"><style>html,body,#root{margin:0;height:100%;} body{overflow:hidden;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}</style>${renderToString(getStyleElement())}</head><body><div id="root" style="display:flex;height:100%">${renderToString(element)}</div></body></html>`);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.goto(pathToFileURL(file).href); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(ROOT, '.scratch', 'connect-health.png') });
  const m = await p.evaluate(async () => {
    const q = (id) => document.querySelector('[data-testid="' + id + '"]'); const R = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const imgs = [...document.querySelectorAll('img')]; await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
    const lg = q('formpal-logo'), heart = [...document.querySelectorAll('[data-testid="health-tile-apple"] img')][0];
    return { f: R(q('health-tile-formpal')), a: R(q('health-tile-apple')), logoOk: !!lg && lg.naturalWidth > 0, logoTileBg: getComputedStyle(q('health-tile-formpal')).backgroundColor, heartOk: !!heart && heart.naturalWidth === 256, chips: ['Weight', 'Workouts'].map((n) => !!q('health-read-' + n)), line: q('health-line').textContent, connect: (() => { const e = q('health-connect'); return { ...R(e), bg: getComputedStyle(e).backgroundColor }; })(), notNow: R(q('health-notnow')), white: getComputedStyle(q('connect-health-screen')).backgroundColor, txt: document.body.innerText.replace(/\s+/g, ' ') };
  });
  console.log('      ', JSON.stringify({ f: m.f, a: m.a, connect: m.connect }));
  check('the FormPal tile is DARK (the logo is white: it must be visible)', m.logoTileBg === 'rgb(17, 17, 20)', m.logoTileBg);
  check('white screen with the FormPal logo and the Apple Health heart side by side (equal tiles, centred together), both pictures loaded', m.white === 'rgb(255, 255, 255)' && m.logoOk && m.heartOk && m.f.w === m.a.w && Math.abs((m.f.l + m.a.r) / 2 - 195) <= 2 && m.f.r < m.a.l, JSON.stringify([m.f, m.a]));
  check('two chips name what FormPal reads: Weight and Workouts; and the line says it clearly (weight and workouts, only reads, never changes or shares)', m.chips.every(Boolean) && /reads your weight and your workouts from Apple Health/.test(m.line) && /never changes or shares/.test(m.line), m.line);
  check('the title "Connect to Apple Health" is there', /Connect to Apple Health/.test(m.txt));
  check('a BIG black "Connect" pill (64 high, nearly full width) with a quiet "Not now" under it', m.connect.h === 64 && m.connect.w >= 340 && m.connect.bg === 'rgb(17, 17, 20)' && m.notNow.t > m.connect.b - 4 && m.notNow.b <= 844 - 20, JSON.stringify([m.connect, m.notNow]));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
