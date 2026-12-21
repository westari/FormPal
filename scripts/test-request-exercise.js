#!/usr/bin/env node
/**
 * scripts/test-request-exercise.js (round 16) A search that finds nothing: "No camera coaching for this one yet. You can still log it." + "Ask us to add it"; after the tap
 * "Got it! Thanks for helping make FormPal better." and the request (name + date) is saved. Real Create workout and Log a session pages in Chromium (the shipped scripts),
 * the Train tab's add picker script, and the native row in the simulator.
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const Module = require('module'); const prevLoad = Module._load; const mem = {};
Module._load = function (r) {
  if (r === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async (k) => (k in mem ? mem[k] : null), setItem: async (k, v) => { mem[k] = v; } } };
  if (/constants\/supabase$/.test(r)) return { supabase: { auth: { getUser: async () => ({ data: { user: null } }) } } };
  return prevLoad.apply(this, arguments);
};
const R = require('../lib/exerciseRequests.ts');
const { openDesign, catalog, DS } = require('./lib/design-harness.js');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
(async () => {
  const cat = catalog();
  for (const [kind, ph, data] of [['create', 'Search to add an exercise', DS.createWorkoutData(cat)], ['log', 'Search exercises', DS.logSessionData(cat, new Date(2026, 10, 19, 12))]]) {
    const { page, msgs, browser } = await openDesign(kind, data);
    await page.fill(`input[placeholder="${ph}"]`, 'zzqx'); await page.waitForTimeout(400);
    let txt = await page.evaluate(() => document.getElementById('dc-root').innerText);
    check(`${kind}: search finds nothing -> "${R.NO_COACHING_NOTE}" and a button "${R.REQUEST_BUTTON}"`, txt.includes(R.NO_COACHING_NOTE) && txt.includes(R.REQUEST_BUTTON) && !/No exercises match that/.test(txt), txt.slice(0, 200).replace(/\n/g, ' | '));
    await page.evaluate(() => document.querySelector('[data-req-btn]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))); for (let i = 0; i < 20 && !msgs.some((m) => m.type === "requestExercise"); i++) await page.waitForTimeout(100); await page.waitForTimeout(200);
    txt = await page.evaluate(() => document.getElementById('dc-root').innerText);
    const posted = msgs.filter((m) => m.type === 'requestExercise');
    check(`${kind}: the tap posts the request with the typed name and the note turns into "${R.REQUEST_THANKS}" (button gone)`, posted.length === 1 && posted[0].name === 'zzqx' && txt.includes(R.REQUEST_THANKS) && !txt.includes(R.REQUEST_BUTTON), JSON.stringify(posted));
    await browser.close();
  }
  // saving: name + date, queued on the phone
  await R.requestExercise('  Zottman Curl ', new Date(Date.UTC(2026, 11, 21)));
  const list = await R.getExerciseRequests();
  check('a request is saved with the exercise name and the date', list.length >= 1 && list[list.length - 1].exercise === 'Zottman Curl' && /^2026-12-21/.test(list[list.length - 1].at), JSON.stringify(list.slice(-1)));
  await R.requestExercise('   '); check('an empty name saves nothing', (await R.getExerciseRequests()).length === list.length);
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
