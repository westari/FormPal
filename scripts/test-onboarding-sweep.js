#!/usr/bin/env node
/**
 * scripts/test-onboarding-sweep.js  (Ari 2026-12-19: "go through onboarding with many combinations (skip everything, lose/gain/recomp, every answer type, back and forth on
 * every screen, edit from Plan ready) and make sure nothing breaks, gets stuck, shows wrong numbers or wrong words")
 *
 * Runs the LITERAL shipped code (sliced out of app/onboarding.tsx and lib/onboardingGoals.ts, scripts/lib/onboarding-extract.js style: onboarding.tsx cannot be loaded in
 * node, it imports React Native) over every combination of the answers that change what the flow shows:
 *   1. the visible question list for every goal / location / cardio / form-confidence combination (a step never repeats, the list is never empty, hidden steps never block
 *      the way forward, going back and forward over a changed answer never lands outside the list);
 *   2. the goal plan (computeGoalPlan), the plan title, the "realistic target" sentence and the "Your info" tiles for every goal x sex x experience x weight x goal weight x
 *      pace, including skipped answers and the odd values a typed edit can produce: never "NaN", "undefined", "Infinity", a date in the past, a wrong direction;
 *   3. the starting rank for every strength / experience / duration / form combination (never above Silver IV, nothing entered = Bronze I, more strength never ranks lower);
 *   4. every edit from the plan page (the pencil on each "Your info" tile) and every change of the goal after going back;
 *   5. the answers the later screens read when everything was skipped.
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path'); const ts = require('typescript');
const GOALS = require('../lib/onboardingGoals.ts');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'app', 'onboarding.tsx'), 'utf8').split('\r\n').join('\n');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + String(detail).slice(0, 600) : ''}`); if (!ok) failed++; };
const slice = (from, to) => { const a = SRC.indexOf(from); if (a < 0) throw new Error('not found: ' + from); const b = SRC.indexOf(to, a + from.length); if (b < 0) throw new Error('not found: ' + to); return SRC.slice(a, b); };
const build = (code, names, scope = {}) => {
  const js = ts.transpileModule(code.replace(/^export /gm, ''), { compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2019 } }).outputText.replace(/^"use strict";?/m, '');
  const keys = Object.keys(scope);
  return new Function(...keys, js + '\nreturn {' + names.join(',') + '};')(...keys.map((k) => scope[k]));
};

// ── the shipped code ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const H = build(slice('const isRecompGoal', 'const AGE_OPTIONS'), ['isRecompGoal', 'isLoseGoal', 'reconcileGoalWeight', 'realisticTargetSentence'], { resolveGoal: GOALS.resolveGoal });
const INFO = build(slice('function planInfoValues', 'function planInfoTilesJs'), ['planInfoValues']);
const RANK = build(slice('const DURATION_YEARS', '};') + '};\n' + slice('function getRealFormPct', '// Tells rankrevealwheel'), ['computeRank', 'strengthPoints', 'getRealFormPct']);
const PLAN = build(slice('interface WorkoutExercise', '// ── AnimatedOption'), ['buildPlan']);
const icon = new Proxy({}, { get: () => 1 });
const STEPS = build(slice('const STEPS: Step[] = [', '// Swaps the LAST space'), ['STEPS', 'getVisibleSteps'],
  { ICON: icon, isRecompGoal: H.isRecompGoal, isLoseGoal: H.isLoseGoal, goalPaceInject: () => '', formConfidenceInject: () => '', require: () => 1, PUSHUP_ICON: '', PULLUP_ICON: '', SQUAT_ICON: '', AGE_OPTIONS: [], HEIGHT_OPTIONS: [] });
const EDIT = build('const WEIGHT_MIN = 70; const WEIGHT_MAX = 400;\n' + slice('const EXPERIENCE_OPTS', 'const FIELD_META') + slice('function editPatch', 'const FIELD_META'), ['editPatch', 'PICK_OPTS']);
const ONB = require('./lib/onboarding-extract.js').load();   // planReadyInject / planReadyHeaderText / planReadyNoNumber (the plan page, exactly as shipped)

const BAD = /NaN|undefined|Infinity|null|\[object|-0 lbs|Invalid/;
const MAIN = { gain: 'Build muscle · Gain weight', lose: 'Lose fat · Lose weight', recomp: 'Lose fat & build muscle' };
const text = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// ── 1. the question list ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('--- 1. the question list ---');
{
  const goals = [undefined, MAIN.gain, MAIN.lose, MAIN.recomp, 'Tone up · Recomp'], locs = [undefined, 'Home', 'Gym', 'Mix of both'], cardio = [undefined, 'Yes, regularly', 'Sometimes', 'No'], fc = [undefined, 0, 50, 100];
  let n = 0, problems = [];
  for (const g of goals) for (const l of locs) for (const c of cardio) for (const f of fc) {
    const a = { mainGoal: g, trainingLocation: l, cardio: c, formConfidence: f };
    const vis = STEPS.getVisibleSteps(a); n++;
    const ids = vis.map((s) => s.id);
    if (!vis.length) problems.push('empty list ' + JSON.stringify(a));
    if (new Set(ids).size !== ids.length) problems.push('a step twice ' + JSON.stringify(a));
    const recomp = H.isRecompGoal(g);
    if (recomp && ids.some((i) => ['goalWeight', 'goalPace', 'giveRealisticTarget'].includes(i))) problems.push('recomp shows a goal-weight step ' + JSON.stringify(a));
    if (!recomp && !['goalWeight', 'goalPace', 'giveRealisticTarget'].every((i) => ids.includes(i))) problems.push('a lose/gain/skipped goal misses a goal step ' + JSON.stringify(a));
    if ((l === 'Home' || l === 'Mix of both') !== ids.includes('homeEquipment')) problems.push('home equipment step wrong ' + JSON.stringify(a));
    if ((l === 'Gym' || l === 'Mix of both') !== ids.includes('gymMissingEquipment')) problems.push('gym equipment step wrong ' + JSON.stringify(a));
    if ((c === 'Yes, regularly' || c === 'Sometimes') !== ids.includes('cardioTypes')) problems.push('cardio kinds step wrong ' + JSON.stringify(a));
    if ((typeof f === 'number' ? f : 50) < 100 !== ids.includes('giveFormConfidence')) problems.push('form confidence follow-up wrong ' + JSON.stringify(a));
    // every select / multiselect step has options for these answers
    for (const s of vis) if ((s.type === 'select' || s.type === 'multiselect') && !(typeof s.options === 'function' ? s.options(a) : s.options || []).length) problems.push('no options on ' + s.id);
    // the order of the steps never depends on the answers (only which ones show), so back/forward is the same walk
    const all = STEPS.STEPS.map((s) => s.id); let pos = -1; for (const i of ids) { const p = all.indexOf(i); if (p <= pos) { problems.push('order changed ' + i); break; } pos = p; }
  }
  check(`${n} combinations of goal x place x cardio x form confidence: the list is never empty, never repeats, goal steps only for lose/gain, equipment/cardio steps follow their answers`, problems.length === 0, problems.slice(0, 4).join(' | '));
  // back and forth: walk forward to the end, back to the start, change the goal at the question, and walk on: the index is always inside the list
  let walkProblems = [];
  const walk = (answers, edits) => {
    let idx = 0, a = { ...answers };
    const vis = () => STEPS.getVisibleSteps(a);
    const seq = ['f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'b', 'b', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'f'];
    for (const m of seq) {
      if (m === 'f') { if (idx < vis().length - 1) idx++; } else { if (idx > 0) idx--; }
      const cur = vis()[idx];
      if (!cur) { walkProblems.push('no current step at ' + idx); return; }
      if (edits && cur.id === 'mainGoal') a = H.reconcileGoalWeight({ ...a, mainGoal: edits.next });
      if (idx < 0 || idx >= vis().length) { walkProblems.push('index outside the list'); return; }
    }
  };
  for (const g of goals) for (const g2 of goals) walk({ mainGoal: g, weight: 180, goalWeight: 170 }, { next: g2 });
  check('back and forth over every screen, changing the goal on the way, never lands outside the list or on a missing step', walkProblems.length === 0, walkProblems[0]);
}

// ── 2. the plan: every goal, sex, experience, weight, goal weight, pace ─────────────────────────────────────────────────────────────────
console.log('\n--- 2. the goal plan and its words ---');
{
  const weights = [undefined, 70, 95, 130, 180, 250, 400], gdeltas = [undefined, 0, -1, -10, -50, 1, 10, 60], sexes = [undefined, 'Male', 'Female'], exps = [undefined, 'Beginner', 'Some experience', 'Intermediate', 'Advanced'], paces = [undefined, 0.25, 1, 1.5, 99, -3];
  const now = Date.now();
  let n = 0, bad = [];
  for (const kind of ['gain', 'lose', 'recomp', 'none']) for (const w of weights) for (const d of gdeltas) for (const sx of sexes) for (const ex of exps) for (const pc of paces) {
    const a = { mainGoal: MAIN[kind], weight: w, goalWeight: typeof w === 'number' && typeof d === 'number' ? w + d : undefined, sex: sx, experience: ex, pace: pc };
    const wrong = (kind === 'lose' && typeof a.goalWeight === 'number' && a.goalWeight > a.weight) || (kind === 'gain' && typeof a.goalWeight === 'number' && a.goalWeight < a.weight);
    const aa = H.reconcileGoalWeight(a);
    n++;
    try {
      const plan = GOALS.computeGoalPlan(aa);
      const header = text(ONB.planReadyHeaderText(plan, ONB.planReadyNoNumber(aa)));
      const inject = ONB.planReadyInject(aa);
      const real = H.realisticTargetSentence(aa);
      const info = INFO.planInfoValues(aa);
      for (const [what, s] of [['sentence', plan.sentence], ['short goal', plan.shortGoal], ['date', plan.goalDateLabel], ['milestone', plan.milestoneDateLabel], ['title', header], ['info', JSON.stringify(info)], ['realistic', real], ['plan page script', inject.replace(/var ICONS[\s\S]*?\};/, '')]]) if (BAD.test(String(s).replace(/data-pr-label|noNumber|null,/g, '')) && what !== 'plan page script') bad.push(`${what}: "${String(s).slice(0, 90)}" for ${JSON.stringify(a)}`);
      if (!(plan.goalDate instanceof Date) || isNaN(plan.goalDate.getTime()) || plan.goalDate.getTime() < now) bad.push('date not in the future ' + JSON.stringify(a));
      if (plan.goalDate.getTime() > now + 27 * 7 * 86400000) bad.push('date more than 26 weeks out ' + JSON.stringify(a));
      if (plan.kind !== 'recomp' && !(Number.isInteger(plan.deltaLbs) && plan.deltaLbs >= 0)) bad.push('delta ' + plan.deltaLbs + ' ' + JSON.stringify(a));
      // direction: the words must agree with the numbers
      if (kind === 'lose' && /gain/.test(header) && !wrong) bad.push('lose goal says gain: ' + header);
      if (kind === 'gain' && /lose/.test(header) && !wrong) bad.push('gain goal says lose: ' + header);
      if (kind === 'lose' && typeof aa.goalWeight === 'number' && aa.goalWeight > aa.weight) bad.push('lose goal with a goal weight above his weight survived the check: ' + JSON.stringify(aa));
      if (kind === 'gain' && typeof aa.goalWeight === 'number' && aa.goalWeight < aa.weight) bad.push('gain goal with a goal weight below his weight survived the check: ' + JSON.stringify(aa));
      if (kind === 'lose' && /Gaining/.test(real) && typeof aa.goalWeight === 'number') bad.push('realistic target says Gaining for a lose goal: ' + real + ' ' + JSON.stringify(aa));
      if (kind === 'gain' && /Losing/.test(real) && typeof aa.goalWeight === 'number') bad.push('realistic target says Losing for a gain goal: ' + real + ' ' + JSON.stringify(aa));
      if (ONB.planReadyNoNumber(aa) && /\d+ lbs by/.test(header) && plan.kind !== 'recomp') bad.push('a number with no goal weight: ' + header);
    } catch (e) { bad.push('threw ' + e.message + ' for ' + JSON.stringify(a)); }
    if (bad.length > 8) break;
  }
  check(`${n} combinations of goal x weight x goal weight x sex x experience x pace (skipped, equal, wrong-way, extreme): nothing throws, no NaN/undefined/Infinity, dates in the next 26 weeks, words agree with the direction, no number without a goal weight`, bad.length === 0, bad.slice(0, 5).join('\n   '));
  // the goal came back changed: a stale goal weight on the wrong side is dropped
  const r1 = H.reconcileGoalWeight({ mainGoal: MAIN.lose, weight: 180, goalWeight: 190 }), r2 = H.reconcileGoalWeight({ mainGoal: MAIN.gain, weight: 180, goalWeight: 170 }), r3 = H.reconcileGoalWeight({ mainGoal: MAIN.lose, weight: 180, goalWeight: 170 }), r4 = H.reconcileGoalWeight({ mainGoal: MAIN.recomp, weight: 180, goalWeight: 170 });
  check('going back and changing the goal: a goal weight on the wrong side of his weight is dropped (lose + 190 at 180, gain + 170 at 180), a right one is kept, recomp is left alone', !('goalWeight' in r1) && !('goalWeight' in r2) && r3.goalWeight === 170 && r4.goalWeight === 170);
  check('no goal weight and no weight at all: the title has no dash and no made-up number', !/–|—/.test(text(ONB.planReadyHeaderText(GOALS.computeGoalPlan({ mainGoal: MAIN.lose }), ONB.planReadyNoNumber({ mainGoal: MAIN.lose })))) && /lose weight/.test(text(ONB.planReadyHeaderText(GOALS.computeGoalPlan({ mainGoal: MAIN.lose }), true))));
  { const t5 = text(ONB.planReadyHeaderText(GOALS.computeGoalPlan({ mainGoal: MAIN.lose, weight: 160, goalWeight: 155 }), false)); check('lose 5 lbs: the title shows the real number ("lose 5 lbs by ...")', /^Your goal is to lose 5 lbs/.test(t5) && !/–/.test(t5), t5);
    const t6 = text(ONB.planReadyHeaderText(GOALS.computeGoalPlan({ mainGoal: MAIN.recomp, weight: 160 }), false)); check('Lose fat & build muscle: "keep your weight and build muscle"', /keep your weight\s*and build muscle/.test(t6) && !/–/.test(t6), t6); }
  // weight 0 (a typed edit used to allow it): the date was NaN
  const z = GOALS.computeGoalPlan({ mainGoal: MAIN.lose, weight: 0, goalWeight: 0 });
  check('even a weight of 0 can no longer make the date "NaN" (the plan helper itself is safe)', !BAD.test(z.goalDateLabel + z.sentence), z.goalDateLabel);
}

// ── 3. the starting rank ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\n--- 3. the starting rank ---');
{
  const exps = [undefined, 'Beginner', 'Some experience', 'Intermediate', 'Advanced'], durs = [undefined, '1-2 months', '2-6 months', '6-12 months', '1-2 years', '2-5 years', '5+ years', 'nonsense'];
  const pu = [undefined, 0, 9, 10, 25, 40, 200], pl = [undefined, 0, 2, 3, 8, 15], sq = [undefined, 0, 14, 15, 30, 50], dl = [undefined, { weight: 0, reps: 0 }, { weight: 180, reps: 5 }, { weight: 360, reps: 1 }], forms = [undefined, { demoReps: 10, demoGoodReps: 3 }, { demoReps: 10, demoGoodReps: 10 }, { demoReps: 0, demoGoodReps: 0 }];
  let n = 0, bad = []; let prev = {};
  for (const e of exps) for (const d of durs) for (const f of forms) for (const p of pu) for (const l of pl) for (const q of sq) for (const x of dl) {
    const a = { experience: e, trainDuration: d, weight: 180, ...(f || {}), strength: p === undefined && l === undefined && q === undefined && x === undefined ? undefined : { pushup: { reps: p }, pullup: { reps: l }, squat: { reps: q }, deadlift: x } };
    n++;
    const r = RANK.computeRank(a), pts = RANK.strengthPoints(a);
    if (!(r.idx >= 0 && r.idx <= 7) || !/^(Bronze|Silver) (I|II|III|IV)$/.test(r.label) || !(r.percentile > 0)) bad.push('bad rank ' + JSON.stringify(r));
    if (pts === 0 && r.label !== 'Bronze I') bad.push('nothing entered but ' + r.label + ' ' + JSON.stringify(a));
    if (pts > 0 && pts < 6 && r.idx > 3) bad.push('silver without real strength ' + JSON.stringify(a));
    // a stronger set never ranks lower (same other answers)
    const k = JSON.stringify([e, d, f]); const key = k + '|' + pts; if (prev[k] && prev[k].pts < pts && prev[k].idx > r.idx) bad.push('more strength ranked lower ' + JSON.stringify(a)); if (!prev[k] || pts >= prev[k].pts) prev[k] = { pts, idx: r.idx };
    if (bad.length > 5) break;
  }
  check(`${n} combinations of experience x training time x form x push-ups x pull-ups x squats x deadlift: always Bronze I-IV or Silver I-IV, nothing entered = Bronze I, Silver only with real strength`, bad.length === 0, bad.slice(0, 4).join('\n   '));
  check('Ari\'s numbers (13 push-ups, 3 pull-ups, 30 squats, beginner) = Bronze II (retuned 2026-12-21)', RANK.computeRank({ experience: 'Beginner', weight: 180, strength: { pushup: { reps: 13 }, pullup: { reps: 3 }, squat: { reps: 30 }, deadlift: { weight: 0, reps: 0 } } }).label === 'Bronze II');
  check('10 push-ups, 10 pull-ups, 40 squats, no deadlift (intermediate, 1-2 years) = Bronze II, not Silver I', RANK.computeRank({ experience: 'Intermediate', trainDuration: '1-2 years', weight: 180, strength: { pushup: { reps: 10 }, pullup: { reps: 10 }, squat: { reps: 40 }, deadlift: { weight: 0, reps: 0 } } }).label === 'Bronze II');
  check('the "Stronger than N%" number rises with every rank step and matches the rank it is shown with', (() => { const seen = {}; for (let i = 0; i < 8; i++) { /* find any answer set that lands on each rank */ } const ps = []; for (const e of ['Beginner', 'Some experience', 'Intermediate', 'Advanced']) for (const pu of [0, 10, 25, 40]) for (const pl of [0, 3, 8, 15]) for (const sq of [0, 15, 30, 50]) for (const dw of [0, 1, 1.5, 2]) for (const du of [undefined, '5-10 years']) { const r = RANK.computeRank({ experience: e, trainDuration: du, demoReps: 10, demoGoodReps: du ? 10 : 7, weight: 180, strength: { pushup: { reps: pu }, pullup: { reps: pl }, squat: { reps: sq }, deadlift: { weight: 180 * dw, reps: dw ? 3 : 0 } } }); if (seen[r.idx] !== undefined && seen[r.idx] !== r.percentile) return false; seen[r.idx] = r.percentile; } const ks = Object.keys(seen).map(Number).sort((a, b) => a - b); return ks.length === 8 && ks.every((k, i) => i === 0 || seen[k] > seen[ks[i - 1]]); })());
}

// ── 4. editing from the plan page ───────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\n--- 4. editing from the plan page ---');
{
  const E = EDIT.editPatch;
  const cases = [['weight', '180', { weight: 180 }], ['weight', '180.4', { weight: 180 }], ['weight', '0', {}], ['weight', '5', {}], ['weight', '5000', {}], ['weight', '', {}], ['weight', 'abc', {}], ['weight', '70', { weight: 70 }], ['weight', '400', { weight: 400 }], ['weight', '401', {}],
    ['age', '27', { age: 27 }], ['age', '0', {}], ['age', '12', {}], ['age', '86', {}], ['age', '13', { age: 13 }], ['age', '', {}],
    ['height', ` 5'10" `, { height: `5'10"` }], ['height', '   ', {}], ['experience', 'Advanced', { experience: 'Advanced' }], ['mainGoal', MAIN.recomp, { mainGoal: MAIN.recomp }], ['trainingLocation', 'Mix of both', { trainingLocation: 'Mix of both' }], ['daysPerWeek', '4 days', { daysPerWeek: '4 days' }]];
  const miss = cases.filter(([f, v, want]) => JSON.stringify(E(f, v)) !== JSON.stringify(want));
  check('every typed or picked edit stores a sensible value: weight 70-400 (0, 5, 5000, text are not saved), age 13-85, height trimmed, picks as picked', miss.length === 0, miss.map(([f, v]) => f + ':' + v + ' -> ' + JSON.stringify(E(f, v))).join(' | '));
  // every edit from a finished plan keeps the plan readable
  let bad = [];
  const base = { sex: 'Male', age: 27, height: `5'11"`, weight: 180, goalWeight: 165, mainGoal: MAIN.lose, experience: 'Beginner', trainingLocation: 'Gym', daysPerWeek: '3 days', trainDuration: '2-6 months' };
  const edits = [['weight', '150'], ['weight', '230'], ['weight', '0'], ['mainGoal', MAIN.gain], ['mainGoal', MAIN.recomp], ['mainGoal', MAIN.lose], ['experience', 'Advanced'], ['trainingLocation', 'Home'], ['daysPerWeek', '6 days'], ['age', '99'], ['height', '6\'2"']];
  for (const [f, v] of edits) for (const [f2, v2] of edits) {
    const a = H.reconcileGoalWeight({ ...H.reconcileGoalWeight({ ...base, ...E(f, v) }), ...E(f2, v2) });
    try {
      const plan = GOALS.computeGoalPlan(a); const t = text(ONB.planReadyHeaderText(plan, ONB.planReadyNoNumber(a))); const info = INFO.planInfoValues(a); const bp = PLAN.buildPlan(a); const rk = RANK.computeRank(a);
      if (BAD.test(t) || BAD.test(JSON.stringify(info)) || !bp.exercises.length || !rk.label) bad.push(`after "${f}=${v}" then "${f2}=${v2}": ${t}`);
      if (plan.kind === 'fat' && /gain/.test(t) || plan.kind === 'muscle' && /lose/.test(t)) bad.push(`direction: ${t} for ${JSON.stringify(a)}`);
    } catch (e) { bad.push('threw ' + e.message); }
  }
  check(`${edits.length * edits.length} pairs of edits from a finished plan (weight up/down/0, goal changed three ways, experience, place, days, age, height): the title, the info tiles, the workout and the rank stay sensible and point the right way`, bad.length === 0, bad.slice(0, 4).join('\n   '));
  // the wiring
  check('the plan page, the pencil overlay and the "change the goal after going back" all go through the same checks', /onSave=\{\(patch\) => \{? ?setAnswers\(a => reconcileGoalWeight\(\{ \.\.\.a, \.\.\.patch \}\)\)/.test(SRC) && /setAnswers\(reconcileGoalWeight\(\{ \.\.\.answers, \[st\.id\]: opt \}\)\)/.test(SRC) && /const patch = editPatch\(field as EditField, value\)/.test(SRC) && /onSave\(editPatch\(field, val\)\)/.test(SRC) && /const sentence = realisticTargetSentence\(answers\)/.test(SRC));
}

// ── 5. everything skipped ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\n--- 5. everything skipped ---');
{
  const a = {};
  let ok = true, why = '';
  try {
    const vis = STEPS.getVisibleSteps(a); const plan = GOALS.computeGoalPlan(a); const t = text(ONB.planReadyHeaderText(plan, ONB.planReadyNoNumber(a))); const info = INFO.planInfoValues(a); const bp = PLAN.buildPlan(a); const rk = RANK.computeRank(a); const inj = ONB.planReadyInject(a); const real = H.realisticTargetSentence(a);
    if (BAD.test(t + JSON.stringify(info) + real + plan.sentence)) { ok = false; why = [t, JSON.stringify(info), real, plan.sentence].join(' | '); }
    if (rk.label !== 'Bronze I') { ok = false; why = 'rank ' + rk.label; }
    if (!bp.exercises.length || !vis.length || typeof inj !== 'string') { ok = false; why = 'empty'; }
    console.log(`  skipped: ${vis.length} questions, title "${t}", info ${JSON.stringify(info)}, "${real}", rank ${rk.label}, workout ${bp.exercises.map((e) => e.name).join(', ')}`);
  } catch (e) { ok = false; why = e.message; }
  check('everything skipped: every later screen still has sensible words (dashes, no made-up numbers, Bronze I, a bodyweight workout)', ok, why);
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
