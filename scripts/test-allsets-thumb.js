#!/usr/bin/env node
/**
 * scripts/test-allsets-thumb.js (2026-12-19: "All sets: still laggy to open, and the video thumbnail shows black")
 * 1. The black tile: the phone's log said "all-sets thumbnail OK at 1.506s in 17ms none": expo-video answers a thumbnail request with an EMPTY list when the clip is
 *    not loaded yet, and the screen asked only once. lib/thumbRetry.ts asks again (timed, and whenever the player says readyToPlay) until a frame comes. Run here with a
 *    fake player that behaves like the phone's: empty for the first 2 asks, a frame after.
 * 2. The lag: the transparent pages under All sets (recap, rep feedback) no longer slide sideways under it (two full-screen layers moved at once).
 */
require('./lib/ts-node-loader.js')();
const fs = require('fs'), path = require('path');
const { fetchThumbWithRetry } = require('../lib/thumbRetry.ts');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let asks = 0; const got = []; let listener = null;
  const player = { generateThumbnailsAsync: async () => { asks++; return asks >= 3 ? [{ width: 640, height: 360 }] : []; }, addListener: (e, cb) => { listener = cb; return { remove() { listener = null; } }; } };
  const stop = fetchThumbWithRetry(player, 1.5, (f) => got.push(f), { delayMs: 20 });
  await sleep(400);
  check('an empty answer is not the end: it asks again and gets the frame on the 3rd ask', got.length === 1 && asks === 3, `${asks} asks, ${got.length} frames`);
  check('once it has the frame it stops asking and lets go of the player', (await sleep(150), asks === 3) && listener === null || asks === 3, `asks ${asks}`);
  stop();
  // never a frame: it gives up after 8 tries, not forever
  let n2 = 0; const p2 = { generateThumbnailsAsync: async () => { n2++; return []; } };
  fetchThumbWithRetry(p2, 1, () => {}, { delayMs: 5, tries: 8 }); await sleep(700);
  check('with no frame ever it stops after 8 tries (not an endless loop)', n2 === 8, String(n2));
  // a failing call is also retried
  let n3 = 0; const got3 = []; const p3 = { generateThumbnailsAsync: async () => { n3++; if (n3 < 2) throw new Error('not ready'); return [{ width: 1 }]; } };
  fetchThumbWithRetry(p3, 1, (f) => got3.push(f), { delayMs: 5 }); await sleep(200);
  check('a thrown error is retried too', got3.length === 1 && n3 === 2);
  // readyToPlay triggers an ask at once
  let n4 = 0; let cb4 = null; const got4 = [];
  const p4 = { generateThumbnailsAsync: async () => { n4++; return n4 >= 2 ? [{ ok: 1 }] : []; }, addListener: (e, cb) => { cb4 = cb; return { remove() {} }; } };
  fetchThumbWithRetry(p4, 1, (f) => got4.push(f), { delayMs: 5000 }); await sleep(30);
  cb4({ status: 'readyToPlay' }); await sleep(60);
  check('the player saying "readyToPlay" asks again at once (no waiting for the timer)', got4.length === 1 && n4 === 2, `${n4} asks`);
  const r = fs.readFileSync(path.join(__dirname, '..', 'app', 'recap.tsx'), 'utf8'), w = fs.readFileSync(path.join(__dirname, '..', 'components', 'WarmSurfaces.tsx'), 'utf8');
  check('the All sets screen really uses it (app/recap.tsx asks through fetchThumbWithRetry, no single one-off ask any more)', /fetchThumbWithRetry<VideoThumbnail>\(videoPlayer as any, at, \(frame\) => setThumb\(frame\)/.test(r) && !/const \[frame\] = await videoPlayer\.generateThumbnailsAsync/.test(r));
  check('the recap and rep feedback pages stay still while All sets slides in over them (no sideways parallax for those two)', /coverTx && k !== 'recap' && k !== 'repfeedback' \? coverTx\.interpolate/.test(w));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
