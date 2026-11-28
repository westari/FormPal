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
  feed([[1100, 86], [1200, 60], [1300, 66], [1400, 80]], true); ev = w.tick(1450);
  check('a half press while the engine is stuck gets its cross at once', ev.length === 1 && ev[0].kind === 'half' && ev[0].why === 'stuck');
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

console.log('\n--- every real log, BEFORE (as on his phone) and AFTER ---');
const files = fs.readdirSync(path.join(__dirname, 'fixtures')).filter((f) => /^shoulder-press-.*\.log\.txt$/.test(f)).sort();
const STRICT = ['shoulder-press-2026-11-27.log.txt', 'shoulder-press-2026-11-27b.log.txt', 'shoulder-press-2026-11-28.log.txt'];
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
      check(`${name}: nothing while standing still, nothing twice, never a rep in a row with nothing`, a.breaks.still.length === 0 && a.breaks.double.length === 0 && a.breaks.worstRun === 0, JSON.stringify(a.breaks.still));
      check(`${name}: crosses land within 0.35 s of the rep's end (worst ${Math.round(Math.max(...lagsX, 0))} ms), checks within 0.6 s (worst ${Math.round(Math.max(...lagsC, 0))} ms: the engine's own timing in this recording, or the screen's own check for a stuck engine at 0.52 s; see the report)`, lagsX.every((l) => l <= 350) && lagsC.every((l) => l <= 600));
    } else {
      check(`${name} (older native build): no worse than before: rep in a row with no result ${b.breaks.worstRun} -> ${a.breaks.worstRun}, reps with no result ${b.breaks.none.length} -> ${a.breaks.none.length}`, a.breaks.worstRun <= Math.max(b.breaks.worstRun, 1) && a.breaks.none.length <= b.breaks.none.length);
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
const fc = fs.readFileSync(path.join(__dirname, '..', 'app', 'formcheck.tsx'), 'utf8');
check('the camera screen is wired the same way: the stuck-rep watch fed from every metric line, its results, the absorbed late count, the phantom cross, no backup cross for a full-depth stroke',
  fc.includes('repWatchRef.current?.sample(Date.now(), parseFloat(mv[1])') && fc.includes('repWatchTickRef.current = () => {') && fc.includes('if (repWatchRef.current?.nativeRep()) {') && fc.includes('phantomCrossRef.current(reached)') && fc.includes('ev.low <= startLinesRef.current.repEnterThreshold'));
const E = require('../constants/exerciseDefinitions.ts').EXERCISE_DEFINITIONS;
check('the shoulder presses finish a rep when the elbows are back LEVEL with the shoulders (start-position gate startMin 0, was 0.015)', ['shoulderPress', 'overheadPress', 'arnoldPress', 'dumbbellShoulderPress', 'machineShoulderPress'].every((id) => E[id].startPositionGate.startMin === 0 && E[id].startPositionGate.peakMax === 0));
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
