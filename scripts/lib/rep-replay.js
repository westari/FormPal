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
    const mm = ml && /enter=([-\d.]+) exit=([-\d.]+) .*? top=([-\d.]+)/.exec(ml.line);
    const lines = { repEnterThreshold: mm ? +mm[1] : 50, repExitThreshold: mm ? +mm[2] : 58, topAngle: mm ? +mm[3] : 84, barely: 0.9 };
    const engineFromLog = seg.some((r) => /^\[ATTEMPT-MISSED\] shoulderPress/.test(r.line));
    const r = P.run(ev, { exerciseId: 'shoulderPress', engineFromLog, tickMs: 50, ...opts });
    const strokes = T.strokesFrom(ev, lines, 0, 1e12);
    const a = T.assign(strokes, r.verdicts);
    const rows = strokes.map((s, k) => {
      const got = a.per[k];
      const word = (v) => (v.show === 'check' ? 'CHECK' : 'X "' + v.reason + '"');
      const want = s.kind === 'full' ? 'CHECK' : 'X';
      const ok = got.length === 1 && (s.kind === 'full' ? got[0].show === 'check' : got[0].show === 'x');
      return { at: clock(s.start + t0), end: s.end, kind: s.kind, low: s.low, got: got.map(word), lag: got.map((v) => v.t - s.end), want, ok };
    });
    // a stroke whose low came after a lost pose / out of position is not judged on purpose (walking to the phone): not counted as a break
    const outAt = r.positionLog.filter((p) => p.out).map((p) => p.t);
    const judged = (row) => !outAt.some((t) => row.end >= t - 200);
    const breaks = {
      wrong: rows.filter((x) => judged(x) && !x.ok && x.got.length === 1),
      none: rows.filter((x) => judged(x) && x.got.length === 0),
      double: rows.filter((x) => x.got.length > 1),
      still: a.still.filter((v) => !outAt.some((t) => v.t >= t - 200)).map((v) => clock(v.t + t0) + ' ' + (v.show === 'check' ? 'CHECK' : 'X ' + v.reason) + ' (' + v.src + ')'),
      late: rows.filter((x) => judged(x) && x.lag.some((l) => l > 600)),
    };
    let run = 0, worstRun = 0; for (const x of rows) { if (judged(x) && x.got.length === 0) { run++; worstRun = Math.max(worstRun, run); } else run = 0; }
    breaks.worstRun = worstRun;
    res.push({ t0, rows, breaks, verdicts: r.verdicts, softReps: r.softReps, engineFromLog });
  }
  return res;
}

module.exports = { replay, sessions, clock };
