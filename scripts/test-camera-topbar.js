#!/usr/bin/env node
/**
 * scripts/test-camera-topbar.js  (2026-12-16: the calmer workout camera screen)
 * The camera screen's top bar, run for real in the React Native simulator. While the set is RUNNING, sound / flash / flip fold into one round "more" button
 * that opens the same three buttons (one tap away) and closes again by itself; while SETTING UP all three are out in the open, as before. No feature is gone:
 * every one of the three still calls its own action.
 */
const Module = require('module');
const React = require('react');
const S = require('./lib/rn-sim.js');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
// the glass button: a plain pressable that carries its own label (the SF symbol name) so the test can find it
const LG = { __esModule: true, default: (p) => React.createElement('View', p), GLASS_SUPPORTED: false, LiquidGlassButton: (p) => React.createElement('Pressable', { onPress: p.onPress, style: p.style, accessibilityLabel: p.accessibilityLabel }, p.children) };
S.MOCKS['expo-symbols'] = { SymbolView: (p) => React.createElement('Text', { style: p.style }, '[' + p.name + ']') };
S.install();
const prev = Module._load;
Module._load = function (r) { if (/components\/LiquidGlass$/.test(r)) return LG; return prev.apply(this, arguments); };
const { __hudParts } = require('../app/formcheck.tsx');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = [];
const mount = (tracking) => {
  const r = S.makeRenderer();
  r.render(React.createElement(__hudParts.TopBar, { topPad: 65, tracking, title: '', onBack: () => calls.push('back'), audioEnabled: true, onMute: () => calls.push('mute'), flashActive: false, onFlash: () => calls.push('flash'), onFlip: () => calls.push('flip') }));
  return r;
};
const labels = (C) => S.pressables(C).filter(S.visible).map((n) => S.textOf(n));
(async () => {
  await sleep(50);
  let r = mount(false); await sleep(30);
  let l = labels(r.container);
  check('setting up: back, sound, flash and flip are all out in the open (4 buttons), no "more" button', l.length === 4 && l.some((t) => /speaker/.test(t)) && l.some((t) => /bolt/.test(t)) && l.some((t) => /camera/.test(t)) && !l.some((t) => /ellipsis/.test(t)), JSON.stringify(l));
  r.render(null); await sleep(20);
  r = mount(true); await sleep(30);
  l = labels(r.container);
  check('mid-set: only back and ONE round "more" button (2 buttons): sound / flash / flip are folded away', l.length === 2 && l.some((t) => /chevron.left/.test(t)) && l.some((t) => /ellipsis/.test(t)), JSON.stringify(l));
  S.press(r.container, '[ellipsis]'); await sleep(30);
  l = labels(r.container);
  check('one tap on "more" opens sound, flash and flip (and the button turns into a close X)', l.some((t) => /speaker/.test(t)) && l.some((t) => /bolt/.test(t)) && l.some((t) => /camera/.test(t)) && l.some((t) => /xmark/.test(t)), JSON.stringify(l));
  S.press(r.container, '[speaker.wave.2.fill]'); S.press(r.container, '[bolt.slash.fill]'); S.press(r.container, '[arrow.triangle.2.circlepath.camera.fill]'); S.press(r.container, '[chevron.left]');
  check('every one still does its own job: sound -> mute, flash -> flash, flip -> flip, back -> back', JSON.stringify(calls) === JSON.stringify(['mute', 'flash', 'flip', 'back']), JSON.stringify(calls));
  S.press(r.container, '[xmark]'); await sleep(30);
  check('the X closes the menu again', labels(r.container).length === 2);
  // (round 16) opening the menu makes the right-hand column taller: the back button must stay in the top-left corner, not slide down to the middle of that column
  { const r3 = mount(true); await sleep(30); S.press(r3.container, '[ellipsis]'); await sleep(30);
    const rootNode = S.all(r3.container).find((n) => n.props && n.props.style && S.flat(n.props.style).flexDirection === 'row' && S.flat(n.props.style).justifyContent === 'space-between');
    check('menu open: the top row aligns its children to the TOP (back button stays top-left; it used to be centred against the taller menu column)', !!rootNode && S.flat(rootNode.props.style).alignItems === 'flex-start', rootNode && JSON.stringify(S.flat(rootNode.props.style)));
    r3.render(null); }
  S.press(r.container, '[ellipsis]'); await sleep(30);
  const before = labels(r.container).length;
  r.render(React.createElement(__hudParts.TopBar, { topPad: 65, tracking: false, title: '', onBack() {}, audioEnabled: true, onMute() {}, flashActive: false, onFlash() {}, onFlip() {} })); await sleep(40);
  check('when the set ends (not tracking any more) the three buttons are back in the open', before === 5 && labels(r.container).length === 4, String(before));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
