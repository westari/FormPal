/**
 * scripts/lib/rep-truth.js
 * WHAT HE ACTUALLY DID, from a real log's arm number (the engine's own frames: [REP-TRACE] 10 a second in a rep, [METRIC] 2.5 a second otherwise), and what each
 * stroke got from a replay. Used by scripts/test-rep-results.js.
 *
 * A stroke = the number leaves the start zone (goes under startLevel, lib/verdictTiming.ts) and comes back into it. FULL = it went under the rep line (enter),
 * HALF = it did not. Its END is the moment it is back in the start zone ("the rep finishes"). Standing still = no stroke.
 * NOTE: between reps the log has the number only 2.5 times a second, so a very quick half press can fall between two readings and be missed here; the engine's own
 * half-rep events ([ATTEMPT-MISSED], it sees every frame) are added as strokes when no stroke was found around them.
 */
const VT = require('../../lib/verdictTiming.ts');

function strokesFrom(events, lines, from, to) {
  const sl = VT.startLevel(lines), enter = lines.repEnterThreshold, barely = lines.barely ?? 0.9;
  const fr = [];
  let inRep = false, lastRepMin = Infinity;
  for (const e of events) {
    if (e.t < from || e.t > to) continue;
    const tr = /^\[REP-TRACE\][^\n]*?angle=([-\d.]+) repMinAngle=([-\d.]+)/.exec(e.line);
    const m = tr || /^\[METRIC\][^\n]*? value=([-\d.]+)/.exec(e.line);
    if (!m) continue;
    // the engine's own lowest reading of its rep (it sees every frame): a NEW low belongs to the stroke in progress
    let low2 = null;
    if (tr) { if (!inRep) lastRepMin = Infinity; inRep = true; const r = +tr[2]; if (r < lastRepMin) { low2 = r; lastRepMin = r; } }
    else if (/ state=up /.test(e.line)) inRep = false;
    fr.push({ t: e.t, v: +m[1], low2 });
  }
  const out = []; let cur = null, seenTop = false;
  for (const f of fr) {
    if (!cur) { if (f.v >= sl) { seenTop = true; continue; } if (f.v >= sl - 2) seenTop = true; if (!seenTop || f.v >= sl - 2) continue; cur = { start: f.t, low: f.v, lowAt: f.t }; if (f.low2 !== null && f.low2 < cur.low) cur.low = f.low2; continue; }
    if (f.low2 !== null && f.low2 < cur.low) cur.low = f.low2;
    if (f.v < cur.low) { cur.low = f.v; cur.lowAt = f.t; }
    // FULL = clearly past the rep line: the engine itself throws away a rep that is less than `barely` past it (its phantom guard)
    if (f.v >= sl) { cur.end = f.t; cur.kind = cur.low < enter - barely ? 'full' : 'half'; out.push(cur); cur = null; }
  }
  // the engine's own half-rep events where the readings missed the stroke
  for (const e of events) {
    if (e.t < from || e.t > to) continue;
    const m = /^\[ATTEMPT-MISSED\] (?!from )\S+ short_bottom reached=([-\d.]+)/.exec(e.line);
    if (!m || +m[1] >= sl) continue;
    if (out.some((s) => e.t >= s.start - 500 && e.t <= s.end + 500)) continue;
    out.push({ start: e.t - 400, low: +m[1], lowAt: e.t - 150, end: e.t + 200, kind: 'half', fromEngine: true });
  }
  // arms dropped far below the press (walking away, picking something up): not a press
  return out.sort((a, b) => a.start - b.start).filter((s) => s.low > enter - 0.8 * (lines.topAngle - enter) - 10);
}

/** Assigns each SHOWN result to a stroke: the stroke whose end is closest to it, from 0.3 s before its end to 2.5 s after (a result can never be for a stroke that
 *  has not started). Results with no stroke = given while standing still. */
function assign(strokes, verdicts) {
  const shown = verdicts.filter((v) => v.show);
  const per = strokes.map(() => []); const still = [];
  for (const v of shown) {
    let best = -1, bd = 1e12;
    strokes.forEach((s, k) => { if (v.t >= s.start && v.t >= s.end - 300 && v.t <= s.end + 2500) { const d = Math.abs(v.t - s.end); if (d < bd) { bd = d; best = k; } } });
    if (best < 0) still.push(v); else per[best].push(v);
  }
  return { per, still };
}

function expectedWord(kind) { return kind === 'full' ? 'CHECK' : 'X'; }

module.exports = { strokesFrom, assign, expectedWord };
