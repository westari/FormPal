#!/usr/bin/env node
/**
 * scripts/test-onboarding-speed.js  (Ari 2026-11-28: "almost every non-question page shows a black or white screen for 1-10 seconds before it appears")
 *
 * Runs the REAL onboarding screen (app/onboarding.tsx) through the whole flow, Welcome -> every question -> the rank run -> building your plan -> plan ready ->
 * the paywall, in the React Native simulator (scripts/lib/rn-sim.js), BEFORE (onboarding.tsx as it was before the deck, commit c57ed59~1, run from git) and AFTER (the file on disk).
 * Every tap is a real press of the real button (or, on a design page, the page's own "advance" message). After each tap the screen is sampled every 8 ms:
 *   - "on screen": how long from the tap until the next screen is FULLY there (its question text, or its design page loaded AND drawn and visible)
 *   - "blank": the longest stretch with NOTHING on screen (no text, no drawn page): the black/white screens
 *   - "built": how many times that page's WebView was built from nothing (a prewarmed page thrown away and built again counts twice)
 * Each design page's load time in the simulator is what that page really costs to load and draw (scripts/measure-onb-pages.js: Chromium, CPU x4) + 300 ms for
 * the phone to create the WebView itself. A question's own fade (out 120 ms, then in) is part of the normal transition and counts in "on screen" for both.
 * Writes .scratch/onb-speed.json and prints the before/after table.
 */
const fs = require('fs'), path = require('path');
const { execSync } = require('child_process');
const Module = require('module');
const ts = require('typescript');
const S = require('./lib/rn-sim.js');
const ROOT = path.join(__dirname, '..');
S.install();
const React = require('react');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };

const timesFile = path.join(ROOT, '.scratch', 'onb-page-times.json');
if (!fs.existsSync(timesFile)) execSync('node ' + JSON.stringify(path.join(__dirname, 'measure-onb-pages.js')), { stdio: 'inherit' });
const PAGE_MS = JSON.parse(fs.readFileSync(timesFile, 'utf8'));
const FILE_KEY = { 'plancomp.html': 'giveVsWithout', 'goalpace.html': 'goalPace', 'realistictarget.html': 'giveRealisticTarget', 'goodhandsv2.html': 'giveGoodHands', 'meetcue.html': 'meetCue', 'formconfidence.html': 'formConfidence', 'notalone.html': 'notAlone', 'startingpoint.html': 'startingPoint', 'strengthassesment.html': 'strengthAssessment', 'rankrevealreel.html': 'rankReveal', 'goodhands.html': 'thankYou', 'readytobuild.html': 'readyToBuild', 'generateplan.html': 'generatePlan', 'planisreadynow.html': 'planReady', 'trialreminder.html': 'trialTimeline', 'paywallv2.html': 'paywall' };
const WEBVIEW_CREATE_MS = 300;
const keyOfPage = (pg) => FILE_KEY[String(pg).replace(/^html:/, '')] || String(pg);
S.SIM.loadMsFor = (pg) => (PAGE_MS[keyOfPage(pg)] || 350) + WEBVIEW_CREATE_MS;

function loadOnboarding(variant) {
  const file = path.join(ROOT, 'app', variant === 'before' ? 'onboarding.before-sim.tsx' : 'onboarding.tsx');
  const src = variant === 'before' ? execSync('git show c57ed59~1:app/onboarding.tsx', { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString() : fs.readFileSync(path.join(ROOT, 'app', 'onboarding.tsx'), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file }).outputText;
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(js, file);   // compiled in memory: no file is written (the "before" file never exists on disk)
  return m.exports.default;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DWELL_MS = 1000;
async function runFlow(variant) {
  S.SIM.webviews = [];
  const Onb = loadOnboarding(variant);
  const r = S.makeRenderer();
  r.render(React.createElement(Onb));
  await sleep(300);
  const C = r.container;
  const visText = () => S.all(C).filter((n) => n.type === '#text' && S.visible(n)).map((n) => n.text.trim()).filter(Boolean);
  const shownPages = () => S.shownWebViews(C).filter((w) => w.drawnAt > 0 || w.revealedBySim);
  const snapshot = () => ({ text: visText(), pages: shownPages().map((w) => keyOfPage(w.page)) });
  const rows = [];
  // run one action and wait until `done(snapshot)` holds
  // a person looks at each screen before tapping (a quick one: 1 s), so pages that load ahead have that time
  async function act(label, kind, fn, done, maxMs = 9000) {
    const t0 = Date.now(); fn();
    let blankStart = null, blankMax = 0, shownAt = null;
    while (Date.now() - t0 < maxMs) {
      await sleep(8);
      const sn = snapshot();
      const blank = !sn.pages.length && !sn.text.length;
      if (blank) { if (blankStart == null) blankStart = Date.now(); blankMax = Math.max(blankMax, Date.now() - blankStart); } else blankStart = null;
      if (done(sn)) { shownAt = Date.now() - t0; break; }
    }
    // two taps start a designed 1.9 s progress bar first ("Reviewing your responses", "Reading your answers"): not loading time, taken out
    const designed = /time of day|Reading your answers/.test(label) ? 1900 : 0;
    const row = { screen: label, kind, shownMs: shownAt == null ? null : Math.max(0, shownAt - designed), blankMs: blankMax, designed };
    rows.push(row);
    return row;
  }
  const pressFirstOption = () => {
    const ps = S.pressables(C).filter((n) => S.visible(n) && !/^(Continue|Skip|)$/.test(S.textOf(n).trim()) && !/Sign In|skip to rank/.test(S.textOf(n)));
    if (ps.length) ps[0].props.onPress({});
  };
  const continueEnabled = () => S.pressables(C).some((n) => S.visible(n) && S.textOf(n).trim() === 'Continue' && !n.props.disabled);
  const webAdvance = (key) => { const w = S.shownWebViews(C).find((x) => keyOfPage(x.page) === key); if (!w) throw new Error('page not on screen: ' + key + ' | shown: ' + JSON.stringify(snapshot())); w.props.onMessage({ nativeEvent: { data: 'advance' } }); };

  // Welcome -> first question
  await act('Welcome -> first question', 'question', () => S.press(C, 'Get Started'), (sn) => sn.text.some((t) => /What.s your.sex/.test(t)));
  // the question flow: answer whatever is on screen until the starting-point page
  const seen = new Set();
  let ghost = null;
  for (let guard = 0; guard < 60; guard++) {
    await sleep(DWELL_MS);
    // once: a page loaded ahead (hidden) says "advance" (its own timer, a stray tap): the flow must not move
    if (variant === 'after' && !ghost && !snapshot().pages.length) {
      const hidden = S.SIM.webviews.filter((w) => !w.gone && w.drawnAt && !S.shownWebViews(C).includes(w));
      if (hidden.length) {
        const b0 = JSON.stringify(snapshot());
        hidden.forEach((w) => { w.props.onMessage({ nativeEvent: { data: 'advance' } }); w.props.onMessage({ nativeEvent: { data: 'onbback' } }); });
        await sleep(300);
        ghost = { pages: hidden.map((w) => keyOfPage(w.page)), same: JSON.stringify(snapshot()) === b0 };
      }
    }
    const sn = snapshot();
    const page = sn.pages[0];
    if (page === 'startingPoint') break;
    const prevQ = sn.text.find((t) => /\?$|\?\n|^How |^What |^Where |^Do |^Have |^Any |^Equipment|^Anything/.test(t));
    let label, kind, fn;
    if (page) { label = page; kind = 'page'; fn = () => webAdvance(page); }
    else {
      if (!continueEnabled()) { pressFirstOption(); await sleep(30); }
      label = 'after "' + (prevQ || sn.text[1] || '?').replace(/\s+/g, ' ').slice(0, 44) + '"'; kind = 'question';
      fn = () => S.press(C, 'Continue');
    }
    const before = JSON.stringify(sn);
    // next screen: a different question text or a drawn page that was not on screen before
    const row = await act(label, kind, fn, (n) => {
      const s2 = JSON.stringify(n); if (s2 === before) return false;
      if (n.pages.length) return n.pages[0] !== page;
      const q = n.text.find((t) => /\?$|\?\n|^How |^What |^Where |^Do |^Have |^Any |^Equipment|^Anything/.test(t));
      return !!q && q !== prevQ && !n.text.some((t) => /Reviewing your responses/.test(t));
    }, 12000);
    // name the row by where it LANDED
    const after = snapshot();
    row.to = after.pages[0] ? after.pages[0] : (after.text.find((t) => /\?/.test(t)) || after.text[0] || '').replace(/\s+/g, ' ').slice(0, 44);
    if (seen.has(row.to + '|' + label)) break; seen.add(row.to + '|' + label);
  }
  const rank = async (label, fn, done) => { await sleep(DWELL_MS); const row = await act(label, 'page', fn, done, 12000); row.to = snapshot().pages[0] || snapshot().text[0]; if (row.shownMs == null) console.log('      (did not arrive) ' + label + ' -> on screen: ' + JSON.stringify(snapshot()) + ' webviews: ' + S.SIM.webviews.filter((w) => !w.gone).map((w) => keyOfPage(w.page) + (w.drawnAt ? '+' : '-')).join(',')); return row; };
  await rank('startingPoint', () => webAdvance('startingPoint'), (n) => n.text.some((t) => /FormPal has ranks/.test(t)));
  await rank('rank wheel ("FormPal has ranks")', () => S.press(C, 'Continue'), (n) => n.pages[0] === 'strengthAssessment');
  await rank('strengthAssessment ("Reading your answers" bar taken out)', () => webAdvance('strengthAssessment'), (n) => n.pages[0] === 'rankReveal');
  await rank('rankReveal', () => webAdvance('rankReveal'), (n) => n.pages[0] === 'thankYou');
  await rank('thankYou', () => webAdvance('thankYou'), (n) => n.text.some((t) => /Connect(?: Apple Health|\s+to\s+Apple Health)/.test(t) || /Apple\s+Health/.test(t)) && !n.pages.length);
  await rank('connect Apple Health', () => S.press(C, S.pressables(C).some((n) => S.visible(n) && S.textOf(n).trim() === 'Not now') ? 'Not now' : 'Continue'), (n) => n.pages[0] === 'readyToBuild');
  await rank('readyToBuild', () => webAdvance('readyToBuild'), (n) => n.pages[0] === 'generatePlan');
  await rank('generatePlan', () => webAdvance('generatePlan'), (n) => n.pages[0] === 'planReady');
  await rank('planReady', () => webAdvance('planReady'), (n) => !n.pages.length && n.text.length > 0);
  const built = {};
  S.SIM.webviews.forEach((w) => { const k = keyOfPage(w.page); built[k] = (built[k] || 0) + 1; });
  r.render(null);
  return { rows, built, ghost };
}

(async () => {
  // the simulator's WebView: load time per page
  const origLoad = S.SIM.LOAD_MS;
  const res = {};
  for (const v of ['before', 'after']) {
    console.log(`--- ${v} ---`);
    res[v] = await runFlow(v);
  }
  S.SIM.LOAD_MS = origLoad;
  // the table: by screen
  const fmt = (x) => (x == null ? 'never' : x + ' ms');
  console.log('\n  screen (the tap)                                       | before: on screen / blank | after: on screen / blank');
  const n = Math.max(res.before.rows.length, res.after.rows.length);
  const table = [];
  for (let i = 0; i < n; i++) {
    const a = res.before.rows[i], b = res.after.rows[i];
    const name = ((b || a).screen + ' -> ' + ((b || a).to || '')).slice(0, 54);
    table.push({ name, before: a, after: b });
    console.log(`  ${name.padEnd(54)} | ${fmt(a && a.shownMs).padStart(8)} / ${fmt(a && a.blankMs).padStart(7)}       | ${fmt(b && b.shownMs).padStart(8)} / ${fmt(b && b.blankMs).padStart(7)}`);
  }
  console.log('  built (times each page was built):', 'before', JSON.stringify(res.before.built), '\n                                      after ', JSON.stringify(res.after.built));
  fs.writeFileSync(path.join(ROOT, '.scratch', 'onb-speed.json'), JSON.stringify({ table, built: { before: res.before.built, after: res.after.built }, pageMs: PAGE_MS }, null, 1));
  const A = res.after.rows;
  const pageRows = A.filter((x) => x.kind === 'page' || /plancomp|goalPace|meetCue|notAlone/.test(x.to || ''));
  check('AFTER: the whole flow runs from Welcome to past the plan page (every screen reached)', A.length >= 30 && A.every((x) => x.shownMs != null), JSON.stringify(A.filter((x) => x.shownMs == null)));
  const toPage = A.filter((x) => /^[a-zA-Z]+$/.test(x.to || '') && x.to !== 'Continue');
  check('AFTER: every design page is on screen within 150 ms of the tap (counted from the tap; a question\'s own fade-out is in it)', toPage.every((x) => x.shownMs <= 150), JSON.stringify(toPage.filter((x) => x.shownMs > 150)));
  check('AFTER: no blank (black/white) moment longer than one frame anywhere in the flow', A.every((x) => x.blankMs <= 17), JSON.stringify(A.filter((x) => x.blankMs > 17)));
  check('AFTER: no design page is built twice on the way through (prewarmed pages are kept, never thrown away and rebuilt)', Object.values(res.after.built).every((c) => c === 1), JSON.stringify(res.after.built));
  check('AFTER: a page loaded ahead (hidden) cannot move the flow: its "advance" / back messages are ignored', res.after.ghost && res.after.ghost.same, JSON.stringify(res.after.ghost));
  const slowBefore = res.before.rows.filter((x) => x.shownMs == null || x.shownMs > 150 || x.blankMs > 17).length;
  check('BEFORE reproduces Ari\'s report: several pages late / blank on arrival', slowBefore >= 5, String(slowBefore));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
