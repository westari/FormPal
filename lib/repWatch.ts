/**
 * lib/repWatch.ts
 *
 * WHEN THE ENGINE GETS STUCK IN A REP (Ari 2026-11-28, shoulder press: "it counted only about half his reps, two reps in a row got nothing, standing still got a
 * green check, two reps counted at once").
 *
 * What the 2026-11-28 log shows: the native engine finishes a press only when its start-position gate says the elbows are back BELOW the shoulders by a margin
 * (startMin 0.015). He held the rack with his elbows almost exactly level with the shoulders (the arm number sat at 86-88 for seconds), the gate read about
 * 0.01, so the engine stayed "in the rep" (its own state=down) while he did 2, then 5 more full presses. While it is in a rep it also does not look for half reps.
 * When his elbows finally drifted down (standing still), it counted ONE rep for all of them: the green check while he stood still. That is native behaviour.
 * The definition's startMin is now 0 (constants/exerciseDefinitions.ts), which fixes the cause; this watch makes sure the screen still does the right thing if the
 * engine gets stuck in a rep again for any reason:
 *   - it follows the arm number itself (the engine's own frames, [REP-TRACE] 10 a second while it is in a rep);
 *   - a FULL press (the number went under the rep line and came back to the start zone) that the engine does not count within NATIVE_WAIT_MS while the engine is
 *     still stuck in its rep gets its check from here, and counts;
 *   - a HALF press (left the start zone, never got to the rep line, came back) while the engine is stuck gets its cross from here, at once;
 *   - the ONE late count the engine then makes for that stuck stretch is absorbed: no check, no extra rep (he already got one for each press).
 * When the engine is not stuck it does all of this itself and this watch stays quiet.
 */
import { createRestTracker } from './verdictTiming';
export const NATIVE_WAIT_MS = 520;   // PLACEHOLDER: the engine counted a normal press 300-500 ms after the arms were back in the 11-27 / 11-28 logs: it gets that chance first (its check can carry a form fault)
/** a half press the engine did not report at all (its half-rep tracker drops quick dips) gets its cross this long after the arms are back. PLACEHOLDER. */
export const HALF_WAIT_MS = 150;
/** ...and not before the arms are back near the rack (the finish level), or at most this long after the stroke's end (2026-12-16: a cross must not fire at the top of the stroke) */
export const HALF_MAX_WAIT_MS = 700;
const MIN_REAL_STROKE_R = 0.55;   // lib/verdictTiming.ts MIN_REAL_STROKE_R

/** barely = how far past the rep line a rep must go or the engine throws it away (its phantom guard: |enter - goodROM| x phantomGuardFraction, 0.9 for presses) */
export interface RepWatchLines { enter: number; startLevel: number; /** the arms are back near the rack (lib/verdictTiming.ts finishLevel); default = startLevel */ finishLevel?: number; barely?: number; /** one rep span R (|start value - goodROM|): a stroke smaller than MIN_REAL_STROKE_R of it is a wobble */ span?: number }
export type RepWatchEvent = { kind: 'full' | 'half'; t: number; low: number; endT: number; why: 'stuck' | 'barely' | 'unreported' };

export function createRepWatch(lines: RepWatchLines) {
  let out = false, low = 999, lowAt = 0, strokeStuck = false, seenTop = false;
  let lastInRepAt = -1e12, wasInRep = false, lastRepMin = Infinity;
  // (2026-12-19) a QUEUE: two full presses back to back, the second starting before the first one's wait is over, used to overwrite the first (12-19 log, 07:38.9: two presses, one result)
  let pendingFulls: { t: number; low: number; lowAt: number }[] = [];
  let pendingHalf: { t: number; low: number; lowAt: number; start: number; rest: number; stuckStroke?: boolean } | null = null;
  let strokeRest = 0;
  let strokeStart = 0, lastEngineHalfAt = -1e12, lastV = 0, lastVAt = -1e12;
  const finish = lines.finishLevel ?? lines.startLevel;
  // where the stroke started from = his RACK: the middle of the in-zone readings of the last 3 s (not the highest: the overshoot at the top of a press made the settle back to the rack look like a stroke)
  const restT = createRestTracker((x) => x >= (lines.startLevel + lines.enter) / 2);
  const tiny = (lowV: number) => !!lines.span && (strokeRest - lowV) / lines.span < MIN_REAL_STROKE_R;
  let answered = false;                      // the last stroke has had its result and no new stroke has started
  let owed = false;                          // the engine owes ONE late count for a stuck stretch: absorb it
  let barelyAnswered = false;                // a press that only just touched the rep line got its cross here: the engine's phantom rejection of it gets nothing more
  const barely = lines.barely ?? 0.9;
  const events: RepWatchEvent[] = [];
  const stuck = (now: number) => now - lastInRepAt < 300;
  return {
    /** an arm-number reading; inRep = the engine says it is in a rep (a [REP-TRACE] line, or a [METRIC] line with state=down); repMin = the engine's own lowest
     *  reading of its rep so far ([REP-TRACE] repMinAngle: it sees every frame, the log only some), used only when it goes down (a new low in THIS stroke) */
    sample(t: number, v: number, inRep: boolean, repMin?: number) {
      lastV = v; lastVAt = t;
      if (inRep) lastInRepAt = t;
      else if (owed && t - lastInRepAt > 1000) owed = false;   // the engine left its rep without counting it (rejected): it owes nothing
      if (inRep && !wasInRep) lastRepMin = Infinity;            // a new rep in the engine
      wasInRep = inRep;
      let newLow: number | null = null;
      if (typeof repMin === 'number' && isFinite(repMin) && repMin < lastRepMin) { newLow = repMin; lastRepMin = repMin; }
      if (!out) {
        const r0 = restT.get(t); restT.push(t, v);
        if (v >= lines.startLevel) { seenTop = true; return; }
        if (!seenTop) return;   // (a stroke starts only from the start zone)
        // a stroke that STARTS while the engine is already in a rep: the engine is stuck in an earlier press
        out = true; low = v; lowAt = t; strokeStart = t; strokeStuck = inRep && t - lastInRepAt < 300; answered = false; strokeRest = r0 ?? lines.startLevel;
        if (newLow !== null && newLow < low) low = newLow;
        // (2026-12-19) a new stroke that starts before the last one's result is out, and the arms never got back near the rack in between, is the SAME movement (the
        // arms settling, then the next press): one result for the whole thing, never one for the dip and one for the press ("Go higher" while going up, then a check)
        if (pendingHalf) { const ph = pendingHalf; pendingHalf = null; if (ph.low <= low) { low = ph.low; lowAt = ph.lowAt; } strokeStart = ph.start; strokeStuck = strokeStuck || !!ph.stuckStroke; strokeRest = ph.rest; }
        return;
      }
      restT.push(t, v);
      if (newLow !== null && newLow < low) { low = newLow; lowAt = t; }
      if (v < low) { low = v; lowAt = t; }
      if (v >= lines.startLevel) {
        out = false;
        if (low < lines.enter - barely) pendingFulls.push({ t, low, lowAt });
        else if (low < lines.enter && !strokeStuck) { events.push({ kind: 'half', t: lowAt, low, endT: t, why: 'barely' }); barelyAnswered = true; }   // it only just touched the rep line: the engine will throw it away (its phantom guard) only later, when its gate lets it finish
        else if (tiny(low)) { /* a wobble (smaller than a real half rep): no result */ }
        else if (strokeStuck && stuck(t)) pendingHalf = { t, low, lowAt, start: strokeStart, rest: strokeRest, stuckStroke: true };   // the engine looks for half reps only when it is NOT in a rep: its cross comes once the arms are back near the rack
        else if (!strokeStuck) pendingHalf = { t, low, lowAt, start: strokeStart, rest: strokeRest };   // the engine reports it itself, at the turn; if it does not, it gets its cross here
      }
    },
    /** call often (every frame or every 50-200 ms) */
    tick(now: number) {
      // back near HIS rack (the middle of his own readings before the stroke, 3 under it), never above the finish level and never under the start zone
      if (pendingHalf && now - pendingHalf.t >= HALF_WAIT_MS && ((now - lastVAt < 600 && lastV >= Math.max(lines.startLevel, Math.min(finish, pendingHalf.rest - 3))) || now - pendingHalf.t >= HALF_MAX_WAIT_MS)) {
        const p = pendingHalf; pendingHalf = null;
        if (p.stuckStroke) { if (!answered) { events.push({ kind: 'half', t: p.lowAt, low: p.low, endT: p.t, why: 'stuck' }); answered = true; } }
        else if (lastEngineHalfAt < p.start - 200 && !stuck(now) && !answered) { events.push({ kind: 'half', t: p.lowAt, low: p.low, endT: p.t, why: 'unreported' }); answered = true; }
      }
      if (pendingFulls.length) {
        const keep: typeof pendingFulls = [];
        for (const p of pendingFulls) {
          if (now - p.t < NATIVE_WAIT_MS) { keep.push(p); continue; }
          if (stuck(now)) { events.push({ kind: 'full', t: p.lowAt, low: p.low, endT: p.t, why: 'stuck' }); owed = true; answered = true; }
        }
        pendingFulls = keep;
      }
      return events.splice(0, events.length);
    },
    /** the engine counted a rep: true = it is the late count for a stretch this watch already answered (absorb it: no check, no extra rep) */
    nativeRep(): boolean {
      pendingHalf = null;
      if (pendingFulls.length) {
        // the engine counted the NEWEST press waiting; each earlier one it never counted (it was still inside its rep when the next press started) gets its check from here
        for (const p of pendingFulls.slice(0, -1)) { events.push({ kind: 'full', t: p.lowAt, low: p.low, endT: p.t, why: 'stuck' }); answered = true; }
        pendingFulls = []; owed = false; return false;
      }
      if (owed) { owed = false; return true; }
      return false;
    },
    /** the engine threw its rep away ([REP] rejected): it owes no late count */
    /** the engine reported a half rep itself (onAttemptMissed), or counted one: the stroke has its answer */
    engineHalf(t: number) { lastEngineHalfAt = t; },
    /** an engine half-rep event that comes AFTER the last stroke already had its result and before a new stroke started belongs to no stroke: ignore it */
    lateEngineHalf(): boolean { return !out && answered; },
    /** any result was shown for the stroke that just ended (a check, a cross from any source) */
    noteAnswered() { if (!out) answered = true; },
    nativeRejected(): boolean { owed = false; const b = barelyAnswered; barelyAnswered = false; return b; },
    reset() { pendingHalf = null; lastEngineHalfAt = -1e12; seenTop = false; wasInRep = false; lastRepMin = Infinity; out = false; low = 999; pendingFulls = []; restT.reset(); owed = false; lastInRepAt = -1e12; events.length = 0; },
  };
}
export type RepWatch = ReturnType<typeof createRepWatch>;
