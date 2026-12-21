#!/usr/bin/env node
// Prints sample inputs and the starting rank each gets, BEFORE (git HEAD~ of this round: round 16 code) and AFTER (the working file). Used for the report table.
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path'); const ts = require('typescript'); const cp = require('child_process');
const load = (src) => { src = src.split('\r\n').join('\n');
  const slice = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + from.length); return src.slice(a, b); };
  const code = slice('const DURATION_YEARS', '};') + '};\n' + slice('function getRealFormPct', '// Tells rankrevealwheel');
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2019 } }).outputText.replace(/^"use strict";?/m, '');
  return new Function(js + '\nreturn {computeRank};')().computeRank; };
const NEW = load(fs.readFileSync(path.join(__dirname, '..', 'app', 'onboarding.tsx'), 'utf8'));
const OLD = load(cp.execSync('git show 251b599:app/onboarding.tsx', { cwd: path.join(__dirname, '..'), maxBuffer: 1 << 28 }).toString('utf8'));
const S = (p, l, q, d) => ({ pushup: { reps: p }, pullup: { reps: l }, squat: { reps: q }, deadlift: d || { weight: 0, reps: 0 } });
const samples = [
  ['Ari\'s case: Intermediate, 2-5 yrs, 10 push-ups, 10 pull-ups, 40 squats, no deadlift', { experience: 'Intermediate', trainDuration: '1-2 years', weight: 180, strength: S(10, 10, 40) }],
  ['Total beginner, everything 0', { experience: 'Beginner', weight: 170, strength: S(0, 0, 0) }],
  ['Skipped the whole strength test, Beginner', { experience: 'Beginner', weight: 170 }],
  ['Beginner, 5 push-ups, 0 pull-ups, 15 squats', { experience: 'Beginner', weight: 170, strength: S(5, 0, 15) }],
  ['Beginner, 13 push-ups, 3 pull-ups, 30 squats', { experience: 'Beginner', weight: 180, strength: S(13, 3, 30) }],
  ['Some experience, 20 push-ups, 5 pull-ups, 30 squats, deadlift 1x bodyweight', { experience: 'Some experience', weight: 180, strength: S(20, 5, 30, { weight: 180, reps: 5 }) }],
  ['Intermediate, 25 push-ups, 8 pull-ups, 30 squats, deadlift 1.5x', { experience: 'Intermediate', trainDuration: '2-5 years', weight: 180, strength: S(25, 8, 30, { weight: 270, reps: 5 }) }],
  ['Intermediate, 40 push-ups, 15 pull-ups, 50 squats, deadlift 1.5x', { experience: 'Intermediate', trainDuration: '2-5 years', weight: 180, strength: S(40, 15, 50, { weight: 270, reps: 5 }) }],
  ['Advanced, 40 push-ups, 15 pull-ups, 50 squats, deadlift 2x, 5-10 yrs, good form', { experience: 'Advanced', trainDuration: '5-10 years', weight: 180, demoReps: 10, demoGoodReps: 10, strength: S(40, 15, 50, { weight: 360, reps: 3 }) }],
  ['Advanced, only 2 push-ups entered', { experience: 'Advanced', trainDuration: '10+ years', weight: 180, strength: S(2, 0, 0) }],
];
console.log('| # | Input | Before (round 16) | After | Stronger than |\n|---|---|---|---|---|');
samples.forEach(([n, a], i) => { const o = OLD(a), w = NEW(a); console.log(`| ${i + 1} | ${n} | ${o.label} (${o.percentile}%) | ${w.label} | ${w.percentile}% |`); });
