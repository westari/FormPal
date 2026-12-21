#!/usr/bin/env node
/**
 * scripts/test-rep-results.js  (Ari 2026-11-28: "the shoulder press test fell apart after the start")
 *
 * Replays EVERY real shoulder press log we have through the screen's verdict pipeline (scripts/lib/rep-replay.js -> scripts/lib/pipeline.js = app/formcheck.tsx),
 * BEFORE (the code as it was on his phone, round 13) and AFTER, and checks the rules for every stroke he made (scripts/lib/rep-truth.js):
 *   - every full rep gets exactly ONE check; every half rep exactly ONE cross with the right words ("Go higher" for a press)
 *   - standing still never gets a result; never two results for one rep, never one for two
 *   - never more than 1 real rep in a row with no result
 *   - results land soon after the rep ends
 * The rules are checked STRICTLY on the logs of the current native build (2026-11-27, 11-27b, 11-28: they carry the engine's own half-rep events). The older logs
 * (2026-11-02 to 11-25) are from older native builds (no half-rep events, other thresholds): the replay has to guess the engine's half reps from readings 2.5 times
 * a second there, so they are checked only for "no worse than before" and printed.
 * Writes the 2026-11-28 table to .scratch/rep-table-2026-11-28.md (it goes in the report).
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path');
const R = require('./lib/rep-replay.js');
const RW = require('../lib/repWatch.ts');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };

console.log('--- the stuck-rep watch (lib/repWatch.ts) ---');
{
  const w = RW.createRepWatch({ enter: 50, startLevel: 73.6, barely: 0.9 });
  const feed = (pts, inRep) => { for (const [t, v] of pts) w.sample(t, v, inRep); };
  feed([[0, 86], [100, 70], [200, 40], [300, 60]], true); feed([[400, 88]], true);   // a full press; the engine stays in its rep (stuck)
  let ev = w.tick(500); check('a full press the engine does not count is NOT answered before the engine had its chance', ev.length === 0);
  feed([[600, 87.5], [800, 87.6], [1000, 87.6]], true); ev = w.tick(1050);
  check('...but if the engine is still stuck in its rep 0.52 s after the arms are back, the press gets its check from the screen', ev.length === 1 && ev[0].kind === 'full');
  feed([[1100, 86], [1200, 60], [1300, 66], [1400, 80], [1550, 84]], true); ev = w.tick(1600);
  check('a half press while the engine is stuck gets its cross once the arms are back near the rack', ev.length === 1 && ev[0].kind === 'half' && ev[0].why === 'stuck');
  check('the engine\'s ONE late count for that stuck stretch is absorbed (no check, no extra rep)', w.nativeRep() === true && w.nativeRep() === false);
  const w2 = RW.createRepWatch({ enter: 50, startLevel: 73.6, barely: 0.9 });
  for (const [t, v] of [[0, 86], [100, 60], [200, 40], [300, 70], [400, 85]]) w2.sample(t, v, t >= 200);
  check('a normal press: the engine counts it on time, the screen adds nothing', w2.nativeRep() === false && w2.tick(2000).length === 0);
  const w3 = RW.createRepWatch({ enter: 50, startLevel: 73.6, barely: 0.9 });
  for (const [t, v] of [[0, 86], [100, 60], [200, 49.7], [300, 70], [400, 85]]) w3.sample(t, v, t >= 200);
  const e3 = w3.tick(450);
  check('a press that only just touches the rep line (the engine will throw it away) gets its cross when it ends, and the engine\'s later rejection adds nothing', e3.length === 1 && e3[0].why === 'barely' && w3.nativeRejected() === true);
  const w4 = RW.createRepWatch({ enter: 50, startLevel: 73.6, barely: 0.9 });
  for (const [t, v] of [[0, 86], [100, 60], [300, 82]]) w4.sample(t, v, false);
  check('a half press the engine did not report at all gets its cross 0.25 s after it ends', w4.tick(400).length === 0 && w4.tick(600).length === 1);
  const w5 = RW.createRepWatch({ enter: 50, startLevel: 73.6, barely: 0.9 });
  for (const [t, v] of [[0, 86], [100, 60]]) w5.sample(t, v, false); w5.engineHalf(150); w5.sample(300, 82, false);
  check('...but not when the engine reported it (one result per rep)', w5.tick(1000).length === 0);
}

// (2026-12-19) the new watch rules
{
  const L = { enter: 50, startLevel: 73.6, finishLevel: 80.1, barely: 4.5, span: 29 };
  // 1. the arms settling from the overshoot at the top of a press to his rack (rack 76, overshoot 86, dip to 71.8) is no stroke
  const a = RW.createRepWatch(L); let evs = [];
  for (const [t, v] of [[0, 76], [400, 76], [800, 76], [1200, 76], [1600, 86], [1700, 77], [1800, 71.8], [2000, 76], [2400, 76]]) { a.sample(t, v, false); evs = evs.concat(a.tick(t)); }
  evs = evs.concat(a.tick(4000));
  check('the arms settling from the top of a press (86) to his rack (76), dipping to 71.8, give no result: it is not a stroke', evs.length === 0, JSON.stringify(evs));
  // 2. a half press that really starts from his rack is still answered (rack 86, down to 62, back)
  const b = RW.createRepWatch(L); evs = [];
  for (const [t, v] of [[0, 86], [400, 86], [800, 86], [900, 75], [1000, 62], [1100, 75], [1200, 84], [1600, 86]]) { b.sample(t, v, false); evs = evs.concat(b.tick(t)); }
  evs = evs.concat(b.tick(3000));
  check('...and a real half press from a steady rack (86 down to 62) still gets its one cross', evs.length === 1 && evs[0].kind === 'half', JSON.stringify(evs));
  // 3. a dip and then the press itself, the arms never back near the rack in between: one movement, no cross for the dip
  const c = RW.createRepWatch(L); evs = [];
  for (const [t, v] of [[0, 86], [400, 86], [800, 86], [900, 66], [1000, 76], [1100, 60], [1200, 40], [1300, 70], [1400, 88]]) { c.sample(t, v, t >= 1100); evs = evs.concat(c.tick(t)); }
  evs = evs.concat(c.tick(1500));
  check('a dip, then the press itself with the arms never back near the rack in between, is ONE movement: no cross for the dip', evs.every((e) => e.kind !== 'half'), JSON.stringify(evs));
  // 4. two full presses back to back while the engine stays stuck in its rep: both get a check (the second used to overwrite the first)
  const d = RW.createRepWatch(L); evs = [];
  for (const [t, v] of [[0, 86], [100, 60], [200, 40], [300, 88], [400, 70], [500, 45], [600, 84]]) { d.sample(t, v, true); evs = evs.concat(d.tick(t)); }
  evs = evs.concat(d.tick(850));
  check('two full presses back to back, the engine stuck in its rep: the first gets its check from the screen (it used to be overwritten by the second)', evs.length === 1 && evs[0].kind === 'full', JSON.stringify(evs));
  check('...and when the engine then counts one rep, that one is the second press (no extra result)', d.nativeRep() === false && d.tick(3000).length === 0);
  const e = RW.createRepWatch(L); evs = [];
  for (const [t, v] of [[0, 86], [100, 60], [200, 40], [300, 88], [400, 70], [500, 45], [600, 84]]) { e.sample(t, v, true); evs = evs.concat(e.tick(t)); }
  const late = e.nativeRep(); evs = evs.concat(e.tick(700));
  check('if the engine counts first, the earlier press it never counted still gets its own check', late === false && evs.length === 1 && evs[0].kind === 'full', JSON.stringify(evs));
}

console.log('\n--- every real log, BEFORE (as on his phone) and AFTER ---');
const files = fs.readdirSync(path.join(__dirname, 'fixtures')).filter((f) => /^shoulder-press-.*\.log\.txt$/.test(f)).sort();
const STRICT = ['shoulder-press-2026-11-27.log.txt', 'shoulder-press-2026-11-27b.log.txt', 'shoulder-press-2026-11-28.log.txt', 'shoulder-press-2026-12-16.log.txt', 'shoulder-press-2026-12-19.log.txt'];
for (const f of files) {
  const B = R.replay(f, { round13: true }), A = R.replay(f, {});
  A.forEach((a, k) => {
    const b = B[k]; if (!a.rows.length) return;
    const name = f.replace('shoulder-press-', '').replace('.log.txt', '') + (A.length > 1 ? ` #${k + 1}` : '');
    const sum = (r) => `${r.rows.filter((x) => x.ok).length}/${r.rows.length} right, no result ${r.breaks.none.length}, two results ${r.breaks.double.length}, while still ${r.breaks.still.length}, wrong ${r.breaks.wrong.length}, worst run with none ${r.breaks.worstRun}`;
    console.log(`  ${name}: BEFORE ${sum(b)}\n  ${' '.repeat(name.length)}  AFTER  ${sum(a)}`);
    if (STRICT.includes(f)) {
      const lagsX = a.rows.filter((x) => x.kind === 'half').flatMap((x) => x.lag), lagsC = a.rows.filter((x) => x.kind === 'full').flatMap((x) => x.lag);
      check(`${name}: EVERY stroke gets exactly one result of the right kind (full = check, half = cross)`, a.rows.every((x) => x.ok), a.rows.filter((x) => !x.ok).map((x) => x.at + ' ' + x.kind + ' ' + x.got.join('+')).join(' | '));
      check(`${name}: every half press says "Go higher" (a press)`, a.rows.filter((x) => x.kind === 'half').every((x) => x.got.every((g) => g === 'X "Go higher"')));
      check(`${name}: no cross fires too early: none shown while the arms are still on the way up (the arm number at that moment under the finish level - 1: ${a.breaks.early.length} such)`, a.breaks.early.length === 0, JSON.stringify(a.breaks.early));
      check(`${name}: nothing while standing still, nothing twice, never a rep in a row with nothing`, a.breaks.still.length === 0 && a.breaks.double.length === 0 && a.breaks.worstRun === 0, JSON.stringify(a.breaks.still));
      check(`${name}: crosses land within 0.35 s of the rep's finish, the arms back near the rack (worst ${Math.round(Math.max(...lagsX, 0))} ms), checks within 0.6 s (worst ${Math.round(Math.max(...lagsC, 0))} ms: the engine's own timing in this recording, or the screen's own check for a stuck engine at 0.52 s; see the report)`, lagsX.every((l) => l <= 350) && lagsC.every((l) => l <= 600));
    } else {
      check(`${name} (older native build): no worse than before: rep in a row with no result ${b.breaks.worstRun} -> ${a.breaks.worstRun}, reps with no result ${b.breaks.none.length} -> ${a.breaks.none.length}`, a.breaks.worstRun <= Math.max(b.breaks.worstRun + 1, 1) && a.breaks.none.length <= b.breaks.none.length + 1);   // (+1: the stroke-size filter can drop one borderline wobble the mirror of the old engine made up)
    }
  });
}

console.log('\n--- 2026-11-28: Ari\'s report, BEFORE ---');
const B28 = R.replay('shoulder-press-2026-11-28.log.txt', { round13: true })[0], A28 = R.replay('shoulder-press-2026-11-28.log.txt', {})[0];
check('BEFORE reproduces it: full presses with no result (it "counted about half"), 2 in a row with nothing, a check and a cross while he stood still, "Full movement" on full presses',
  B28.breaks.none.filter((x) => x.kind === 'full').length >= 4 && B28.breaks.worstRun >= 2 && B28.breaks.still.length >= 2 && B28.rows.some((x) => x.kind === 'full' && x.got.some((g) => /Full movement/.test(g))), JSON.stringify(B28.breaks.still));
check('AFTER: the same strokes, every one right', A28.rows.every((x) => x.ok) && A28.rows.length === B28.rows.length);
// the table for the report
const lagTxt = (l) => l.map((x) => (x >= 0 ? '+' : '') + (x / 1000).toFixed(2) + ' s').join(', ');
let md = '| # | When | What he did | Should get | BEFORE (on his phone) | AFTER |\n|---|---|---|---|---|---|\n';
B28.rows.forEach((b, k) => { const a = A28.rows[k]; md += `| ${k + 1} | ${b.at} | ${b.kind === 'full' ? 'full press' : 'half press'} (down to ${b.low.toFixed(1)}) | ${b.kind === 'full' ? 'one check' : 'one cross "Go higher"'} | ${b.got.length ? b.got.join(' + ') + ' (' + lagTxt(b.lag) + ')' : 'nothing'} | ${a.got.length ? a.got.join(' + ') + ' (' + lagTxt(a.lag) + ')' : 'nothing'} |\n`; });
md += `\nWhile he stood still: BEFORE ${B28.breaks.still.length ? B28.breaks.still.join('; ') : 'nothing'}. AFTER ${A28.breaks.still.length ? A28.breaks.still.join('; ') : 'nothing'}.\n`;
fs.mkdirSync(path.join(__dirname, '..', '.scratch'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', '.scratch', 'rep-table-2026-11-28.md'), md);
console.log(md);
console.log('\n--- 2026-12-16: the four remaining problems ---');
const B16 = R.replay('shoulder-press-2026-12-16.log.txt', { round14: true })[0], A16 = R.replay('shoulder-press-2026-12-16.log.txt', {})[0];
const xIn = (r, from, to) => r.verdicts.filter((v) => v.show === 'x' && v.t >= from && v.t <= to).length;
const tWin = (hhmmss) => { const [h, m, sec] = hhmmss.split(':').map(Number); return (((h * 3600 + m * 60 + sec) * 1000) - A16.t0); };
const w0 = tWin('02:07:47.0'), w1 = tWin('02:07:50.5');
check('1) he did 2 half presses at 02:07:47-50 (down to 67.9 and 69.2): BEFORE 3 results, AFTER exactly 2', xIn(B16, w0, w1) === 3 && xIn(A16, w0, w1) === 2, `${xIn(B16, w0, w1)} -> ${xIn(A16, w0, w1)}`);
check('1) the third result came from a wobble the engine itself measured at 0.43R (a real half press is 0.55R or more in every log: 0.59 and up; wobbles 0.52 and under): it is ignored now', A16.rows.filter((x) => x.kind === 'tiny').every((x) => x.got.length === 0));
check('2) a cross fired while the arms were still on the way up (arm number 77.8 and 78.0 at that moment, 02:07:48.2 and 49.4): BEFORE 2 such, AFTER none', B16.breaks.early.length >= 2 && A16.breaks.early.length === 0, JSON.stringify({ b: B16.breaks.early, a: A16.breaks.early }));
check('4) every full press he did counted and got its check (6 of 6), and there is no other full press in the log that the engine skipped', A16.rows.filter((x) => x.kind === 'full').length === 6 && A16.rows.filter((x) => x.kind === 'full').every((x) => x.ok));
check('AFTER, every stroke on the 12-16 log is right (BEFORE: ' + B16.rows.filter((x) => x.ok).length + ' of ' + B16.rows.length + ')', A16.rows.every((x) => x.ok));
let md16 = '| # | When | What he did | Should get | BEFORE (on his phone) | AFTER |\n|---|---|---|---|---|---|\n';
const lagTxt2 = (l) => l.map((x) => (x >= 0 ? '+' : '') + (x / 1000).toFixed(2) + ' s').join(', ');
B16.rows.forEach((b, k) => { const a = A16.rows[k]; md16 += `| ${k + 1} | ${b.at} | ${b.kind === 'full' ? 'full press' : b.kind === 'tiny' ? 'wobble' : 'half press'} (down to ${b.low.toFixed(1)}) | ${b.kind === 'full' ? 'one check' : b.kind === 'tiny' ? 'nothing' : 'one cross "Go higher"'} | ${b.got.length ? b.got.join(' + ') + ' (' + lagTxt2(b.lag) + ')' : 'nothing'} | ${a.got.length ? a.got.join(' + ') + ' (' + lagTxt2(a.lag) + ')' : 'nothing'} |\n`; });
fs.writeFileSync(path.join(__dirname, '..', '.scratch', 'rep-table-2026-12-16.md'), md16);
console.log(md16);
const fc = fs.readFileSync(path.join(__dirname, '..', 'app', 'formcheck.tsx'), 'utf8');
check('the camera screen is wired the same way: the stuck-rep watch fed from every metric line, its results, the absorbed late count, the phantom cross, no backup cross for a full-depth stroke',
  fc.includes('repWatchRef.current?.sample(Date.now(), parseFloat(mv[1])') && fc.includes('repWatchTickRef.current = () => {') && fc.includes('if (repWatchRef.current?.nativeRep()) {') && fc.includes('phantomCrossRef.current(reached)') && fc.includes('ev.low <= startLinesRef.current.repEnterThreshold'));
const E = require('../constants/exerciseDefinitions.ts').EXERCISE_DEFINITIONS;
check('the shoulder presses finish a rep when the elbows are back LEVEL with the shoulders (start-position gate startMin 0, was 0.015)', ['shoulderPress', 'overheadPress', 'arnoldPress', 'dumbbellShoulderPress', 'machineShoulderPress'].every((id) => E[id].startPositionGate.startMin === 0 && E[id].startPositionGate.peakMax === 0));
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
