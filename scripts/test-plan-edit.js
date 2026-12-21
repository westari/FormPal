#!/usr/bin/env node
/**
 * scripts/test-plan-edit.js (2026-12-19) Plan ready "Your info": every tile's pencil opens an edit sheet that appears INSTANTLY, and a pencil tap shows no black border.
 *  - the sheet lives in its own small host (PlanEditHost): opening it changes only that host's state, the big onboarding screen is not re-rendered (it used to be)
 *  - the real host + sheet in the React Native simulator: each of the 4 pencils' answers (goal, where he trains, days a week, experience) opens its own list, a pick + Save hands back
 *    exactly that answer and closes the sheet
 *  - the plan page: no outline, no tap highlight on the pencils (real planisreadynow.html + the shipped injection in Chromium, a real tap)
 */
const fs = require('fs'), path = require('path'); const React = require('react');
const { chromium } = require('playwright'); const { pathToFileURL } = require('url'); // (before the simulator, which stands in for native packages)
const S = require('./lib/rn-sim.js');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
S.MOCKS['expo-symbols'] = { SymbolView: () => null };
S.install();
const Module = require('module'); const prev = Module._load;
Module._load = function (r) { if (/\/LiquidGlass$/.test(r)) return { __esModule: true, default: (p) => React.createElement('View', p), LiquidGlassButton: (p) => React.createElement('Pressable', { onPress: p.onPress }, p.children) }; return prev.apply(this, arguments); };
const OB = require('../app/onboarding.tsx');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'app', 'onboarding.tsx'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  check('opening the sheet only touches the sheet\'s own host: the screen calls editHost.current.open(...) (no setState on the big screen)', /const setEditField = useCallback\(\(f: EditField \| null\) => \{ editHost\.current\?\.open\(f\); \}, \[\]\);/.test(SRC) && /<PlanEditHost ref=\{editHost\}/.test(SRC) && !/const \[editField, setEditField\] = useState/.test(SRC));
  const saves = []; const ref = React.createRef();
  const r = S.makeRenderer();
  const answers = { mainGoal: 'Lose fat · Lose weight', trainingLocation: 'Gym', daysPerWeek: '3 days', experience: 'Beginner' };
  r.render(React.createElement(OB.PlanEditHost, { ref, active: true, answers, topInset: 47, onSave: (p) => saves.push(p) })); await sleep(30);
  check('closed: nothing is drawn', !S.all(r.container).some((n) => n.type === '#text'));
  const cases = [['mainGoal', 'Edit goal', 'Lose fat & build muscle'], ['trainingLocation', 'Edit where you train', 'Mix of both'], ['daysPerWeek', 'Edit days per week', '5 days'], ['experience', 'Edit experience', 'Advanced']];
  for (const [field, title, pick] of cases) {
    ref.current.open(field); await sleep(90);
    const shown = [S.all(r.container).filter((n) => n.type === '#text').map((n) => n.text).slice(0, 2).join('')].concat(S.all(r.container).filter((n) => n.type === '#text').map((n) => n.text));
    check(`${field}: the sheet opens at once, titled "${title}", with the pick list (${pick} is in it)`, shown.includes(title) && shown.includes(pick), JSON.stringify(shown));
    S.press(r.container, pick); await sleep(40); S.press(r.container, 'Save'); await sleep(40);
    check(`${field}: picking "${pick}" and Save hands back exactly that answer and closes the sheet`, JSON.stringify(saves[saves.length - 1]) === JSON.stringify({ [field]: pick }) && !S.all(r.container).some((n) => n.type === '#text'), JSON.stringify(saves[saves.length - 1]));
  }
  // a value that cannot be saved: the sheet stays open and says why (it used to close without a word)
  for (const [field, bad, msg, good] of [['weight', '5', /between 70 and 400/, '180'], ['age', '7', /between 13 and 85/, '30']]) {
    const nsave = saves.length; ref.current.open(field); await sleep(90);
    const input = S.all(r.container).find((n) => n.props && typeof n.props.onChangeText === 'function');
    input.props.onChangeText(bad); await sleep(30); S.press(r.container, 'Save'); await sleep(40);
    const txt = S.all(r.container).filter((n) => n.type === '#text').map((n) => n.text).join(' ');
    check(`${field}: "${bad}" is not saved, the sheet stays open and says why`, saves.length === nsave && msg.test(txt) && /Save/.test(txt), txt);
    input.props.onChangeText(good); await sleep(30);
    check(`${field}: typing again clears the message`, !msg.test(S.all(r.container).filter((n) => n.type === '#text').map((n) => n.text).join(' ')));
    S.press(r.container, 'Save'); await sleep(40);
    check(`${field}: "${good}" saves and closes`, saves[saves.length - 1] && saves[saves.length - 1][field] === +good && !S.all(r.container).some((n) => n.type === '#text'));
  }
  ref.current.open('trainingLocation'); await sleep(20); r.render(React.createElement(OB.PlanEditHost, { ref, active: false, answers, topInset: 47, onSave() {} })); await sleep(20);
  check('leaving the plan page closes an open sheet', !S.all(r.container).some((n) => n.type === '#text'));
  // the page: no border on a pencil tap
  const E = require('./lib/onboarding-extract.js').load();
  const { computeGoalPlan } = require('../lib/onboardingGoals.ts');
  const raw = fs.readFileSync(path.join(__dirname, '..', 'assets', 'app screens', 'planisreadynow.html'), 'utf8'); const esc = (s) => JSON.stringify(s).slice(1, -1);
  const a = { mainGoal: 'Lose fat & build muscle', experience: 'Beginner', trainingLocation: 'Gym', daysPerWeek: '3 days', weight: 180 };
  const g = computeGoalPlan(a); const html = raw.replace('{{HEADER}}', esc(E.planReadyHeaderText(g, E.planReadyNoNumber(a)))).replace('{{SUBLINE}}', '');
  const f = path.join(__dirname, '..', '.scratch', 'plan-edit.html'); fs.writeFileSync(f, html);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 797 }, deviceScaleFactor: 2, hasTouch: true });
  await p.addInitScript(() => { window.__posts = []; window.ReactNativeWebView = { postMessage: (m) => window.__posts.push(m) }; }); await p.addInitScript(E.VIEWPORT_JS);
  await p.route(/fonts\.g/, (r2) => r2.abort()); await p.goto(pathToFileURL(f).href); await p.waitForSelector('#dc-root svg');
  await p.evaluate(E.DC_PAGE_INJECT); await p.evaluate(E.planReadyInject(a)); await p.waitForTimeout(1800);
  const pen = await p.evaluate(() => { const e = document.querySelector('[data-f="daysPerWeek"]'); e.scrollIntoView({ block: 'center' }); const r2 = e.getBoundingClientRect(); return { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 }; });
  await p.waitForTimeout(150);
  const pen2 = await p.evaluate(() => { const r2 = document.querySelector('[data-f="daysPerWeek"]').getBoundingClientRect(); return { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 }; });
  await p.touchscreen.tap(pen2.x, pen2.y); await p.waitForTimeout(150);
  const st = await p.evaluate(() => { const e = document.querySelector('[data-f="daysPerWeek"]'); const c = getComputedStyle(e); return { outline: c.outlineStyle, ow: c.outlineWidth, hl: c.webkitTapHighlightColor, shadow: c.boxShadow, posts: window.__posts.filter((m) => /editinfo/.test(m)) }; });
  check('a real tap on a pencil: no outline, no box shadow, transparent tap highlight, and it asks for the sheet (editinfo:daysPerWeek)', (st.outline === 'none' || st.ow === '0px') && /rgba\(0, 0, 0, 0\)|transparent/.test(st.hl) && st.shadow === 'none' && st.posts.includes('editinfo:daysPerWeek'), JSON.stringify(st));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
