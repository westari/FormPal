#!/usr/bin/env node
/**
 * scripts/test-tab-warmup.js  (2026-12-19: "the Train tab takes about 3 seconds to show, and Progress is slow too")
 * What the phone's log showed: at launch "[TRAIN] focused" never appeared, only on the first tap minutes later, so Train / Progress / Profile only STARTED loading
 * when he first opened them. The tab bar's launch visits were planned on 60 / 90 ms timers; with a busy JS thread those fire in one go, the navigations merge and only
 * the last one (back to Home) happens.
 * Here the REAL tab bar (components/GlassTabBar.tsx) runs in the React Native simulator against a fake navigator that behaves like the phone: a navigation only
 * "shows" the tab, the tab's page loads for LOAD_MS after it is first shown, and a navigation to the SAME moment as another one is merged (only the last wins).
 * Checked: every tab is shown at launch and drawn before the cover lifts; then every tab is ready, so the first real tap is instant.
 */
const Module = require('module');
const React = require('react');
const S = require('./lib/rn-sim.js');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const LG = { __esModule: true, default: (p) => React.createElement('View', p), GLASS_SUPPORTED: false, LiquidGlassButton: (p) => React.createElement('Pressable', p, p.children) };
S.MOCKS['expo-symbols'] = { SymbolView: () => null };
S.install();
const prev = Module._load;
Module._load = function (r) { if (/components\/LiquidGlass$/.test(r)) return LG; return prev.apply(this, arguments); };
const TR = require('../lib/tabReady.ts');
const GlassTabBar = require('../components/GlassTabBar.tsx').default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOAD_MS = { index: 0, train: 700, progress: 600, profile: 500 };   // a page's load time once its tab is first on screen (index is up at launch)

(async () => {
  const names = ['index', 'train', 'plus', 'progress', 'profile'];
  const routes = names.map((n) => ({ key: n, name: n }));
  let index = 0; const shown = new Set(['index']); const navs = []; const log = [];
  let pending = null;       // merged navigations: only the last one in a burst applies (what the busy phone did)
  const t0 = Date.now();
  TR.markTabReady('index');
  const state = () => ({ index, routes, routeNames: names, type: 'tab', key: 't', stale: false, history: [] });
  const navigation = {
    navigate: (n) => {
      navs.push(n);
      pending = n; queueMicrotask(() => { if (!pending) return; const to = pending; pending = null; index = names.indexOf(to); rerender(); if (!shown.has(to)) { shown.add(to); log.push(to + ' first shown at ' + (Date.now() - t0)); setTimeout(() => { TR.markTabReady(to); log.push(to + ' drawn at ' + (Date.now() - t0)); }, LOAD_MS[to] || 300); } });
    },
    emit: () => ({ defaultPrevented: false }),
  };
  const r = S.makeRenderer();
  const rerender = () => r.render(React.createElement(GlassTabBar, { state: state(), navigation, descriptors: {}, insets: { top: 0, bottom: 34, left: 0, right: 0 } }));
  rerender();
  await sleep(6500);
  console.log('      ' + log.join(' | '));
  check('every other tab is SHOWN at launch (Train, Progress, Profile): the old timers never got there', ['train', 'progress', 'profile'].every((n) => shown.has(n)), JSON.stringify([...shown]));
  check('each visit waits for the page: Train drawn, then Progress, then Profile (one after the other, in order)', navs.slice(0, 3).join() === 'train,progress,profile', navs.join());
  check('all four pages are drawn after the launch visits, before any tap', TR.allTabsReady());
  check('and it comes back to Home at the end', navs[navs.length - 1] === 'index' && index === 0, navs.join());
  const lift = log.filter((l) => /drawn at/.test(l)).map((l) => +/at (\d+)/.exec(l)[1]);
  check('the whole warm-up takes about the sum of the page loads (under 3.5 s here), not minutes', Math.max(...lift) < 3500, JSON.stringify(lift));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
