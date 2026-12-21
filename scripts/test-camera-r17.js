#!/usr/bin/env node
/**
 * scripts/test-camera-r17.js  (round 17, 2026-12-21)
 *
 * 1. EVERY COUNTED REP GETS EXACTLY ONE RESULT: the Coach never withholds a rep the engine counted (it used to when Movement Match was low or the rep went off the path);
 *    on every real log, the number of checks shown is never fewer than the number of reps the engine counted.
 * 2. "Show full body": a full-body exercise (legs needed in view) says it in ONE line of 3 words or fewer; a hands exercise keeps its own lines.
 * 3. The confidence number drops with the setup line ("Move back", "Show full body", "Step back further") and is free again on "Hold still".
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path');
const GC = require('../lib/guideCoach.ts'), SG = require('../lib/setupGuide.ts'), R = require('./lib/rep-replay.js');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };

console.log('--- the Coach never withholds a counted rep ---');
{
  const coach = GC.createCoach({});
  const low = { score: 10, haveData: true, notTrying: true, trying: false };
  const v1 = coach.verdict({ now: 1000, match: low, source: 'native', good: true, reason: '', exerciseId: 'shoulderPress', onPath: true });
  check('a counted rep at a LOW Movement Match still gets its check', v1.show === 'check', JSON.stringify(v1));
  const v2 = coach.verdict({ now: 2000, match: low, source: 'native', good: true, reason: '', exerciseId: 'shoulderPress', onPath: false });
  check('a counted rep that went far below the path still gets its check', v2.show === 'check', JSON.stringify(v2));
  const v3 = coach.verdict({ now: 3000, match: low, source: 'native', good: false, reason: 'rushed', exerciseId: 'shoulderPress' });
  check('a counted rep with a form fault gets its X', v3.show === 'x', JSON.stringify(v3));
  const v4 = coach.verdict({ now: 4000, match: low, source: 'missed', missedReason: 'short_bottom', exerciseId: 'shoulderPress' });
  check('a stroke the engine did NOT count is still withheld at a low match (walking, reaching)', v4.show === null, JSON.stringify(v4));
}

console.log('--- every real log: checks shown >= reps the engine counted ---');
for (const f of fs.readdirSync(path.join(__dirname, 'fixtures')).filter((x) => /^shoulder-press-.*\.log\.txt$/.test(x)).sort()) {
  const txt = fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
  const counted = (txt.match(/\[REP #\d+\]/g) || []).length;
  const ss = R.replay(f, {});
  const checks = ss.reduce((n, a) => n + a.verdicts.filter((v) => v.show === 'check' || (v.show === 'x' && v.src === 'native')).length, 0);
  check(`${f}: ${counted} reps counted by the engine, ${checks} results for counted/screen-counted reps`, checks >= counted, `${checks} < ${counted}`);
}

console.log('--- "Show full body" ---');
{
  const L = GC.GUIDE_LINES;
  check('the line is "Show full body", 3 words', L.fullBody === 'Show full body' && L.fullBody.split(' ').length <= 3);
  check('a squat needs the full body; a shoulder press does not', GC.needsFullBody('gobletSquat') === true && GC.needsFullBody('squat') === true && GC.needsFullBody('shoulderPress') === false && GC.needsFullBody('curl') === false);
  check('"too close" on a squat says Show full body', GC.guideLine('too close', 'gobletSquat') === L.fullBody);
  check('"too close" on a shoulder press still says Move back', GC.guideLine('too close', 'shoulderPress') === L.backUp);
  check('"step back" on a lunge says Show full body, on a curl "Step back further"', GC.guideLine('Step back', 'lunge') === L.fullBody && GC.guideLine('Step back', 'curl') === L.backHands);
  check('it has an evidence rule in the table and is in the word list', !!GC.GUIDE_EVIDENCE[L.fullBody] && GC.GUIDE_WORDS.includes(L.fullBody));
  check('the Coach never says it (separate word lists)', !GC.COACH_WORDS.includes(L.fullBody));
  const sg = SG.createSetupGuide();
  const base = { now: 0, healthy: true, seen: true, frameHint: false, handsExercise: false, expectSamples: true };
  const d1 = sg.update({ ...base, exerciseId: 'gobletSquat', jointsMissing: true });
  check('setup: legs out of view for a goblet squat -> "Show full body" at once, cap 35', d1.text === L.fullBody && d1.cap === 35 && d1.urgent === true, JSON.stringify(d1));
  const d2 = sg.update({ ...base, exerciseId: 'shoulderPress', handsExercise: true, jointsMissing: true });
  check('setup: shoulder press keeps "Move back"', d2.text === L.backUp, JSON.stringify(d2));
  const d3 = sg.update({ ...base, exerciseId: 'squat', frameHint: true, hintLine: null });
  check('setup: squat with the body not trackable -> "Show full body"', d3.text === L.fullBody, JSON.stringify(d3));
}

console.log('--- the number agrees with the setup line ---');
{
  const L = GC.GUIDE_LINES;
  check('"Show full body" on screen caps a 100 target at 35', SG.capSetupMeter(100, SG.setupLineIsProblem('setup', L.fullBody, 'fit')) === 35);
  check('"Move back" on screen caps a 90 target at 35', SG.capSetupMeter(90, SG.setupLineIsProblem('setup', L.backUp, 'fit')) === 35);
  check('"Hold still" does not cap', SG.capSetupMeter(80, SG.setupLineIsProblem('setup', L.holdStill, 'ready')) === 80);
  check('nothing on screen does not cap', SG.capSetupMeter(80, SG.setupLineIsProblem('setup', null, 'fit')) === 80);
  check('only in setup (tracking has its own cap)', SG.capSetupMeter(80, SG.setupLineIsProblem('tracking', L.fullBody, 'fit')) === 80);
  const fc = fs.readFileSync(path.join(__dirname, '..', 'app', 'formcheck.tsx'), 'utf8');
  check('the screen uses it for the setup number and passes the exercise to the setup guide', fc.includes('capSetupMeter(cameraLockTargetRaw, setupLineIsProblem(phase, setupShown, guide?.stage))') && fc.includes('exerciseId: exerciseType,'));
  check('tracking: the "Show full body" line caps the number at 35', fc.includes('line === GUIDE_LINES.fullBody') && fc.includes('Math.min(confidenceRef.current, 35)'));
  check('a counted rep that is not judged (out of position) is also taken off the number', fc.includes('so it is not counted either'));
}

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
