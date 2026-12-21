/**
 * scripts/lib/rep-replay.js
 * Replays one real shoulder-press log through the screen's verdict pipeline (scripts/lib/pipeline.js = app/formcheck.tsx) and lines every stroke he made
 * (scripts/lib/rep-truth.js) up with the results it got. Returns the per-stroke table and the rule breaks.
 */
require('./ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path');
const P = require('./pipeline.js');
const T = require('./rep-truth.js');

const parse = (l) => { const m = /^(\d\d):(\d\d):(\d\d\.\d+) \S+ (?:\[DEBUG\] )?(.*)$/.exec(l); return m ? { t: (+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3])) * 1000, line: m[4] } : null; };
const clock = (t) => { const s = t / 1000; return `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };

function sessions(file) {
  const all = fs.readFileSync(path.join(__dirname, '..', 'fixtures', file), 'utf8').split(/\r?\n/).map(parse).filter(Boolean);
  // a camera session: from tracking start (Ready, or the first metric line out of setup) to Stop / the end of its metric lines
  const out = []; let i = 0;
  while (i < all.length) {
    const s = all.findIndex((r, k) => k >= i && (/READY-GATE\] Ready/.test(r.line) || /^\[METRIC\] shoulderPress.*phase=(top|inRep)/.test(r.line)));
    if (s < 0) break;
    let e = all.findIndex((r, k) => k > s && (/Stop pressed/.test(r.line) || /\[SETUP-GUIDE\]|setup line now/.test(r.line)));
    if (e < 0) e = all.length;
    const seg = all.slice(s, e);
    if (seg.filter((r) => /^\[METRIC\] shoulderPress/.test(r.line)).length > 20) out.push(seg);
    i = e + 1;
  }
  return out;
}

/** opts: pipeline options (round13: true = BEFORE). Returns { rows, breaks, ... } for each session of the log. */
function replay(file, opts = {}) {
  const res = [];
  for (const seg of sessions(file)) {
    const t0 = seg[0].t;
    const ev = seg.map((r) => ({ t: r.t - t0, line: r.line }));
    const ml = seg.find((r) => /^\[METRIC\].*? enter=([-\d.]+) exit=([-\d.]+) .*? top=([-\d.]+)/.test(r.line));
    const mmr = ml && /rom=([-d.]+)/.exec(ml.line);
    const mm = ml && /enter=([-\d.]+) exit=([-\d.]+) .*? top=([-\d.]+)/.exec(ml.line);
    const lines = { repEnterThreshold: mm ? +mm[1] : 50, repExitThreshold: mm ? +mm[2] : 58, topAngle: mm ? +mm[3] : 84, barely: 0.9, rom: mmr ? +mmr[1] : 55 };
    const engineFromLog = seg.some((r) => /^\[ATTEMPT-MISSED\] shoulderPress/.test(r.line));
    const r = P.run(ev, { exerciseId: 'shoulderPress', engineFromLog, tickMs: 50, ...opts });
    const strokes = T.strokesFrom(ev, lines, 0, 1e12);
    const a = T.assign(strokes, r.verdicts);
    const rows = strokes.map((s, k) => {
      const got = a.per[k];
      const word = (v) => (v.show === 'check' ? 'CHECK' : 'X "' + v.reason + '"');
      const want = s.kind === 'full' ? 'CHECK' : s.kind === 'tiny' ? 'nothing' : 'X';
      const ok = s.kind === 'tiny' ? got.length === 0 : got.length === 1 && (s.kind === 'full' ? got[0].show === 'check' : got[0].show === 'x');
      return { at: clock(s.start + t0), end: s.end, fin: s.fin ?? s.end, kind: s.kind, low: s.low, got: got.map(word), lag: got.map((v) => v.t - (s.fin ?? s.end)), want, ok };
    });
    // a stroke whose low came after a lost pose / out of position is not judged on purpose (walking to the phone): not counted as a break
    const outAt = r.positionLog.filter((p) => p.out).map((p) => p.t);
    const judged = (row) => !outAt.some((t) => row.end >= t - 200);
    // a result next to a rep the ENGINE counted (a press with the arms far above the usual path, which the stroke list leaves out) is a real press's result, not standing still
    const engineCounted = ev.filter((e) => /^\[REP #\d+\] GOOD/.test(e.line)).map((e) => e.t);
    const breaks = {
      wrong: rows.filter((x) => judged(x) && !x.ok && x.got.length >= 1 && (x.got.length === 1 || x.kind === 'tiny')),
      none: rows.filter((x) => judged(x) && x.got.length === 0 && x.kind !== 'tiny'),
      double: rows.filter((x) => x.got.length > 1),
      still: a.still.filter((v) => !outAt.some((t) => v.t >= t - 200) && !(v.src === 'watch' && engineCounted.some((t) => Math.abs(t - v.t) < 1000))).map((v) => clock(v.t + t0) + ' ' + (v.show === 'check' ? 'CHECK' : 'X ' + v.reason) + ' (' + v.src + ')'),
      late: rows.filter((x) => judged(x) && x.lag.some((l) => l > 600)),
    };
    // EARLY: a result (a cross, or a screen-given check) shown while the newest arm reading, from the last 0.6 s, says the arms are NOT back near the rack yet
    // (under the finish level - 1: 79 for a press): "a result fires too early, while he is still at the top of the rep" (Ari 2026-12-16). Native checks are the engine's own.
    const VTm = require('../../lib/verdictTiming.ts');
    const fin = VTm.finishLevel({ repExitThreshold: lines.repExitThreshold, topAngle: lines.topAngle }) - 1;
    const samples = ev.map((e) => { const m = /^\[REP-TRACE\][^\n]*?angle=([-\d.]+)/.exec(e.line) || /^\[METRIC\][^\n]*? value=([-\d.]+)/.exec(e.line); return m ? { t: e.t, v: +m[1] } : null; }).filter(Boolean);
    // the arm number AT the moment of the result: a straight line between the readings on both sides of it (the log has them 2.5 times a second outside a rep)
    const at = (t) => { let lo = null, hi = null; for (const x of samples) { if (x.t <= t) lo = x; else { hi = x; break; } } if (!lo || !hi || hi.t - lo.t > 700) return lo ? lo.v : null; return lo.v + (hi.v - lo.v) * (t - lo.t) / Math.max(1, hi.t - lo.t); };
    breaks.early = r.verdicts.filter((v) => v.show === 'x' && v.src !== 'native').map((v) => ({ v, m: at(v.t) })).filter((x) => x.m !== null && x.m < fin).map((x) => ({ at: clock(x.v.t + t0), src: x.v.src, metric: x.m }));
    let run = 0, worstRun = 0; for (const x of rows) { if (judged(x) && x.got.length === 0 && x.kind !== 'tiny') { run++; worstRun = Math.max(worstRun, run); } else run = 0; }
    breaks.worstRun = worstRun;
    res.push({ t0, rows, breaks, verdicts: r.verdicts, softReps: r.softReps, engineFromLog });
  }
  return res;
}

module.exports = { replay, sessions, clock };
