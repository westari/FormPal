#!/usr/bin/env node
/**
 * scripts/test-save-progress.js (round 16, started over: NO logo; title; Continue with Apple / Google / Email centred on a white screen)
 * (older note, 2026-12-19: "Save Your Progress: make a completely new screen: clean, white, the real FormPal logo, and big clear Apple and Email buttons")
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
  '../../lib/googleSignIn': { signInWithGoogle: () => globalThis.__google() },
  'expo-web-browser': {}, 'expo-linking': {},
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
  await page.evaluate(() => { document.querySelectorAll('div').forEach((d) => { if (d.style.opacity === '0') d.style.opacity = '1'; }); });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(ROOT, '.scratch', 'save-progress.png') });
  const m = await page.evaluate(() => {
    const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const fa = (t) => [...document.querySelectorAll('*')].find((d) => d.children.length === 0 && d.textContent.trim() === t);
    const btn = (t) => { let p = fa(t); for (let i = 0; i < 5 && p; i++, p = p.parentElement) { const cs = getComputedStyle(p); if (parseFloat(cs.borderTopLeftRadius) > 20 && p.getBoundingClientRect().height >= 50) return { r: rect(p), bg: cs.backgroundColor, bw: cs.borderTopWidth, svgs: p.querySelectorAll('svg').length, paths: p.querySelectorAll('svg path').length }; } return null; };
    return { txt: document.body.innerText.replace(/\s+/g, ' '), imgs: document.querySelectorAll('img').length, logo: !!document.querySelector('[data-testid="formpal-logo"]'), title: rect(fa('Save your progress')), titleFs: parseFloat(getComputedStyle(fa('Save your progress')).fontSize),
      apple: btn('Continue with Apple'), google: btn('Continue with Google'), email: btn('Continue with Email'), priv: rect(fa('Privacy Policy')), terms: rect(fa('Terms of Use')),
      white: [...document.querySelectorAll('div')].some((d) => getComputedStyle(d).backgroundColor === 'rgb(255, 255, 255)'), skip: /Skip/.test(document.body.innerText) };
  });
  console.log('      ', JSON.stringify({ title: m.title, a: m.apple && m.apple.r, g: m.google && m.google.r, e: m.email && m.email.r }));
  check('plain WHITE screen with NO logo (no image, no logo element)', m.white && !m.logo && m.imgs === 0, JSON.stringify([m.white, m.logo, m.imgs]));
  check('the title "Save your progress" is big (34), centred, and there is no other text on the choices but the buttons and the two footer links', m.titleFs === 34 && Math.abs((m.title.l + m.title.r) / 2 - 195) <= 1 && /^Save your progress Continue with Apple Continue with Google Continue with Email Privacy Policy Terms of Use$/.test(m.txt), m.txt);
  check('three BIG pills in order Apple (black), Google (white, outlined, the 4 colour G), Email (white, outlined): 64 high, nearly full width', !!m.apple && !!m.google && !!m.email && m.apple.bg === 'rgb(17, 17, 20)' && m.google.bg === 'rgb(255, 255, 255)' && m.email.bg === 'rgb(255, 255, 255)' && [m.apple, m.google, m.email].every((b) => b.r.h === 64 && b.r.w >= 340) && m.apple.r.b < m.google.r.t && m.google.r.b < m.email.r.t && m.google.paths === 4, JSON.stringify([m.apple, m.google, m.email]));
  check('the title and the three buttons are CENTRED on the screen (the group sits around the middle, not at the bottom)', (() => { const mid = (m.title.t + m.email.r.b) / 2; return Math.abs(mid - 422) <= 70; })(), String((m.title.t + m.email.r.b) / 2));
  check('Privacy Policy and Terms of Use sit at the bottom as links', m.priv.t > 844 * 0.85 && m.terms.l > m.priv.r && m.terms.t === m.priv.t);
  check('NO back button on the choices and no Skip in a store build', !/BACKBTN/.test(m.txt) && !m.skip);
  // the e-mail form
  AppRegistry.registerComponent('App2', () => () => h(Screen, { topInset: 47, progress: 0.9, answers: {}, onAdvance: noop, onBack: noop, startInEmail: true }));
  { const r2 = AppRegistry.getApplication('App2'); fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=390"><style>html,body,#root{margin:0;height:100%;} body{overflow:hidden;font-family:-apple-system,Helvetica,Arial}</style>${renderToString(r2.getStyleElement())}</head><body><div id="root" style="display:flex;height:100%">${renderToString(r2.element)}</div></body></html>`); }
  await page.goto(pathToFileURL(file).href); await page.waitForTimeout(250);
  await page.evaluate(() => { document.querySelectorAll('div').forEach((d) => { if (d.style.opacity === '0') d.style.opacity = '1'; }); });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(ROOT, '.scratch', 'save-progress-email.png') });
  const f = await page.evaluate(() => ({ txt: document.body.innerText.replace(/\s+/g, ' '), inputs: document.querySelectorAll('input').length, logo: !!document.querySelector('[data-testid="formpal-logo"]') }));
  check('the e-mail form: two fields (Email, Password), "Create account", a way back, still no logo', f.inputs === 2 && /Create your account/.test(f.txt) && /Create account/.test(f.txt) && /BACKBTN-light/.test(f.txt) && !f.logo, JSON.stringify(f));
  await browser.close();
  const src = read('components/onboarding/SaveProgressScreen.tsx');
  check('Google is real: the button calls signInWithGoogle (Supabase OAuth), then the same handleAuthed as Apple and email; "Last used" knows google', /onPress=\{handleGoogle\}/.test(src) && /await signInWithGoogle\(\)/.test(src) && /rememberLast\('google'\)/.test(src) && /lastUsed === 'google'/.test(src));
  check('sign-in itself is unchanged: Apple -> signInWithIdToken, email -> signUp / signInWithPassword, then handleAuthed and onAdvance', /signInWithIdToken\(\{\s*provider: 'apple'/.test(src) && /supabase\.auth\.signUp\(\{ email, password \}\)/.test(src) && /signInWithPassword\(\{ email, password \}\)/.test(src) && /await handleAuthed\(\)/.test(src));
  check('the footer links open the real Privacy Policy and Terms pages (one constant), not plain text', /Linking\.openURL\(PRIVACY_URL\)/.test(src) && /Linking\.openURL\(TERMS_URL\)/.test(src));
  const onb = read('app/onboarding.tsx');
  check('it is the screen the app really shows: onboarding.tsx renders <SaveProgressScreen> for the saveProgress step', /import SaveProgressScreen from '\.\.\/components\/onboarding\/SaveProgressScreen'/.test(onb) && /if \(appState === 'saveProgress'\) \{[\s\S]{0,120}<SaveProgressScreen/.test(onb));
  // the Google return address
  Module._load = prev;
  const G = require('../lib/googleSignIn.ts');
  const a = G.parseAuthCallback('formpal://auth-callback#access_token=AT&refresh_token=RT&expires_in=3600&token_type=bearer');
  const b2 = G.parseAuthCallback('formpal://auth-callback?code=abc123');
  const c = G.parseAuthCallback('formpal://auth-callback?error=access_denied&error_description=User+cancelled');
  check('Google return address: tokens in the #fragment, a ?code, or an error are all read correctly', a.accessToken === 'AT' && a.refreshToken === 'RT' && b2.code === 'abc123' && c.error === 'User cancelled', JSON.stringify([a, b2, c]));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
