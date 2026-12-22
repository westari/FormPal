#!/usr/bin/env node
/**
 * scripts/test-strength-capture.js  (Ari 2026-12-16: "13 push-ups, 3 pull-ups and 30 squats gave Bronze I. By computeRank that should be about Bronze III.")
 *
 * Bronze I only happens when strengthPoints() is 0, i.e. the strength page's numbers never reached the app. This drives the REAL strengthassesment.html in Chromium
 * with real gestures (mouse wheel on the value wheel, taps on the arrow, the "Not sure" button), with the capture script the app ships (extracted from
 * app/onboarding.tsx) and with the OLD one (git HEAD of the day before), and feeds what the page POSTED into the app's real computeRank (extracted from
 * app/onboarding.tsx too).
 */
const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');
require('./lib/ts-node-loader.js')();
const E = require('./lib/onboarding-extract.js');
const { drive } = require('./lib/strength-drive.js');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'app', 'onboarding.tsx'), 'utf8').split('\r\n').join('\n');
const grabJs = (src) => { const a = src.indexOf('const STRENGTH_CAPTURE_JS = `'), b = src.indexOf('\n`;', a); return new Function(src.slice(a, b + 3).replace('const STRENGTH_CAPTURE_JS', 'var STRENGTH_CAPTURE_JS') + '\nreturn STRENGTH_CAPTURE_JS;')(); };
const NEW = grabJs(SRC);
// the app's rank code, as shipped
const rankCode = E.slice('const DURATION_YEARS', '};') + '};\n' + E.slice('function getRealFormPct', '// Tells rankrevealwheel');   // (includes strengthPoints, RANK_PERCENTILE, computeRank)
const ts = require('typescript');
const { computeRank, strengthPoints } = (() => { const module = { exports: {} }; return new Function('module', ts.transpileModule(rankCode + '\nmodule.exports = { computeRank, strengthPoints };', { compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2019 } }).outputText + '\nreturn module.exports;')(module); })();
const lastVals = (posts) => { const l = posts.filter((p) => p.indexOf('savals:') === 0).pop(); return l ? JSON.parse(l.slice(7)) : undefined; };

(async () => {
  // Ari's numbers
  const plan = [{ wheels: [13] }, { wheels: [3] }, { wheels: [30] }, { wheels: [0, 0] }];
  const oldHead = (() => { try { return grabJs(execSync('git show 27293cf:app/onboarding.tsx', { maxBuffer: 1e8, cwd: path.join(__dirname, '..') }).toString()); } catch (e) { return null; } })();
  if (oldHead) {
    const postsOld = await drive(oldHead, plan);
    const vOld = lastVals(postsOld);
    const rOld = computeRank({ experience: 'Beginner', weight: 180, strength: vOld });
    check('BEFORE: the old capture script posted NOTHING for 13 push-ups, 3 pull-ups and 30 squats, so the rank was Bronze I', vOld === undefined && rOld.label === 'Bronze I', JSON.stringify({ vOld, rank: rOld.label, posts: postsOld }));
  } else console.log('(the old script could not be read from git here: BEFORE not shown)');

  const posts = await drive(NEW, plan, { screenshot: path.join(__dirname, '..', '.scratch', 'strength-after.png') });
  const v = lastVals(posts);
  check('AFTER: the page reports exactly what he entered: 13 push-ups, 3 pull-ups, 30 squats, no deadlift', v && v.pushup.reps === 13 && v.pullup.reps === 3 && v.squat.reps === 30 && v.deadlift.weight === 0 && v.deadlift.reps === 0, JSON.stringify(v));
  check('AFTER: it posts when the numbers SETTLE, not on every wheel tick (46 ticks here, a handful of messages: each message redraws the whole onboarding screen)', posts.filter((p) => p.indexOf('savals:') === 0).length <= 6, String(posts.filter((p) => p.indexOf('savals:') === 0).length));
  const base = { experience: 'Beginner', weight: 180, strength: v };
  const r = computeRank(base);
  check(`AFTER: the starting rank is NOT Bronze I (strength points ${strengthPoints(base)}, rank ${r.label}): about Bronze II (retuned 2026-12-21: normal numbers land in Bronze), as computeRank says for these numbers`, strengthPoints(base) === 4 && r.label !== 'Bronze I' && r.label === 'Bronze II', JSON.stringify({ pts: strengthPoints(base), rank: r.label }));
  check('and nothing entered still gives Bronze I (skipping never fakes a rank)', computeRank({ experience: 'Beginner', weight: 180, strength: { pushup: { reps: 0 }, pullup: { reps: 0 }, squat: { reps: 0 }, deadlift: { weight: 0, reps: 0 } } }).label === 'Bronze I');

  // a stronger set incl. the deadlift (two wheels: weight in 5 lb steps, then reps), entered through the real wheels
  const posts2 = await drive(NEW, [{ wheels: [30] }, { wheels: [10] }, { wheels: [40] }, { wheels: [36, 5] }]);
  const v2 = lastVals(posts2);
  check('AFTER: the deadlift numbers come through too (weight on one wheel, reps on the other)', v2 && v2.pushup.reps === 30 && v2.pullup.reps === 10 && v2.squat.reps === 40 && v2.deadlift.weight === 180 && v2.deadlift.reps === 5, JSON.stringify(v2));
  const r2 = computeRank({ experience: 'Beginner', weight: 180, strength: v2 });
  check(`AFTER: a stronger set gives a higher rank than Ari's (${r2.label})`, r2.idx > r.idx, r2.label);

  // "Not sure" counts as nothing for that move
  const posts3 = await drive(NEW, [{ wheels: [13] }, { wheels: [], unsure: true }, { wheels: [30] }, { wheels: [0, 0] }]);
  const v3 = lastVals(posts3);
  check('"Not sure" on a move counts as 0 for that move (and the other moves still come through)', v3 && v3.pushup.reps === 13 && v3.pullup.reps === 0 && v3.squat.reps === 30, JSON.stringify(v3));

  // the app side
  check('the app hands the posted numbers to answers.strength, which computeRank reads: onStrengthVals -> setAnswers({ strength: vals })', SRC.includes("onStrengthVals: (vals) => setAnswers((a) => ({ ...a, strength: vals }))") && SRC.includes("if (m.indexOf('savals:') === 0)"));
  check('the capture is installed on the strength page (injected with the page, and no DOM reading by colour or font size any more)', SRC.includes("htmlKey === 'strengthAssessment' ? STRENGTH_CAPTURE_JS : undefined") && !SRC.includes("cs.color === 'rgb(17, 17, 20)'"));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
