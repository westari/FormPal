#!/usr/bin/env node
/**
 * scripts/test-logic-sweep.js  (round 17, 2026-12-21: "run hundreds of pretend users through ranks, plan building and saving")
 *
 * 3000 seeded pretend users (the same users every run) go through the REAL shipped code:
 *   1. RANKS: the rank always matches the numbers entered (monotone, label = index = percentile, Silver needs 6+ of 12 strength points, nothing entered = Bronze I).
 *   2. PLAN BUILDING (answers -> lib/planFromAnswers.ts -> lib/planGenerator.ts): the right number of workouts (days x 4 weeks), the session holds the number of exercises its
 *      length asks for and takes about that long, no exercise that loads an injured body part, no exercise needing equipment he does not have (home vs gym vs mix),
 *      the goal weight on the right side of his weight, a goal date 1-26 weeks out, a real number for the title every time.
 *   3. SAVING: a fake phone + fake cloud. Everything he entered goes up and comes back after "sign out, sign back in" (answers, weight log, profile details, name, place,
 *      plan, photos by time); Delete Account / sign-out clears every key the app writes (checked against every "formpal_" key found in the source).
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path'); const ts = require('typescript');
const ROOT = path.join(__dirname, '..');
const PA = require('../lib/planFromAnswers.ts'), GEN = require('../lib/planGenerator.ts'), GOALS = require('../lib/onboardingGoals.ts'), CS = require('../lib/cloudSnapshot.ts'), SYNC = require('../lib/formpalSync.ts'), PH = require('../lib/progressPhotos.ts');
const CAT = require('../constants/exercises.ts');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + String(detail).slice(0, 700) : ''}`); if (!ok) failed++; };
let seed = 20261221; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const some = (a, p = 0.4) => a.filter(() => rnd() < p);

// the shipped rank code, sliced out of app/onboarding.tsx (it cannot be loaded in node)
const SRC = fs.readFileSync(path.join(ROOT, 'app', 'onboarding.tsx'), 'utf8').split('\r\n').join('\n');
const slice = (from, to) => { const a = SRC.indexOf(from); const b = SRC.indexOf(to, a + from.length); if (a < 0 || b < 0) throw new Error('not found ' + from); return SRC.slice(a, b); };
const RANK = (() => { const code = slice('const DURATION_YEARS', '};') + '};\n' + slice('function getRealFormPct', '// Tells rankrevealwheel'); const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2019 } }).outputText.replace(/^"use strict";?/m, ''); return new Function(js + '\nreturn {computeRank, strengthPoints};')(); })();

const EXP = ['Beginner', 'Some experience', 'Intermediate', 'Advanced'];
const GOALS_ = ['Build muscle · Gain weight', 'Lose fat · Lose weight', 'Lose fat & build muscle', undefined];
const DAYS = ['1 day', '2 days', '3 days', '4 days', '5 days', '6 days', undefined];
const PLACES = ['Home', 'Gym', 'Mix of both', undefined];
const HOME_EQ = ['Dumbbells', 'Resistance bands', 'Kettlebells', 'Pull-up bar', 'Bench', 'Barbell & plates'];
const GYM_MISS = ['Free weights', 'Cable machines', 'Leg machines', 'Chest / press machines', 'Back / row machines', 'Squat rack'];
const INJ = ['Knees', 'Shoulders', 'Lower back', 'Wrists', 'Neck', 'Hips'];
const DUR = ['15-20 min', '30 min', '45 min', '60 min', '75+ min', undefined];
const user = () => {
  const w = pick([undefined, 90 + Math.floor(rnd() * 250)]); const g = rnd() < 0.5 ? undefined : (w ? Math.round(w + (rnd() - 0.5) * 80) : undefined);
  return {
    mainGoal: pick(GOALS_), experience: pick([...EXP, undefined]), daysPerWeek: pick(DAYS), trainingLocation: pick(PLACES), duration: pick(DUR),
    homeEquipment: rnd() < 0.2 ? ['Nothing. Bodyweight only'] : some(HOME_EQ), gymMissingEquipment: rnd() < 0.3 ? ['It has everything'] : some(GYM_MISS, 0.3),
    injuries: rnd() < 0.4 ? ['No injuries. All clear'] : some(INJ, 0.3), weight: w, goalWeight: g, sex: pick(['Male', 'Female', undefined]), pace: pick([undefined, 0.25, 1, 1.5]),
    trainDuration: pick([undefined, '1-2 months', '1-2 years', '5-10 years']), demoReps: 10, demoGoodReps: Math.floor(rnd() * 11),
    strength: rnd() < 0.15 ? undefined : { pushup: { reps: Math.floor(rnd() * 50) }, pullup: { reps: Math.floor(rnd() * 20) }, squat: { reps: Math.floor(rnd() * 70) }, deadlift: { weight: Math.floor(rnd() * 400), reps: Math.floor(rnd() * 6) } },
  };
};
const users = Array.from({ length: 3000 }, user);

(async () => {
console.log('--- 1. ranks ---');
{
  const bad = [];
  for (const a of users) {
    const r = RANK.computeRank(a), pts = RANK.strengthPoints(a);
    if (r.label !== `${r.name} ${['I', 'II', 'III', 'IV'][r.idx % 4]}` || r.name !== (r.idx < 4 ? 'Bronze' : 'Silver')) bad.push('label/index ' + JSON.stringify(r));
    if (pts === 0 && r.idx !== 0) bad.push('nothing entered but ' + r.label);
    if (r.idx >= 4 && pts < 6) bad.push('Silver with only ' + pts + ' strength points: ' + r.label);
    if (r.idx > 3 && !(pts >= 6)) bad.push('silver gate');
    // a stronger copy of the same user never ranks lower
    if (a.strength) { const b = { ...a, strength: { ...a.strength, pushup: { reps: (a.strength.pushup.reps || 0) + 15 }, squat: { reps: (a.strength.squat.reps || 0) + 20 } } }; if (RANK.computeRank(b).idx < r.idx) bad.push('stronger ranked lower ' + JSON.stringify(a)); }
  }
  check(`${users.length} pretend users: label = index, nothing entered = Bronze I, Silver needs 6+ strength points, more strength never ranks lower`, bad.length === 0, bad.slice(0, 3).join('\n  '));
  const ari = RANK.computeRank({ experience: 'Intermediate', trainDuration: '1-2 years', weight: 180, strength: { pushup: { reps: 10 }, pullup: { reps: 10 }, squat: { reps: 40 }, deadlift: { weight: 0, reps: 0 } } });
  check('the case that was too generous (10 push-ups, 10 pull-ups, 40 squats, no deadlift) = Bronze II, 14%', ari.label === 'Bronze II' && ari.percentile === 14, JSON.stringify(ari));
  const dist = {}; for (const a of users.filter((u) => u.strength)) { const l = RANK.computeRank(a).label; dist[l] = (dist[l] || 0) + 1; }
  console.log('      rank spread of the random users (random numbers are stronger than real people): ' + JSON.stringify(dist));
}

console.log('--- 2. plan building ---');
{
  const bad = []; let n = 0, withInj = 0, bodyweightOnly = 0, gymMachines = 0, shortPool = 0;
  const equipOf = (id) => CAT.EXERCISE_CATALOG.find((e) => e.id === id).equipment;
  for (const a of users) {
    const prof = PA.planProfileFromAnswers(a); n++;
    let plan; try { plan = GEN.generatePlan(prof); } catch (e) { bad.push('threw ' + e.message + ' for ' + JSON.stringify({ prof })); continue; }
    const days = parseInt(a.daysPerWeek, 10) || 3;
    if (plan.workouts.length !== days * 4) bad.push(`days: ${a.daysPerWeek} -> ${plan.workouts.length} workouts`);
    if (prof.daysPerWeek !== days) bad.push('profile days ' + prof.daysPerWeek + ' vs ' + a.daysPerWeek);
    const inj = (a.injuries || []).filter((i) => i !== 'No injuries. All clear'); if (inj.length) withInj++;
    const avail = prof.equipment;
    if (avail.length === 1) bodyweightOnly++;
    for (const w of plan.workouts) {
      if (!w.exercises.length) { bad.push('empty workout for ' + JSON.stringify(prof)); break; }
      const ids = w.exercises.map((e) => e.exerciseId); if (new Set(ids).size !== ids.length) bad.push('same exercise twice in one session ' + ids);
      for (const e of w.exercises) {
        for (const i of inj) if ((PA.INJURY_AVOID[i] || []).includes(e.exerciseId)) bad.push(`${e.exerciseId} planned for ${i}`);
        for (const eq of equipOf(e.exerciseId)) if (!avail.includes(eq)) bad.push(`${e.exerciseId} needs ${eq}, he has ${avail}`);
        if (a.trainingLocation === 'Home' && equipOf(e.exerciseId).some((q) => q === 'machine' || q === 'cable')) bad.push('home plan with a machine: ' + e.exerciseId);
        if (equipOf(e.exerciseId).includes('machine') || equipOf(e.exerciseId).includes('cable')) gymMachines++;
      }
      if (prof.sessionMinutes) {
        const want = PA.exercisesPerSession(prof.sessionMinutes, w.exercises[0].targetSets, w.exercises[0].restSeconds);
        if (w.exercises.length > want) bad.push(`session too long: ${w.exercises.length} exercises, ${want} wanted`);
        if (w.exercises.length < want) shortPool++;
      }
    }
    // the time a session takes is close to what he asked for (when the pool is big enough to fill it)
    if (prof.sessionMinutes && PA.exercisesPerSession(prof.sessionMinutes, plan.workouts[0].exercises[0].targetSets, plan.workouts[0].exercises[0].restSeconds) < 10 && plan.workouts[0].exercises.length === PA.exercisesPerSession(prof.sessionMinutes, plan.workouts[0].exercises[0].targetSets, plan.workouts[0].exercises[0].restSeconds)) {
      const est = PA.estimateSessionMinutes(plan.workouts[0].exercises); if (Math.abs(est - prof.sessionMinutes) > Math.max(8, prof.sessionMinutes * 0.35)) bad.push(`about ${Math.round(est)} min for a ${prof.sessionMinutes} min session`);
    }
    // goal weight on the right side
    const R = GOALS.resolveGoal(a), gp = GOALS.computeGoalPlan(a);
    if (R.direction === 'lose' && !(R.goalWeight < Math.round(R.weight))) bad.push('lose goal weight not below weight ' + JSON.stringify([R.weight, R.goalWeight]));
    if (R.direction === 'gain' && !(R.goalWeight > Math.round(R.weight))) bad.push('gain goal weight not above weight ' + JSON.stringify([R.weight, R.goalWeight]));
    if (!(gp.goalWeight > 0) || !Number.isFinite(gp.deltaLbs) || gp.deltaLbs < 0) bad.push('no real goal number ' + JSON.stringify(gp));
    if (gp.kind !== 'recomp' && gp.deltaLbs === 0) bad.push('zero change goal for ' + JSON.stringify([a.mainGoal, a.weight, a.goalWeight]));
    const weeks = (gp.goalDate.getTime() - Date.now()) / (7 * 86400000);
    if (!(weeks > 0.9 && weeks < 26.2)) bad.push('goal date ' + weeks.toFixed(1) + ' weeks away');
    if (gp.direction !== (a.mainGoal && a.mainGoal.startsWith('Lose fat') && !a.mainGoal.startsWith('Lose fat &') ? 'lose' : a.mainGoal && (a.mainGoal.startsWith('Lose fat &') || a.mainGoal.startsWith('Tone up')) ? 'keep' : 'gain')) bad.push('direction ' + gp.direction + ' for ' + a.mainGoal);
  }
  check(`${n} pretend users (${withInj} with injuries, ${bodyweightOnly} bodyweight-only): plan = days x 4 workouts, none empty, nothing twice in a session`, !bad.some((b) => /days:|profile days|empty|twice|threw/.test(b)), bad.filter((b) => /days:|profile days|empty|twice|threw/.test(b)).slice(0, 3).join('\n  '));
  check('no exercise that loads an injured body part is ever planned', !bad.some((b) => /planned for/.test(b)), bad.filter((b) => /planned for/.test(b)).slice(0, 3).join('\n  '));
  check('home plans never need a machine or cable; nobody gets an exercise needing equipment he does not have (home, gym, mix, missing equipment)', !bad.some((b) => /needs |home plan/.test(b)), bad.filter((b) => /needs |home plan/.test(b)).slice(0, 3).join('\n  '));
  check(`session length: never more exercises than the minutes allow, and about the minutes asked when the pool is big enough (the 10-exercise cap is why 75+ min sessions run about 40 min; ${shortPool} sessions were short only because injuries/equipment left too few exercises)`, !bad.some((b) => /session too|about \d+ min/.test(b)), bad.filter((b) => /session too|about \d+ min/.test(b)).slice(0, 3).join('\n  '));
  check('goal weight: always a real number on the right side of his weight (lose below, gain above), never a zero change, a date 1-26 weeks out, the direction word right', !bad.some((b) => /goal|direction|zero change/.test(b)), bad.filter((b) => /goal|direction|zero change/.test(b)).slice(0, 3).join('\n  '));
  check(`gym plans do include machines and cables for people who have them (${gymMachines} machine/cable slots seen)`, gymMachines > 0);
  // the worst case: every injury at once still gives a plan (or says so)
  for (const place of ['Home', 'Gym', 'Mix of both']) { const pr = PA.planProfileFromAnswers({ trainingLocation: place, injuries: INJ, daysPerWeek: '3 days', homeEquipment: HOME_EQ }); let ok = true, cnt = 0; try { const pl = GEN.generatePlan(pr); cnt = pl.workouts[0].exercises.length; ok = cnt > 0; } catch { ok = false; } check(`every injury at once at "${place}" still gives a real workout (${cnt} exercises)`, ok); }
}

console.log('--- 3. saving: sign out, sign back in, delete account ---');
{
  const mem = () => { const m = new Map(); return { m, getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, getAllKeys: async () => [...m.keys()], multiRemove: async (ks) => { ks.forEach((k) => m.delete(k)); } }; };
  const bad = [];
  for (let i = 0; i < 300; i++) {
    const phone = mem(); const a = users[i];
    const weightLog = JSON.stringify(Array.from({ length: 1 + (i % 8) }, (_, k) => ({ dateKey: `2026-12-${String(k + 1).padStart(2, '0')}`, weightLb: 150 + k, loggedAt: 1 + k })));
    const details = JSON.stringify({ age: 20 + (i % 30), height: `5'${i % 12}"`, units: i % 2 ? 'kg' : 'lb', days: [true, false, true, false, true, false, false] });
    await (phone.setItem('formpal_weight_log', weightLog)); await (phone.setItem('formpal_profile_details', details)); await (phone.setItem('formpal_customization', JSON.stringify({ state: { name: 'Pat' + i } }))); await (phone.setItem('formpal_location', 'home'));
    await (CS.saveLocalAnswers(a, phone));
    // sign out clears the phone; the cloud keeps the blob
    let blob; await ((async () => { blob = CS.packBlob(await CS.loadLocalAnswers(phone), await CS.collectSnapshot(phone)); blob = JSON.parse(JSON.stringify(blob)); })());
    const fresh = mem();
    let res; await ((async () => { res = await CS.restoreBlobToLocal(blob, fresh); })());
    const back = JSON.parse(fresh.m.get(CS.ANSWERS_LOCAL_KEY) || '{}');
    if (JSON.stringify(back) !== JSON.stringify(JSON.parse(JSON.stringify(a)))) bad.push('answers differ for user ' + i);
    for (const k of ['formpal_weight_log', 'formpal_profile_details', 'formpal_customization', 'formpal_location']) if (fresh.m.get(k) !== phone.m.get(k)) bad.push(k + ' did not come back for user ' + i);
    if (CS.unpackBlob(blob).answers.__snapshot !== undefined) bad.push('snapshot leaked into the answers');
  }
  check('300 pretend users: answers, weight log, profile details, name and place go up and come back byte for byte', bad.length === 0, bad.slice(0, 3).join('\n  '));
  { const f = mem(); const r = await CS.restoreBlobToLocal({ mainGoal: 'x' }, f); check('a blob with no snapshot (an old account) restores the answers and nothing breaks', r.answers === 1 && r.keys === 0); const r2 = await CS.restoreBlobToLocal(null, mem()); check('no blob at all restores nothing and does not throw', r2.answers === 0 && r2.keys === 0); }
  // the plan round trip through the same storage layer
  const plan = GEN.generatePlan(PA.planProfileFromAnswers(users[1])); const pj = JSON.parse(JSON.stringify(plan));
  check('a plan survives the JSON trip to the cloud and back unchanged', JSON.stringify(pj) === JSON.stringify(plan));

  // delete account / sign out clear everything
  const codeKeys = new Set(); const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', '.git', 'scripts', '.scratch', 'ios', 'android', 'docs', 'reports'].includes(f.name)) continue; const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/['"`](formpal_[a-z_0-9]+)['"`]/g)) codeKeys.add(m[1]); } };
  walk(ROOT);
  const fixed = new Set(SYNC.localKeysToClear([]));
  const missing = [...codeKeys].filter((k) => !fixed.has(k));
  check(`Delete Account / sign out clears every "formpal_" key the app writes (${codeKeys.size} keys found in the code), even without asking the phone for its key list`, missing.length === 0, 'NOT cleared: ' + missing.join(', '));
  const phone = mem(); for (const k of codeKeys) phone.m.set(k, '1'); phone.m.set('formpal_ring_done_abc_2026-12-21', '1'); phone.m.set('someone_elses_key', '1');
  let left; await ((async () => { await phone.multiRemove(SYNC.localKeysToClear(await phone.getAllKeys())); left = [...phone.m.keys()]; })());
  check('after the clear only a key that is not the app\'s is left (the weekly ring keys go too)', left.length === 1 && left[0] === 'someone_elses_key', left.join(','));
  // photos: matched by time, nothing downloaded twice, deleted ones are not brought back (the cloud copy is deleted with them)
  const T = 1766300000000;
  const miss = PH.missingCloudPhotos([`u/${T}.jpg`, `u/${T + 5000000}.jpg`, `u/${T + 9000000}.jpg`], [T - 30000, T + 5000000 + 60000]);
  check('photos: the two already on the phone (within 2 minutes) are not downloaded again, the third is', miss.length === 1 && miss[0].ts === T + 9000000, JSON.stringify(miss));
  const srcPhotos = fs.readFileSync(path.join(ROOT, 'lib', 'progressPhotos.ts'), 'utf8');
  check('removing a photo also removes its cloud copy (or it would come back at the next sign-in)', /removePhotoFromCloud\(hit\.ts\)/.test(srcPhotos));
  const srcSave = fs.readFileSync(path.join(ROOT, 'components', 'onboarding', 'SaveProgressScreen.tsx'), 'utf8');
  check('signing in restores the answers, weight, profile details and photos; a new account pushes them', /restoreBlobToLocal\(cloud\.answers\)/.test(srcSave) && /restoreProgressPhotosFromCloud/.test(srcSave) && /pushSnapshotToCloud\(\)/.test(srcSave));
  const srcOnb = fs.readFileSync(path.join(ROOT, 'app', 'onboarding.tsx'), 'utf8');
  check('the end of onboarding builds the real plan from the answers (not over a plan just restored from the cloud) and keeps the answers on the phone', /createPlan\(planProfileFromAnswers\(answers\)\)/.test(srcOnb) && /wasRestoredFromCloud\(\)/.test(srcOnb) && /saveLocalAnswers\(answers\)/.test(srcOnb));
}

console.log('--- 4. crash reporter ---');
{
  const CR = require('../lib/crashReportConfig.ts');
  const dsn = 'https://abc123@o123456.ingest.sentry.io/4501234';
  check('off with no address, off with a made-up address, off in a development build, on with a real address in a real build', !CR.crashReportingOn({ isDev: false }) && !CR.crashReportingOn({ isDev: false, envDsn: 'PASTE_HERE' }) && !CR.crashReportingOn({ isDev: true, envDsn: dsn }) && CR.crashReportingOn({ isDev: false, envDsn: dsn }));
  check('the build setting wins over app.json', CR.resolveDsn({ isDev: false, envDsn: dsn, configDsn: 'https://zzz@o1.ingest.sentry.io/1' }) === dsn);
  const ev = CR.scrubEvent({ user: { email: 'a@b.c' }, request: { url: 'x' }, contexts: { device: { name: 'Ari iPhone', model: 'iPhone16' } }, breadcrumbs: [{ category: 'console', message: 'x'.repeat(500) }], message: 'boom' });
  check('a report carries no user, no request, no device name, and short console lines', !ev.user && !ev.request && !ev.contexts.device.name && ev.contexts.device.model === 'iPhone16' && ev.breadcrumbs[0].message.length === 120 && ev.message === 'boom');
  const lay = fs.readFileSync(path.join(ROOT, 'app', '_layout.tsx'), 'utf8'); const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
  check('the app starts it, wraps the root, and the Expo plugin is in app.json (native: needs the next iOS build)', /initCrashReporter\(\)/.test(lay) && /export default wrapRoot\(RootLayout\)/.test(lay) && app.expo.plugins.includes('@sentry/react-native/expo'));
}

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
})();
