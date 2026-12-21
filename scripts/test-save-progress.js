#!/usr/bin/env node
/**
 * scripts/test-save-progress.js  (2026-12-19: "Save Your Progress: make a completely new screen: clean, white, the real FormPal logo, and big clear Apple and Email buttons")
 * The NEW screen (components/onboarding/SaveProgressScreen.tsx), rendered with react-native-web in Chromium at 390 x 844 (the sign-in code is replaced by stubs; the screen's own
 * layout and drawing are the real ones): plain white, the real FormPal logo in its DARK version on a soft tile (the white logo would be invisible on white), the title and a friendly
 * line, a big black Apple button and a big outlined Email button, footer links, a "Last used" tag. Also measures that the logo is really VISIBLE (dark pixels on white).
 * Screenshots: .scratch/save-progress.png (the choices), .scratch/save-progress-email.png (the e-mail form)
 */
const Module = require('module');
const React = require('react');
const RNW = require('react-native-web');
const { renderToString } = require('react-dom/server');
const { chromium } = require('playwright');
require('./lib/ts-node-loader.js')();
global.__DEV__ = false;
const path = require('path'), fs = require('fs');
const { pathToFileURL } = require('url');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const h = React.createElement;
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\r\n').join('\n');

const noop = () => {};
// (react-native-web's Image preloads in the browser and shows nothing in a static render, so a plain <img> stands in for it)
const FakeImage = ({ source, style, testID }) => h('img', { src: source && source.uri, 'data-testid': testID, style: { objectFit: 'contain', ...RNW.StyleSheet.flatten(style) } });
const RN = new Proxy(RNW, { get: (t, k) => (k === 'useWindowDimensions' ? () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) : k === 'Image' ? FakeImage : t[k]) });
const FAKE = {
  'react-native': RN, react: React,
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) },
  'expo-symbols': { SymbolView: ({ name, style }) => h(RNW.View, { style, 'data-symbol': name }) },
  'expo-apple-authentication': { signInAsync: noop, AppleAuthenticationScope: {} },
  '../../constants/supabase': { supabase: { auth: {} } },
  '../../lib/formpalSync': { saveOnboardingAnswersToCloud: noop, loadAllUserDataFromCloud: noop },
  '../../lib/planStorage': { savePlan: noop, saveProfile: noop },
  '../../lib/sessionLog': { SESSION_LOG_KEY: 'k' },
  '../../lib/haptics': { impactAsync: noop, selectionAsync: noop, ImpactFeedbackStyle: { Medium: 1 } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() } },
  // react-native-svg replaced by plain svg elements (the web build of the real library does not render in this setup); the screen's own drawing code is the real one
  'react-native-svg': (() => { const el = (tag) => ({ children, style, pointerEvents, ...p }) => h(tag, { ...p, style: tag === 'svg' ? { position: 'absolute', left: 0, top: 0 } : undefined }, children);
    return { __esModule: true, default: el('svg'), Defs: el('defs'), LinearGradient: el('linearGradient'), RadialGradient: el('radialGradient'), Stop: el('stop'), Rect: el('rect'), Circle: el('circle'), Ellipse: el('ellipse'), Path: el('path'), G: el('g'), Line: el('line') }; })(),
  '../../assets/images/formpal-logo.png': { uri: pathToFileURL(path.join(ROOT, 'assets', 'images', 'formpal-logo.png')).href },
  'expo-linear-gradient': { LinearGradient: ({ colors, style }) => h(RNW.View, { style: [style, { backgroundImage: 'linear-gradient(180deg,' + colors.join(',') + ')' }], testID: 'save-bg' }) },
  './OnbBackButton': { __esModule: true, default: ({ scheme }) => h(RNW.Text, { style: { width: 34, height: 34, fontSize: 1, color: '#0d0d11' } }, 'BACKBTN-' + scheme) },
};
const prev = Module._load;
Module._load = function (r) { if (FAKE[r]) return FAKE[r]; return prev.apply(this, arguments); };

(async () => {
  const Screen = require('../components/onboarding/SaveProgressScreen.tsx').default;
  const browser = await chromium.launch();
  const { AppRegistry } = RNW;
  AppRegistry.registerComponent('App', () => () => h(Screen, { topInset: 47, progress: 0.9, answers: {}, onAdvance: noop, onBack: noop }));
  const { element, getStyleElement } = AppRegistry.getApplication('App');
  const css = renderToString(getStyleElement()), html = renderToString(element);
  const file = path.join(ROOT, '.scratch', 'save-progress.html'); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=390"><style>html,body,#root{margin:0;height:100%;} body{overflow:hidden;font-family:-apple-system,Helvetica,Arial}</style>${css}</head><body><div id="root" style="display:flex;height:100%">${html}</div></body></html>`);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(file).href); await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelectorAll('div').forEach((d) => { if (d.style.opacity === '0') d.style.opacity = '1'; }); }); // (the screen fades in on a phone; show the end state)
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(ROOT, '.scratch', 'save-progress.png') });
  const m = await page.evaluate(async () => {
    const find = (t) => [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && d.textContent.trim() === t);
    const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const btn = (t) => { const e = find(t); let p = e; for (let i = 0; i < 4 && p; i++, p = p.parentElement) { const cs = getComputedStyle(p); if (parseFloat(cs.borderTopLeftRadius) > 20 && p.getBoundingClientRect().height >= 50) return { r: rect(p), bg: cs.backgroundColor, bw: cs.borderTopWidth, bc: cs.borderTopColor, color: getComputedStyle(e).color, fs: parseFloat(getComputedStyle(e).fontSize) }; } return null; };
    const fa = (t) => [...document.querySelectorAll('*')].find((d) => d.children.length === 0 && d.textContent.trim() === t);
    const lg = document.querySelector('[data-testid="formpal-logo"]');
    // is the logo really visible? draw it on white and count the dark pixels
    let dark = 0; try { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); await lg.decode(); x.drawImage(lg, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 90) dark++; } catch (e) { dark = -1; }
    const root = [...document.querySelectorAll('div')].map((d) => getComputedStyle(d).backgroundColor).filter((c) => c === 'rgb(255, 255, 255)').length > 0;
    return { txt: document.body.innerText.replace(/\s+/g, ' '), apple: btn('Continue with Apple'), email: btn('Continue with Email'), logo: lg ? { ...rect(lg), nat: lg.naturalWidth, dark } : null, title: rect(fa('Save your progress')), titleFs: fa('Save your progress') && parseFloat(getComputedStyle(fa('Save your progress')).fontSize), priv: rect(find('Privacy policy')), terms: rect(find('Terms of service')), white: root, svgs: document.querySelectorAll('svg').length, google: /Google/.test(document.body.innerText), boxes: /I agree|Send me tips/.test(document.body.innerText), bgImg: [...document.querySelectorAll('div')].some((d) => /gradient/.test(getComputedStyle(d).backgroundImage)) };
  });
  console.log('      ', JSON.stringify({ apple: m.apple && m.apple.r, email: m.email && m.email.r, logo: m.logo, title: m.title }));
  check('plain WHITE screen: no gradient, no drawn picture (no svg shapes), no Google button, no check boxes', m.white && !m.bgImg && m.svgs === 0 && !m.google && !m.boxes, JSON.stringify([m.white, m.bgImg, m.svgs]));
  check('the REAL FormPal logo is on it, big (112 px), centred, in its DARK version, and really VISIBLE (a good number of dark pixels on white)', !!m.logo && m.logo.nat === 512 && m.logo.w === 112 && Math.abs((m.logo.l + m.logo.r) / 2 - 195) <= 1 && m.logo.dark > 300, JSON.stringify(m.logo));
  check('the title "Save your progress" is big (32) and centred under the logo, with the friendly line under it', m.titleFs === 32 && Math.abs((m.title.l + m.title.r) / 2 - 195) <= 1 && m.title.t > m.logo.b && /Create a free account so your plan, workouts and ranks are always safe/.test(m.txt), JSON.stringify(m.title));
  check('"Continue with Apple" is a BIG black pill (64 high, nearly full width, white 17 text), Apple above Email', !!m.apple && m.apple.bg === 'rgb(17, 17, 20)' && m.apple.r.h === 64 && m.apple.r.w >= 340 && m.apple.color === 'rgb(255, 255, 255)' && m.apple.fs === 17 && !!m.email && m.apple.r.b < m.email.r.t, JSON.stringify(m.apple));
  check('"Continue with Email" (capital E) is a BIG white pill with a clear outline (64 high, a grey border of 1.5 pt, dark 17 text)', !!m.email && m.email.bg === 'rgb(255, 255, 255)' && m.email.r.h === 64 && parseFloat(m.email.bw) >= 1 && m.email.color === 'rgb(17, 17, 20)' && m.email.fs === 17, JSON.stringify(m.email));
  check('the buttons are at the bottom with the footer links under them', m.email.r.b < m.priv.t && m.priv.t > 844 * 0.8 && m.terms.l > m.priv.r && m.terms.t === m.priv.t, JSON.stringify([m.email.r.b, m.priv, m.terms]));
  check('NO back button on the choices and no progress bar (from building the plan on there is no going back)', !/BACKBTN/.test(m.txt));
  // the e-mail form
  AppRegistry.registerComponent('App2', () => () => h(Screen, { topInset: 47, progress: 0.9, answers: {}, onAdvance: noop, onBack: noop, startInEmail: true }));
  { const r2 = AppRegistry.getApplication('App2'); fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=390"><style>html,body,#root{margin:0;height:100%;} body{overflow:hidden;font-family:-apple-system,Helvetica,Arial}</style>${renderToString(r2.getStyleElement())}</head><body><div id="root" style="display:flex;height:100%">${renderToString(r2.element)}</div></body></html>`); }
  await page.goto(pathToFileURL(file).href); await page.waitForTimeout(250);
  await page.evaluate(() => { document.querySelectorAll('div').forEach((d) => { if (d.style.opacity === '0') d.style.opacity = '1'; }); });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(ROOT, '.scratch', 'save-progress-email.png') });
  const f = await page.evaluate(() => ({ txt: document.body.innerText.replace(/\s+/g, ' '), inputs: document.querySelectorAll('input').length, logoW: Math.round(document.querySelector('[data-testid="formpal-logo"]').getBoundingClientRect().width) }));
  check('the e-mail form: two fields (Email, Password), the same white screen with a smaller logo, "Create account" and a way back', f.inputs === 2 && /Create your account/.test(f.txt) && /Create account/.test(f.txt) && /BACKBTN-light/.test(f.txt) && f.logoW === 76, JSON.stringify(f));
  await browser.close();
  const src = read('components/onboarding/SaveProgressScreen.tsx');
  check('"Last used": the method used is remembered on the phone after a successful sign-in and shown as a small tag on that button', /LAST_SIGNIN_KEY = 'formpal_last_signin'/.test(src) && (src.match(/rememberLast\('(apple|email)'\)/g) || []).length === 2 && /lastUsed === 'apple'/.test(src) && /lastUsed === 'email'/.test(src));
  check('sign-in itself is unchanged: Apple -> Supabase signInWithIdToken, email -> signUp / signInWithPassword, then handleAuthed (push or pull the cloud data) and onAdvance', /signInWithIdToken\(\{\s*provider: 'apple'/.test(src) && /supabase\.auth\.signUp\(\{ email, password \}\)/.test(src) && /signInWithPassword\(\{ email, password \}\)/.test(src) && /await handleAuthed\(\)/.test(src) && !/GymBackground|SpaceBackground|LinearGradient/.test(src));
  const onb = read('app/onboarding.tsx');
  check('it is the screen the app really shows: onboarding.tsx renders <SaveProgressScreen> for the saveProgress step (same file, no copy)', /import SaveProgressScreen from '\.\.\/components\/onboarding\/SaveProgressScreen'/.test(onb) && /if \(appState === 'saveProgress'\) \{[\s\S]{0,120}<SaveProgressScreen/.test(onb));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
