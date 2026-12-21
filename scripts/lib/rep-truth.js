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
    if (f.v >= sl) { cur.end = f.t; cur.endAfter = f.t; cur.kind = cur.low < enter - barely ? 'full' : 'half'; out.push(cur); cur = null; }
  }
  // (2026-12-16) a stroke too small to be a half rep is a WOBBLE and gets no result: the engine's own size where it reported the stroke (it sees every frame), else the
  // size worked out from the readings (the highest reading of the last 3 s in the start zone down to the stroke's low, in rep spans)
  const span = Math.abs(lines.topAngle - (lines.rom ?? 55)), MIN = 0.55;
  // (2026-12-19) HIS RACK before a stroke = the middle of the readings of the last 3 s above the half-way point (restFloor), not the highest: the overshoot at the top of a press is not where he rests
  const floor = VT.restFloor(lines);
  const rackBefore = (t0) => { const a = fr.filter((f) => f.t < t0 && f.t >= t0 - 3000 && f.v >= floor).map((f) => f.v).sort((p, q) => p - q); if (!a.length) return sl; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const eng = events.filter((e) => e.t >= from && e.t <= to).map((e) => { const m = /^\[ATTEMPT-MISSED\] (?!from )\S+ short_bottom reached=([-\d.]+) needed=[-\d.]+ size=([\d.]+)R/.exec(e.line); return m ? { t: e.t, size: +m[2] } : null; }).filter(Boolean);
  for (const s of out) {
    if (s.kind !== 'half') continue;
    const near = eng.filter((x) => x.t >= s.start - 600 && x.t <= s.end + 500).sort((a, b) => Math.abs(a.t - s.end) - Math.abs(b.t - s.end))[0];
    let size;
    if (near) size = near.size;
    else { size = (rackBefore(s.start) - s.low) / span; }
    s.sizeR = size; if (size < MIN) s.kind = 'tiny';
  }
  // WHEN THE REP FINISHES: the arms back near the rack = the first reading after the stroke's low at or above (the rack - 3, at most the finish level): what "the rep
  // ended" means for a result's timing (the start zone alone is crossed on the way up, at the top of a small stroke)
  const finLvl = VT.finishLevel(lines);
  for (const s of out) {
    if (s.end === undefined) continue;
    const hi = Math.max(sl, ...fr.filter((f) => f.t < s.start && f.t >= s.start - 3000 && f.v >= sl).map((f) => f.v));
    const lvl = Math.max(sl, Math.min(finLvl, hi - 3));
    const f2 = fr.find((f) => f.t >= s.lowAt && f.v >= lvl);
    s.fin = f2 ? Math.max(f2.t, s.end) : s.end;
  }
  // the engine's own half-rep events where the readings missed the stroke (a wobble the readings saw does not hide a real half rep next to it)
  for (const e of events) {
    if (e.t < from || e.t > to) continue;
    const m = /^\[ATTEMPT-MISSED\] (?!from )\S+ short_bottom reached=([-\d.]+) needed=[-\d.]+ size=([\d.]+)R/.exec(e.line);
    if (!m || +m[1] >= sl || +m[2] < MIN) continue;
    if (out.some((x) => x.kind !== 'tiny' && e.t >= x.start - 500 && e.t <= x.end + 500)) continue;
    out.push({ start: e.t - 400, low: +m[1], lowAt: e.t - 150, end: e.t + 200, kind: 'half', fromEngine: true, sizeR: +m[2] });
  }
  for (let k = out.length - 1; k >= 0; k--) { const x = out[k]; if (x.kind === 'tiny' && out.some((y) => y !== x && y.fromEngine && y.start < x.end && y.end > x.start - 100)) out.splice(k, 1); }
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
  // (2026-12-19) two presses back to back: the first one's result came after the second one had started and is nearer the second one's end. When a stroke got two results
  // and the stroke before it got none, the earlier result belongs to the earlier stroke (that is a late result, not a double).
  strokes.forEach((s, k) => {
    if (per[k].length >= 2 && k > 0 && per[k - 1].length === 0 && strokes[k - 1].kind !== 'tiny') {
      const p = strokes[k - 1], v0 = per[k][0];
      if (v0.t >= p.start && v0.t >= p.end - 300 && v0.t <= p.end + 2500 && (v0.show === 'check') === (p.kind === 'full')) { per[k - 1].push(v0); per[k].shift(); }
    }
  });
  return { per, still };
}

function expectedWord(kind) { return kind === 'full' ? 'CHECK' : 'X'; }

module.exports = { strokesFrom, assign, expectedWord };
