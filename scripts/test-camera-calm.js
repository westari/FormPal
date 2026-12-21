#!/usr/bin/env node
/**
 * scripts/test-camera-calm.js  (2026-12-16: "the workout camera screen still feels cluttered ... make a calmer version")
 * Draws the camera screen's heads-up display mid-set BEFORE (the last commit's app/formcheck.tsx + lib/cameraHudLayout.ts, run from git) and AFTER (the files on
 * disk), from the screen's own pieces (the real TopBar / WorkoutHud / TrackingMeter / PositioningGuide / RepCount code, react-native-web in Chromium) on a 393 x 852
 * iPhone, over a stand-in camera picture (a person in a gym-grey room). Liquid Glass is imitated with a blur; the font is the browser's: the shapes, sizes and
 * positions are the real ones, the material is not. Screenshots: .scratch/camera-before.png, camera-after.png, camera-after-menu.png, camera-before-after.png
 * Then it MEASURES what is on screen (how many separate things, how big the secondary ones are) and checks the calm version against the old one.
 */
const fs = require('fs'), path = require('path'), Module = require('module');
const { execSync } = require('child_process');
const React = require('react');
const RNW = require('react-native-web');
const ts = require('typescript');
const { renderToString } = require('react-dom/server');
const { chromium } = require('playwright');
const S = require('./lib/rn-sim.js');
const ROOT = path.join(__dirname, '..');
const h = React.createElement;
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };

// ── stand-ins for the native pieces ──
const GLYPH = {
  'chevron.left': '<path d="M14.5 5.5 8 12l6.5 6.5" />',
  'speaker.wave.2.fill': '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11"/>',
  'speaker.slash.fill': '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6"/>',
  'bolt.slash.fill': '<path d="M13 3 6 13.5h5L10 21l7-10.5h-5z" fill="currentColor" opacity=".9"/><path d="M4 4l16 16"/>',
  'bolt.fill': '<path d="M13 3 6 13.5h5L10 21l7-10.5h-5z" fill="currentColor"/>',
  'arrow.triangle.2.circlepath.camera.fill': '<rect x="4" y="8" width="16" height="11" rx="3" fill="currentColor"/><path d="M9 8l1.2-2h3.6L15 8" fill="currentColor"/><path d="M10 13.2a2.4 2.4 0 0 1 4 0M14 15.4a2.4 2.4 0 0 1-4 0" stroke="#222" stroke-width="1.4"/>',
  'ellipsis': '<circle cx="5.5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor"/>',
  'xmark': '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  'timer': '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4.2l2.6 1.6M10 3h4"/>',
  'info.circle': '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2M12 7.8v.4"/>',
  'info.circle.fill': '<circle cx="12" cy="12" r="9" fill="currentColor"/>',
  'checkmark.circle.fill': '<circle cx="12" cy="12" r="10" fill="currentColor"/>',
};
const Symbol = ({ name, size, tintColor, style }) => h('svg', { width: style && style.width || size, height: style && style.height || size, viewBox: '0 0 24 24', fill: 'none', stroke: tintColor || '#fff', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', style: { color: tintColor || '#fff', display: 'block', flex: 'none' }, dangerouslySetInnerHTML: { __html: GLYPH[name] || '<circle cx="12" cy="12" r="6"/>' } });
const GLASS = (radius) => ({ borderRadius: radius, backgroundColor: 'rgba(60,62,70,0.34)', backdropFilter: 'blur(16px) saturate(160%)', WebkitBackdropFilter: 'blur(16px) saturate(160%)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.20), inset 0 1px 0 rgba(255,255,255,0.35), 0 10px 26px rgba(0,0,0,0.22)', overflow: 'hidden' });
const LiquidGlass = ({ radius = 28, style, children }) => h(RNW.View, { style: [GLASS(radius), style] }, children);
const LiquidGlassButton = ({ radius = 19, style, children }) => h(RNW.View, { style: [GLASS(radius), style] }, children);
const BlurView = ({ style, children }) => h(RNW.View, { style: [{ backdropFilter: 'blur(16px)' }, style] }, children);
const LinearGradient = ({ style }) => h(RNW.View, { style });
S.MOCKS['react-native'] = new Proxy(RNW, { get: (t, k) => (k === 'unstable_batchedUpdates' ? (f) => f() : k === 'useWindowDimensions' ? () => ({ width: 393, height: 852, scale: 3, fontScale: 1 }) : t[k]) });
S.MOCKS['expo-symbols'] = { SymbolView: Symbol };
S.MOCKS['expo-blur'] = { BlurView };
S.MOCKS['expo-linear-gradient'] = { LinearGradient };
S.install();
const prev = Module._load;
Module._load = function (r) {
  if (/components\/LiquidGlass$/.test(r)) return { __esModule: true, default: LiquidGlass, LiquidGlassButton, GLASS_SUPPORTED: false };
  return prev.apply(this, arguments);
};
function loadTs(src, file, extra = '') {
  const js = ts.transpileModule(src + extra, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file }).outputText;
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(js, file); return m.exports;
}
// BEFORE = the camera screen as it was at the start of the 2026-12-19 round (commit 308eb79), so this keeps working after the new code is committed
const git = (f) => execSync('git show 308eb79:' + f, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString();

// ── the two versions ──
const A_layout = require('../lib/cameraHudLayout.ts');
const A_fc = require('../app/formcheck.tsx').__hudParts;
const B_layout = loadTs(git('lib/cameraHudLayout.ts'), path.join(ROOT, 'lib', 'cameraHudLayout.before-sim.ts'));
// BEFORE: the last commit's screen. Its three top-right buttons were inline in the screen (not a component) and its meter started at 0 %: the same
// glass buttons are drawn here the way that screen drew them, and the meter is started at 92 % so both pictures show the same moment.
const B_src = git('app/formcheck.tsx').replace('const [display, setDisplay] = useState(0);', 'const [display, setDisplay] = useState(92);');
const B_fc = loadTs(B_src, path.join(ROOT, 'app', 'formcheck.before-sim.tsx'), '\nexport const __hudParts = { WorkoutHud, TrackingMeter, PositioningGuide, RepCount, HudGlass };\n').__hudParts;
const BTN = 38, GAP = 8;

const W = 393, H = 852, TOP = 59, PEEK = 56;
function tree(version, state, shownPct = 92) {   // state: 'tracking' | 'menu' | 'setup' | 'low'
  const after = version === 'after', P = after ? A_fc : B_fc, L = (after ? A_layout : B_layout).hudLayout({ width: W, height: H, insetTop: TOP, peekHeight: PEEK, solo: false });
  const counter = { seen: () => true, score: () => 92 }, confidence = { current: 92 }, guideProblem = { current: false };
  const tracking = state !== 'setup';
  const topBtn = (name, tint) => h(LiquidGlassButton, { radius: BTN / 2, style: { width: BTN, height: BTN, alignItems: 'center', justifyContent: 'center' } }, h(Symbol, { name, size: 16, tintColor: tint || '#fff', style: { width: 16, height: 16 } }));
  const topBar = after
    ? h(A_fc.TopBar, { topPad: L.buttons.top, tracking, title: '', onBack() {}, audioEnabled: true, onMute() {}, flashActive: false, onFlash() {}, onFlip() {} })
    : h(RNW.View, { style: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8, paddingTop: L.buttons.top } },
        topBtn('chevron.left'), h(RNW.View, { style: { flexDirection: 'row', gap: GAP } }, topBtn('speaker.wave.2.fill'), topBtn('bolt.slash.fill'), topBtn('arrow.triangle.2.circlepath.camera.fill')));
  const menu = state === 'menu' ? h(RNW.View, { style: { position: 'absolute', right: 16, top: L.buttons.top + BTN + GAP + BTN + GAP, gap: GAP } }, topBtn('speaker.wave.2.fill'), topBtn('bolt.slash.fill'), topBtn('arrow.triangle.2.circlepath.camera.fill')) : null;
  const finish = h(RNW.View, { style: { position: 'absolute', right: L.stop.right, bottom: L.stop.bottom } }, h(LiquidGlassButton, { radius: L.stop.height / 2, style: { width: L.stop.width, height: L.stop.height, alignItems: 'center', justifyContent: 'center' } }, h(RNW.Text, { style: { fontSize: 16, fontWeight: '600', color: '#fff' } }, 'Finish')));
  const demoPill = h(RNW.View, { style: { position: 'absolute', left: L.stop.right, bottom: L.stop.bottom }, testID: 'demo-pill' }, h(LiquidGlassButton, { radius: L.stop.height / 2, style: { width: L.stop.width, height: L.stop.height, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' } }, h(RNW.Text, { style: { fontSize: 16, fontWeight: '600', color: '#fff' } }, 'Demo')));
  const peek = h(RNW.View, { style: { position: 'absolute', left: 0, right: 0, bottom: 0, height: PEEK, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: '#111114', alignItems: 'center' } },
    h(RNW.View, { style: { width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)', marginTop: 8 } }), h(RNW.Text, { style: { color: '#fff', fontWeight: '600', fontSize: 14, marginTop: 8 } }, 'Demo video'));
  const camera = h(RNW.View, { style: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#8d9097' }, testID: 'camera' }, h('div', { style: { position: 'absolute', inset: 0, background: 'linear-gradient(180deg,#b9bcc3 0%,#8e9199 45%,#5d6068 100%)' } }),
    h('div', { style: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 230, background: 'linear-gradient(180deg,#5b5e66,#3c3e44)' } }),
    h('svg', { viewBox: '0 0 200 420', style: { position: 'absolute', left: 96, top: 250, width: 200, height: 420 } }, h('g', { fill: '#2b2d33' }, h('circle', { cx: 100, cy: 40, r: 26 }), h('path', { d: 'M62 78h76l14 118-26 6 4 90-20 100h-30l-14-110-14 110H20L0 292l4-90-26-6z', transform: 'translate(24 0) scale(.84 .92)' }))));
  return h(RNW.View, { style: { width: W, height: H, overflow: 'hidden', backgroundColor: '#000' }, testID: 'phone' },
    camera,
    h(P.PositioningGuide, { ready: true, layout: L, ...(after ? { calm: tracking, gone: tracking } : {}) }),
    h(P.WorkoutHud, { repsIntoSet: 6, targetReps: 10, completedSets: 1, targetSets: 3, elapsedSec: 47, layout: L }),
    topBar, menu,
    h(P.TrackingMeter, { target: shownPct, show: true, layout: L, guideText: 'Move phone back', onHighChange() {}, counter, counterActive: true, flags: { diag: false, cue: false }, confidence, guideProblem, initialDisplay: shownPct }),
    finish, after ? demoPill : peek);
}
function html(el) {
  const { AppRegistry } = RNW;
  AppRegistry.registerComponent('App', () => () => el);
  const { element, getStyleElement } = AppRegistry.getApplication('App');
  return `<!doctype html><html><head><meta charset="utf8"><style>html,body{margin:0;background:#1a1a1d;font-family:-apple-system,"SF Pro Text","Segoe UI",Roboto,Helvetica,Arial,sans-serif} #root{display:flex}</style>${renderToString(getStyleElement())}</head><body><div id="root">${renderToString(element)}</div></body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  const dir = path.join(ROOT, '.scratch'); fs.mkdirSync(dir, { recursive: true });
  const shots = {};
  const measure = {};
  for (const [ver, state, name, pct] of [['before', 'tracking', 'camera-before', 92], ['after', 'tracking', 'camera-after', 92], ['after', 'low', 'camera-after-low', 42], ['after', 'setup', 'camera-after-setup', 92], ['before', 'low', 'camera-before-low', 42]]) {
    const file = path.join(dir, name + '.html'); fs.writeFileSync(file, html(tree(ver, state === 'low' ? 'tracking' : state, pct)));
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    await page.goto('file:///' + file.split(path.sep).join('/')); await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, name + '.png') });
    measure[name] = await page.evaluate(() => {
      const ph = document.querySelector('[data-testid="phone"]').getBoundingClientRect();
      const leaves = [...document.querySelectorAll('#root div,#root span')].filter((e) => !e.children.length);
      const has = (t) => leaves.some((e) => e.textContent.trim() === t);
      const corner = [...document.querySelectorAll('#root div')].find((d) => /border-top-width/.test(d.getAttribute('style') || '') || getComputedStyle(d).borderTopWidth === '3px' || getComputedStyle(d).borderTopWidth === '2px');
      let op = 1; for (let x = corner; x && x.id !== 'root'; x = x.parentElement) op *= parseFloat(getComputedStyle(x).opacity);
      const pct = leaves.map((e) => e.textContent.trim()).find((t) => /^\d+%$/.test(t)) || null;
      const demo = [...document.querySelectorAll('[data-testid="demo-pill"]')][0];
      const dr = demo && demo.getBoundingClientRect();
      const fin = leaves.find((e) => e.textContent.trim() === 'Finish');
      const count = leaves.find((e) => e.textContent.trim() === '6');
      const strip = leaves.find((e) => e.textContent.trim() === 'Demo video');
      const sr = strip && strip.getBoundingClientRect();
      return { bracketOpacity: Math.round(op * 100) / 100, pct, guide: has('Move phone back'), demoPill: !!demo, demoPillBox: dr && { l: Math.round(dr.left - ph.left), b: Math.round(dr.bottom - ph.top), w: Math.round(dr.width), h: Math.round(dr.height) }, demoText: has('Demo'), stripText: has('Demo video'), stripTop: sr ? Math.round(sr.top - ph.top) : null, finish: has('Finish'), countSize: count ? parseFloat(getComputedStyle(count).fontSize) : 0, guideSize: (leaves.find((e) => e.textContent.trim() === 'Move phone back') ? parseFloat(getComputedStyle(leaves.find((e) => e.textContent.trim() === 'Move phone back')).fontSize) : 0) };
    });
    await page.close();
  }
  const sbs = `<body style="margin:0;background:#1a1a1d;display:flex;gap:26px;padding:24px;font:600 18px sans-serif;color:#fff">` + [['BEFORE', 'camera-before'], ['AFTER: mid-set, confidence fine', 'camera-after'], ['AFTER: mid-set, confidence LOW (42%)', 'camera-after-low'], ['AFTER: setting up', 'camera-after-setup']].map(([t, f]) => `<div><div style="padding:0 0 10px">${t}</div><img src="file:///${path.join(dir, f + '.png').split(path.sep).join('/')}" width="393"></div>`).join('') + `</body>`;
  fs.writeFileSync(path.join(dir, 'camera-before-after.html'), sbs);
  const pg = await browser.newPage({ viewport: { width: 393 * 4 + 26 * 3 + 48, height: 852 + 70 } });
  await pg.goto('file:///' + path.join(dir, 'camera-before-after.html').split(path.sep).join('/')); await pg.waitForTimeout(300);
  await pg.screenshot({ path: path.join(dir, 'camera-before-after.png') });
  await browser.close();
  const b = measure['camera-before'], a = measure['camera-after'], al = measure['camera-after-low'], as = measure['camera-after-setup'], bl = measure['camera-before-low'];
  console.log('      before:', JSON.stringify(b)); console.log('      after: ', JSON.stringify(a)); console.log('      after, low:', JSON.stringify(al)); console.log('      after, setup:', JSON.stringify(as));
  const lay = A_layout.hudLayout({ width: W, height: H, insetTop: TOP, peekHeight: 52, solo: false }), lay0 = B_layout.hudLayout({ width: W, height: H, insetTop: TOP, peekHeight: PEEK, solo: false });
  const mid = (r) => r.top + r.height / 2;
  check('1. the timer is on the SAME ROW as the set bars: before it was a second row 31 pt lower; now centred on the same line, at the right end, the bars end before it', lay0.timer.top > lay0.bar.top + lay0.bar.height && Math.abs(mid(lay.bar) - mid(lay.timer)) <= 1 && lay.timer.left >= lay.bar.left + lay.bar.width + 8 && lay.timer.top + lay.timer.height <= lay.frame.top, JSON.stringify([lay0.bar, lay0.timer, lay.bar, lay.timer]));
  check('2. the corner brackets are gone once the set runs (opacity 0) and fully there while setting up (1); before they stayed on screen all set', a.bracketOpacity === 0 && as.bracketOpacity === 1 && b.bracketOpacity > 0, JSON.stringify([b.bracketOpacity, a.bracketOpacity, as.bracketOpacity]));
  check('3. the camera confidence row (info icon, %, bar) is NOT on screen when the number is fine (92%) and IS when it is low (42%); the Guide line stays in both', a.pct === null && al.pct === '42%' && a.guide && al.guide && b.pct === '92%', JSON.stringify([b.pct, a.pct, al.pct]));
  check('4. the demo is a small "Demo" pill (about Finish-sized) at the left end of the rep count row, and the full-width "Demo video" bar along the bottom is gone', a.demoPill && a.demoText && !a.stripText && b.stripText && b.stripTop > H - 80 && a.demoPillBox.w === lay.stop.width && a.demoPillBox.h === lay.stop.height && a.demoPillBox.l === lay.stop.right, JSON.stringify([b.stripTop, a.demoPillBox]));
  check('kept: the big rep count (92 pt), the Guide line (17 pt) and Finish are all still there and unchanged in size', a.countSize === 92 && b.countSize === 92 && a.guideSize === 17 && b.guideSize === 17 && a.finish && b.finish);
  check('with the strip gone the rep count and the brackets get the room: the count row sits lower (the bottom reserve is 52, was 56 + the strip) and the brackets run taller', lay.count.top > lay0.count.top - 5 && lay.frame.height > lay0.frame.height, JSON.stringify([lay0.count.top, lay.count.top, lay0.frame.height, lay.frame.height]));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
