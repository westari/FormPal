#!/usr/bin/env node
/**
 * scripts/test-goal-wheel-real.js (round 16: "he chose Lose fat at 160 and could still pick above 160")
 * Runs the REAL onboarding screen (app/onboarding.tsx) from Welcome, answers every question like a person (weight left at the 160 the ruler starts on),
 * picks the goal, reaches "What's your goal weight?" and drags the REAL ruler with the real pan code. Checks where it stops, for lose, gain and recomp.
 */
const fs = require('fs'), path = require('path'); const Module = require('module'); const ts = require('typescript');
const S = require('./lib/rn-sim.js'); const ROOT = path.join(__dirname, '..');
S.install(); const React = require('react');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
S.SIM.loadMsFor = () => 60;
const file = path.join(ROOT, 'app', 'onboarding.tsx');
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file }).outputText;
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(js, file);
const Onb = m.exports.default;
const TICK_GAP = +/const TICK_GAP\s*=\s*(\d+)/.exec(fs.readFileSync(file, 'utf8'))[1];
const GOALS = { lose: 'Lose fat · Lose weight', gain: 'Build muscle · Gain weight', recomp: 'Lose fat & build muscle' };
async function run(kind) {
  S.SIM.webviews = []; S.SIM.pans = [];
  const r = S.makeRenderer(); r.render(React.createElement(Onb)); await sleep(300); const C = r.container;
  const texts = () => S.all(C).filter((n) => n.type === '#text' && S.visible(n)).map((n) => n.text.trim()).filter(Boolean);
  const keyOf = (w) => String(w.page).replace(/^html:/, '');
  S.press(C, 'Get Started'); await sleep(200);
  for (let g = 0; g < 70; g++) {
    await sleep(160);
    const t = texts().join(' | '); if (process.env.DBG) console.log(g, t.slice(0, 120));
    if (/goal\s+weight\?/.test(t)) return { C, texts, r };
    if (kind === 'recomp' && /How long have you been training/.test(t)) return { skipped: true };
    if (/main\s+goal/.test(t)) { S.press(C, GOALS[kind]); await sleep(120); S.press(C, 'Continue'); continue; }
    const pages = S.shownWebViews(C);
    if (pages.length) { pages[0].props.onMessage({ nativeEvent: { data: 'advance' } }); continue; }
    const cont = S.pressables(C).find((n) => S.visible(n) && S.textOf(n).trim() === 'Continue');
    const ruler = /What do you weigh|goal weight/.test(t);
    if (!ruler && !(cont && !cont.props.disabled)) { const ps = S.pressables(C).filter((n) => S.visible(n) && !/^(Continue|Skip|)$/.test(S.textOf(n).trim()) && !/Sign In|skip to rank/.test(S.textOf(n))); if (ps.length) ps[0].props.onPress({}); await sleep(80); }
    const c2 = S.pressables(C).find((n) => S.visible(n) && S.textOf(n).trim() === 'Continue'); if (c2 && !c2.props.disabled) c2.props.onPress({});
  }
  return { C, texts, r, stuck: texts().join(' | ').slice(0, 200) };
}
(async () => {
  { const c = await run('recomp'); check('recomp (Lose fat & build muscle): the flow goes past the goal weight question without showing it', !!c.skipped, c.stuck); }
  for (const kind of ['lose', 'gain']) {
    const ctx = await run(kind);
    if (ctx.stuck) { check(kind + ': reached the goal weight question', false, ctx.stuck); continue; }
    check(kind + ': reached the goal weight question in the real flow', true);
    const cfg = S.SIM.pans[S.SIM.pans.length - 1];
    const val = () => { const t = ctx.texts().join(' '); const mm = /(\d+\.\d)\s*lbs/.exec(t); return mm ? +mm[1] : null; };
    cfg.onPanResponderGrant();
    const start = val();
    const dir = kind === 'lose' ? -1 : 1;           // dragging left raises the number
    cfg.onPanResponderMove(null, { dx: dir * 40 * TICK_GAP }); await sleep(60);
    const pushed = val(); cfg.onPanResponderRelease(null, { dx: dir * 40 * TICK_GAP }); await sleep(60);
    const after = val();
    check(`${kind}: ruler starts at the current weight (${start}) and pushing the wrong way 40 lb stops AT it (${pushed}, after release ${after})`, start === 160 && pushed === 160 && after === 160, JSON.stringify({ start, pushed, after }));
    cfg.onPanResponderGrant(); cfg.onPanResponderMove(null, { dx: -dir * 12 * TICK_GAP }); await sleep(60);
    check(`${kind}: the right way (12 lb) still moves`, val() === (kind === 'lose' ? 148 : 172), String(val()));
    ctx.r.render(null);
  }
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
