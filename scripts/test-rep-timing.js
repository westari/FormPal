#!/usr/bin/env node
/**
 * scripts/test-rep-timing.js  (Ari 2026-11-27: "both check and cross still come a bit late. Make them land as the rep finishes.")
// (2026-12-16: the cross timing changed again: see the second half of this file)
 * From the [TIMING] lines of the two real 2026-11-27 logs:
 *   - CROSS: the app sees the metric only about every 0.4 s, and a held cross waited for a reading that showed the arms back, checked on a 0.2 s tick:
 *     125-551 ms after the engine's half-rep event on the phone. The arms were back about 0.2-0.3 s after the event. Now a held cross is checked the moment a
 *     reading arrives AND lands 250 ms after the event unless a reading says the arms are still down at the bottom (lib/verdictTiming.ts).
 *   - CHECK: the engine counted a press 0.3 s after the arms were back (the start-position gate, then 3 confirm frames at ~10 frames a second). The shoulder
 *     presses now need 2 confirm frames (the gate is what stops a mid-rep count): about 0.1 s sooner. That one is native: only the next phone log can show it.
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path');
const P = require('./lib/pipeline.js');
const VT = require('../lib/verdictTiming.ts');
const E = require('../constants/exerciseDefinitions.ts').EXERCISE_DEFINITIONS;
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };
const parse = (l) => { const m = /^(\d\d):(\d\d):(\d\d\.\d+) \S+ \[DEBUG\] (.*)$/.exec(l) || /^(\d\d):(\d\d):(\d\d\.\d+) \S+ (.*)$/.exec(l); return m ? { t: (+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3])) * 1000, line: m[4] } : null; };
const press = { topAngle: 84, repExitThreshold: 58 };

// (2026-12-16) A cross is shown when the arms are back NEAR THE RACK (3 under the highest reading of the last 3 s, at most finishLevel = 80.1 for a press), not at the first
// reading in the start zone (73.6): that fired at the top of a shallow half press. If no reading comes at all it shows after 0.6 s; a reading that shows the arms still on the
// way up holds it for the next one (at most 1.1 s).
const cd = (now, val, extra) => VT.crossDue({ reason: 'short_bottom', at: 0, reached: 62, ...extra }, now, val, press);
check('the cross helper: no reading since the turn = not due before 0.6 s, due at 0.6 s; a reading still at the bottom holds it; a reading on the way up (70, 78) holds it; a reading back near the rack (82) shows it at once; never later than 1.1 s',
  !cd(300, null).due && cd(600, null).due && !cd(700, 63).due && !cd(400, 70).due && !cd(400, 78).due && cd(100, 82).due && cd(1100, 70).due);
check('his own rack counts: resting at 76, the cross shows at a reading of 73.6 or more (rack - 3 = 73, never under the start zone), not only at 80', cd(100, 74, { rest: 76 }).due && !cd(100, 72, { rest: 76 }).due && !cd(100, 74).due);
check('the old rule (the first reading in the start zone, 73.6) is gone: a reading of 74 with an 88 rack does not show it yet', !cd(100, 74, { rest: 88 }).due);

const R = require('./lib/rep-replay.js');
for (const f of ['shoulder-press-2026-11-27b.log.txt', 'shoulder-press-2026-11-27.log.txt', 'shoulder-press-2026-12-16.log.txt']) {
  const B = R.replay(f, { round14: true })[0], A = R.replay(f, {})[0];
  const lags = (r) => r.rows.filter((x) => x.kind === 'half').flatMap((x) => x.lag);
  const avg = (x) => x.length ? Math.round(x.reduce((p, q) => p + q, 0) / x.length) : 0;
  console.log(`  ${f}: crosses, ms after the arms were back near the rack: BEFORE ${lags(B).map(Math.round).join(', ')} (too early: ${B.breaks.early.length}); AFTER ${lags(A).map(Math.round).join(', ')} (too early: ${A.breaks.early.length})`);
  check(`${f}: AFTER no cross is shown while the arms are still on the way up, and every cross lands within 0.35 s of the arms being back near the rack (worst ${Math.max(...lags(A), 0)} ms)`, A.breaks.early.length === 0 && lags(A).every((l) => l <= 350), JSON.stringify(A.breaks.early));
}
const presses = ['shoulderPress', 'overheadPress', 'arnoldPress', 'dumbbellShoulderPress', 'machineShoulderPress'];
check('the shoulder presses confirm the return in 2 frames (was 3), behind the start-position gate', presses.every((id) => E[id].exitConfirmFrames === 2 && E[id].startPositionGate));
check('no other exercise changed its confirm frames', E.squat.exitConfirmFrames === undefined && E.curl.exitConfirmFrames === undefined);
const fc = fs.readFileSync(path.join(__dirname, '..', 'app', 'formcheck.tsx'), 'utf8');
check('the camera screen checks a held cross on every metric reading and on a timer at the expected return time (not only on the 200 ms tick)', fc.includes('restRef.current = { v: vv, at: Date.now() }; } checkHeldCrossRef.current();') && fc.includes('setTimeout(() => checkHeldCrossRef.current(), CROSS_EXPECTED_RETURN_MS + 5);'));
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
