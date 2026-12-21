#!/usr/bin/env node
/**
 * scripts/sweep-web-pages.js  (2026-12-19: "FULL APP SWEEP ... press every button, open and close every sheet")
 * Opens EVERY design page the app shows (the four tabs, Create workout, My workouts, Log a session, every onboarding page, the paywall pages) in Chromium with the exact
 * scripts the app injects, then CLICKS EVERY clickable thing on it (buttons, links, anything with a pointer cursor or a click handler), one after the other, on the same
 * open page (so sheets open and close as they do for a person). Looks for:
 *   - a script error on the page (pageerror) caused by the click or by drawing the page
 *   - a page that loses its content (the root becomes empty) after a click
 *   - a click that tries to leave the page (the design files' dead prototype links)
 * Messages the page posts to the app are counted (what the app would receive). Writes .scratch/sweep-web.json, prints a table, exit 1 on a real failure.
 * The page code is the real one; the app side (what the native screen does with a message) is covered by the other tests and by sweep-native-screens.js.
 */
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const Module = require('module'); const origLoad = Module._load;
Module._load = function (r) { if (/constants\/api$/.test(r)) return { MYPAL_API_URL: 'x' }; if (r === 'expo-asset') return { Asset: {} }; return origLoad.apply(this, arguments); };
const OX = require('./lib/onboarding-extract.js'); const E = OX.load();
// per-page scripts the app injects on top (the real source text, run as is)
const EXTRA = { allowcamera: OX.slice('const ALLOW_CAMERA_EXTRA_JS = `', '`;\n').replace(/^const ALLOW_CAMERA_EXTRA_JS = `/, '') };
const results = [];

async function sweep(label, page, msgs, opts = {}) {
  const errs = []; page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 140)));
  const nav = []; page.on('framenavigated', (f) => { if (f === page.mainFrame()) nav.push(f.url()); });
  const sig = () => page.evaluate(() => { const r = document.getElementById('dc-root') || document.body; return (r.innerText || '').length; });
  const total = await page.evaluate(() => {
    const clickable = (el) => { const cs = getComputedStyle(el); return el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' || cs.cursor === 'pointer' || [...el.attributes].some((a) => /on-?click/i.test(a.name)); };
    const all = [...document.querySelectorAll('#dc-root *, body > *')].filter((e) => e.nodeType === 1 && clickable(e) && e.getBoundingClientRect().width > 4 && e.getBoundingClientRect().height > 4);
    // innermost clickable only (a parent whose child is also clickable is reached through the child)
    const leaf = all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
    window.__sweepTargets = leaf.slice(0, 80); return leaf.length;
  });
  const startUrl = page.url(); let clicked = 0, emptied = 0, left = 0;
  for (let i = 0; i < Math.min(total, 80); i++) {
    const before = await sig(); const m0 = msgs.length;
    try { await page.evaluate((k) => { const e = window.__sweepTargets[k]; if (e && e.isConnected) e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }, i); clicked++; } catch (e) { errs.push('click ' + i + ': ' + String(e.message).slice(0, 100)); }
    await page.waitForTimeout(opts.wait ?? 60);
    if (page.url().split('#')[0] !== startUrl.split('#')[0]) { left++; await page.goto(startUrl).catch(() => {}); break; }
    const after = await sig(); if (before > 30 && after < 5) emptied++;
  }
  results.push({ page: label, clickable: total, clicked, posts: msgs.length, errors: errs.length, emptied, left, firstError: errs[0] || null });
}

(async () => {
  const browser = await chromium.launch();
  const ctxPage = async (viewH = 797) => { const p = await browser.newPage({ viewport: { width: 390, height: viewH }, deviceScaleFactor: 1 }); const msgs = []; await p.exposeFunction('__post', (d) => { try { msgs.push(JSON.parse(d)); } catch { msgs.push(String(d)); } }); await p.addInitScript(() => { window.ReactNativeWebView = { postMessage: (d) => window.__post(d) }; }); await p.route(/fonts\.g/, (r) => r.abort()); return { p, msgs }; };
  // ── tabs and sheets ──
  try { const { openHome } = require('./lib/home-harness.js'); const h = await openHome(); await sweep('Home tab', h.page, h.msgs, { wait: 40 }); await h.browser.close(); } catch (e) { results.push({ page: 'Home tab', error: String(e.message).slice(0, 120) }); }
  try {
    const { openProgress, makeData } = require('./lib/progress-harness.js'); const { Muscle } = require('../constants/exercises.ts');
    const mk = (tier) => ({ tier, peakTier: tier, volume: 50, goodRatio: 0.8 });
    const pr = await openProgress(makeData({ tiers: { [Muscle.Shoulders]: mk('bronze'), [Muscle.Chest]: mk('silver'), [Muscle.Quads]: mk('gold') } })); await sweep('Progress tab', pr.page, pr.msgs, { wait: 60 }); await pr.browser.close();
  } catch (e) { results.push({ page: 'Progress tab', error: String(e.message).slice(0, 120) }); }
  try {
    const open = require('./lib/train-open.js'); const now = new Date(2026, 10, 19, 12).getTime(), DAY = 86400000;
    const plan = { id: 'p', profile: { goal: 'general', experience: 'beginner', daysPerWeek: 4, location: 'gym' }, splitType: 'fullBody', currentWorkoutIndex: 0, generatedAt: now - 30 * DAY, progressionState: {}, workouts: [{ id: 'w0', sessionNumber: 1, splitLabel: 'Full body A', rationale: '', exercises: [{ exerciseId: 'squat', displayName: 'Squat', targetSets: 3, targetReps: 10, restSeconds: 60, currentVariationId: 'squat' }], completed: false }] };
    const sessions = [{ ts: now - 3 * DAY, exerciseId: 'squat', displayName: 'Squat', reps: 10, goodReps: 9, pct: 90, formChecked: true }];
    const t = await open(plan, sessions, now); await sweep('Train tab', t.p, t.msgs, { wait: 60 }); await t.b.close();
  } catch (e) { results.push({ page: 'Train tab', error: String(e.message).slice(0, 120) }); }
  try { const pc = require('./lib/prof-common.js'); const o = await pc.open('full'); await sweep('Profile tab', o.p || o.page, o.msgs || [], { wait: 60 }); await (o.b || o.browser).close(); } catch (e) { results.push({ page: 'Profile tab', error: String(e.message).slice(0, 140) }); }
  for (const [kind, name] of [['create', 'Create workout'], ['my', 'My workouts'], ['log', 'Log a session']]) {
    try {
      const { openDesign, catalog, DS } = require('./lib/design-harness.js'); const cat = catalog();
      const data = kind === 'create' ? DS.createWorkoutData(cat) : kind === 'my' ? DS.myWorkoutsData ? DS.myWorkoutsData([], cat) : {} : DS.logSessionData(cat, new Date(2026, 10, 19, 12));
      const d = await openDesign(kind, data); await sweep(name, d.page, d.msgs, { wait: 60 }); await d.browser.close();
    } catch (e) { results.push({ page: name, error: String(e.message).slice(0, 140) }); }
  }
  // ── every onboarding / paywall design page, with the app's own page scripts ──
  const PAGES = { 'Plan comparison': 'plancomp', 'Goal pace': 'goalpace', 'Realistic target': 'realistictarget', 'Good hands': 'goodhandsv2', 'Meet Cue': 'meetcue', 'Form confidence': 'formconfidence', "You're not alone": 'notalone', 'Starting point': 'startingpoint', 'Strength assessment': 'strengthassesment', 'Rank reveal': 'rankrevealreel', 'Thank you': 'goodhands', 'Ready to build': 'readytobuild', 'Building your plan': 'generateplan', 'Plan ready': 'planisreadynow', 'Trial reminder': 'trialreminder', 'Paywall': 'paywallv2', 'Gift offer': 'giftoffer', 'Welcome to FormPal': 'welcometoformpal', 'How it works': 'formpalhowitworks', 'Allow camera': 'allowcamera', 'Ready to train': 'readytotrain' };
  for (const [name, file] of Object.entries(PAGES)) {
    try {
      const { p, msgs } = await ctxPage(); await p.addInitScript(E.VIEWPORT_JS);
      await p.goto(pathToFileURL(path.join(ROOT, 'assets', 'app screens', file + '.html')).href, { waitUntil: 'load' });
      await p.waitForSelector('#dc-root', { timeout: 12000 }).catch(() => {}); await p.waitForTimeout(500);
      await p.evaluate(E.DC_PAGE_INJECT).catch(() => {}); if (EXTRA[file]) await p.evaluate(EXTRA[file]); await p.waitForTimeout(900);
      await sweep(name, p, msgs, { wait: 30 }); await p.close();
    } catch (e) { results.push({ page: name, error: String(e.message).slice(0, 120) }); }
  }
  await browser.close();
  fs.writeFileSync(path.join(ROOT, '.scratch', 'sweep-web.json'), JSON.stringify(results, null, 1));
  let bad = 0;
  console.log('page'.padEnd(24) + 'clickable  clicked  posts  errors  emptied  left');
  for (const r of results) {
    if (r.error) { bad++; console.log(r.page.padEnd(24) + 'COULD NOT OPEN: ' + r.error); continue; }
    if (r.errors || r.emptied || r.left) bad++;
    console.log(r.page.padEnd(24) + String(r.clickable).padEnd(11) + String(r.clicked).padEnd(9) + String(r.posts).padEnd(7) + String(r.errors).padEnd(8) + String(r.emptied).padEnd(9) + String(r.left) + (r.firstError ? '   ' + r.firstError : ''));
  }
  console.log(bad ? `${bad} page(s) with problems` : 'ALL PAGES: every clickable thing clicked, no errors, nothing emptied');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
