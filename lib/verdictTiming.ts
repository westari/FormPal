/**
 * lib/verdictTiming.ts
 *
 * WHEN a verdict lands (Ari 2026-11-25): a check (good rep) and a cross (half rep) must come at the SAME moment, when the rep is finished: the arms are back at the
 * start position. The engine reports a counted rep only after it has seen the arms come back (the exit line held for a few frames, plus the start-position gate
 * where the exercise has one), but it reports a half rep the moment the stroke TURNS at its shallow bottom (ExerciseEngine.finishAttempt), which is earlier by
 * the time the arms need to get back up. So the screen holds a half rep's cross until the metric is back in the start zone (or a short maximum wait, so a cross
 * can never be lost or stay stuck).
 *
 * The start zone is the top part of the way from the exit line to the exercise's own start value (topAngle). PLACEHOLDER numbers: 60% and 1.1 s.
 */
export const START_ZONE_FRACTION = 0.6;
export const CROSS_MAX_WAIT_MS = 1100;
/** (Ari 2026-11-27: "both check and cross still come a bit late") The app sees the metric only about 2.5 times a second ([METRIC] every 0.4 s), so waiting for a
 *  reading that shows the arms back cost up to 0.4 s plus the 0.2 s screen tick (the 2026-11-27 log: crosses 125-551 ms after the engine event). In that log the arms
 *  were back about 0.2-0.3 s after the event (the next reading 0.2-0.4 s after it already showed them back), so the cross now lands this long after it unless a reading says the arms are still down at the bottom. A reading that shows the arms still out holds it
 *  (up to the max); a reading that shows them back shows it at once. PLACEHOLDER from that log. */
export const CROSS_EXPECTED_RETURN_MS = 600;

export interface StartLines { topAngle: number; repExitThreshold: number }

/** The metric value that counts as "back at the start position". */
export function startLevel(d: StartLines): number { return d.repExitThreshold + START_ZONE_FRACTION * (d.topAngle - d.repExitThreshold); }

/**
 * (Ari 2026-12-16: "a result fires too early, while he's still at the top of the rep") A half rep's cross used to be shown the moment a reading was back in the START ZONE
 * (60% of the way from the exit line to the start value: 73.6 for a press). A shallow half press (down to 69-73) turns at the edge of that zone, so the reading at the
 * turn already counted as "back", and the cross came at the top of the stroke, 11 ms after the engine's event (12-16 log, 07:49.4, metric 78.0). The cross now waits for
 * the arms to be back near the rack: FINISH_FRACTION of the way (85%: 80.1 for a press), or the expected return time.
 */
export const FINISH_FRACTION = 0.85;
export function finishLevel(d: StartLines): number { return d.repExitThreshold + FINISH_FRACTION * (d.topAngle - d.repExitThreshold); }
export function backAtFinish(value: number | null, d: StartLines): boolean {
  if (value === null || !isFinite(value)) return false;
  const lvl = finishLevel(d);
  return d.topAngle >= d.repExitThreshold ? value >= lvl : value <= lvl;
}

/**
 * (Ari 2026-12-16: "he did 2 half reps and got 3 results") A stroke smaller than this many rep spans (R = |start value - rep line's good-range target|) is the arms
 * settling or wobbling, not a half rep. The engine tells the size of each stroke in its log line ([ATTEMPT-MISSED] ... size=0.43R). Over all the real logs the real half
 * reps were 0.59R and up (0.59, 0.61, 0.67, 0.69, 0.70, 0.72, 0.75 ...), the wobbles 0.52R and under (0.52, 0.51, 0.49, 0.48, 0.47, 0.46, 0.43, 0.41, 0.39). PLACEHOLDER 0.55.
 */
export const MIN_REAL_STROKE_R = 0.55;
export function tinyStroke(sizeR: number | null | undefined): boolean { return typeof sizeR === 'number' && isFinite(sizeR) && sizeR < MIN_REAL_STROKE_R; }

/**
 * (Ari 2026-12-19, shoulder press: "Go higher fires when he is not moving at all, and right after a full rep") WHERE HIS RACK IS, for the stuck-rep watch (lib/repWatch.ts). A stroke is measured from the rack,
 * the level he holds between presses. The rack used to be the HIGHEST reading of the last 3 s, but right after a press the arms overshoot to the top (85-89) for a
 * moment before settling to the real rack (his 12-19 rack was 70-77): the settle from 85 down to 72 looked like a 0.6R stroke and got "Go higher". The rack is now the
 * MIDDLE (median) of the readings of the last 3 s that are above restFloor (not the press itself): a brief overshoot does not move it, a steady rack does. PLACEHOLDER window 3 s.
 */
export const REST_WINDOW_MS = 3000;
/** Readings count toward the rack when they are above the half-way point between the start zone and the rep line (61.8 for a press): the rack itself (his sits at 70-77, often
 *  just under the start zone) and the overshoot, never the press. */
export function restFloor(d: StartLines & { repEnterThreshold: number }): number { return (startLevel(d) + d.repEnterThreshold) / 2; }
export function createRestTracker(inZone: (v: number) => boolean) {
  let buf: { t: number; v: number }[] = [];
  return {
    push(t: number, v: number) { if (!isFinite(v) || !inZone(v)) return; buf.push({ t, v }); if (buf.length > 60) buf = buf.slice(-60); },
    /** the median of the in-zone readings in the last REST_WINDOW_MS before `now`; undefined when there are none */
    get(now: number): number | undefined {
      const a = buf.filter((x) => now - x.t <= REST_WINDOW_MS && x.t <= now + 50).map((x) => x.v).sort((p, q) => p - q);
      if (!a.length) return undefined;
      const m = a.length >> 1;
      return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    },
    reset() { buf = []; },
  };
}

/**
 * (2026-12-19) The screen's own attempt detector (the backup for a stroke the engine gave no verdict) called a 9.8-degree drift over 6 s (arms 78 -> 68.6 -> 78, 0.34 rep
 * spans, standing still) a missed rep and the silent watch gave it "Go higher" (12-19 log, 53:58). A swing (highest to lowest reading of the attempt) under this many rep
 * spans is not a rep attempt. PLACEHOLDER 0.4: just over the engine's own 0.35R minimum; every real half rep in the logs swings 0.5R or more.
 */
export const MIN_ATTEMPT_SWING_R = 0.4;
export function tinySwing(high: number, low: number, span: number): boolean { return isFinite(high) && isFinite(low) && span > 0 && Math.abs(high - low) / span < MIN_ATTEMPT_SWING_R; }

/** Is the metric (last reading) back in the start zone? Works whichever way the exercise's metric runs. */
export function backAtStart(value: number | null, d: StartLines): boolean {
  if (value === null || !isFinite(value)) return false;
  const lvl = startLevel(d);
  return d.topAngle >= d.repExitThreshold ? value >= lvl : value <= lvl;
}

export interface PendingCross { reason: string; at: number; /** the half rep's own bottom (engine reached) */ reached?: number; /** where THIS person's rack is (the highest reading of the last 3 s before the stroke): the cross waits for the arms to be back within 3 of it, at most finishLevel */ rest?: number }

/** The level the arms must be back at before a cross shows: near the rack, but never above finishLevel (80 for a press) and never under the start zone. */
export function finishFor(p: { rest?: number }, d: StartLines): number {
  const f = finishLevel(d);
  if (typeof p.rest !== 'number' || !isFinite(p.rest)) return f;
  return d.topAngle >= d.repExitThreshold ? Math.max(startLevel(d), Math.min(f, p.rest - 3)) : Math.min(startLevel(d), Math.max(f, p.rest + 3));
}

/** Is this held cross due now? why = the words for the log. */
export function crossDue(p: PendingCross, now: number, value: number | null, d: StartLines): { due: boolean; why: string } {
  if (value !== null && isFinite(value) && (d.topAngle >= d.repExitThreshold ? value >= finishFor(p, d) : value <= finishFor(p, d))) return { due: true, why: 'the arms are back at the start position' };
  // the expected return time is up: show it, unless the newest reading says the arms are still down at the half rep's own bottom (a pause there holds it)
  const stillAtBottom = value !== null && typeof p.reached === 'number' && isFinite(p.reached) && (d.topAngle >= d.repExitThreshold ? value <= p.reached + 3 : value >= p.reached - 3);
  // (2026-12-16) only when NO reading has come since the turn: a reading that shows the arms still on the way up (a slow, controlled return) holds the cross until the
  // next reading shows them back (or the most it may wait), so it never fires while he is still at the top of the stroke
  if (value === null && !stillAtBottom && now - p.at >= CROSS_EXPECTED_RETURN_MS) return { due: true, why: `the arms are about back (${CROSS_EXPECTED_RETURN_MS} ms after the turn${value === null ? ', no newer reading' : ', on the way up at ' + value.toFixed(1)})` };
  if (now - p.at >= CROSS_MAX_WAIT_MS) return { due: true, why: `waited the most (${CROSS_MAX_WAIT_MS} ms)` };
  return { due: false, why: '' };
}

/**
 * (Ari 2026-11-27) BARELY MOVING IS NOT A REP. The engine ends a stroke after a turn of only 15% of the rep range (ExerciseEngine.trackAttempt), so a small wobble at the
 * top right after a verdict (the arms settling, a little bounce) came out as a second "half rep" ("Go lower" twice for one rep, feedback while barely moving).
 * A stroke counts as a rep attempt only if it LEFT the start zone (the same start zone the held cross waits for). In the 2026-11-27 log the wobbles reached
 * 74.6 to 77.7 and every real half rep 52 to 69; the start zone for shoulder press begins at 73.6, between the two.
 */
export function leftStartZone(reached: number | null | undefined, d: StartLines): boolean {
  if (reached === null || reached === undefined || !isFinite(reached)) return true;   // no number: never drop a verdict on a guess
  return !backAtStart(reached, d);
}

/**
 * A half rep that went at least HALFWAY down from the start zone to the rep line (shoulder press: 61.8, between 73.6 and 50). Only such a stroke may get its cross
 * while Movement Match is low after a rest (Coach strokeOnPath): a resting wobble at the edge of the start zone (2026-11-13 log: dips to 70-72 while he stood at
 * 74) never does. 2026-11-27: the half rep after a 5 s rest reached 55.7.
 */
export function deepHalfRep(reached: number | null | undefined, d: StartLines & { repEnterThreshold: number }): boolean {
  if (reached === null || reached === undefined || !isFinite(reached)) return false;
  const mid = (startLevel(d) + d.repEnterThreshold) / 2;
  return d.topAngle >= d.repExitThreshold ? reached <= mid : reached >= mid;
}
