/**
 * lib/setupGuide.ts
 *
 * The setup line before "Ready. Go!", written for someone who has never used the app. ONE decision, so the words, the confidence
 * number and Go can never disagree:
 *
 *   fit    the camera cannot see you steadily yet. The line says the ONE thing to do ("Step into view", "Step back further")
 *   ready  everything the exercise needs is visible: "Hold still" for about a second, then Go
 *
 * THE RULE (Ari, 2026-11-12): Ready when every joint the exercise needs is clearly visible and he is steady for about 1 second.
 * No rehearsal rep first. The old gate also wanted the hands at the shoulders, a full reach to the top and back, a held pause and the
 * confidence meter reading high; in the 2026-11-12 log it never said Ready although he stood fully in frame with his arms out and the
 * native setup had passed: the meter was capped at 35 by the "fit" step and the reach to the top was never "seen". If the hands leave
 * the frame at the top later, the Guide handles it during the set ("Keep your hands in view").
 *
 * The confidence cap per stage keeps the big number honest: it only reads 100 once the stage is "ready".
 * ALL NUMBERS ARE PLACEHOLDERS (one real log).
 */
import { GUIDE_LINES, fullBodyFor } from './guideCoach';

export type SetupStage = 'fit' | 'ready';

export const SETUP_TUNING = {
  capFit: 35, capReady: 100,
};

export interface SetupInputs {
  now: number;
  healthy: boolean;            // metric samples are flowing, no pose gap, no unreliable rejection in the recent window
  seen: boolean;               // any metric sample at all
  frameHint: boolean;          // a "Step into frame" / "Can't see arms" style hint is showing, or no person
  /** the Guide line for the hint that is showing (lib/guideCoach.ts guideLine), if any */
  hintLine?: string | null;
  handsExercise: boolean;      // wording: hands vs whole body
  /** debug logging on: metric samples are expected, so none at all means the body is not tracked */
  expectSamples?: boolean;
  /** (Ari 2026-11-27) Vision sees him, but the native setup says joints the exercise needs are NOT in view (wrists, hips ... cut off): he is too close */
  jointsMissing?: boolean;
  /** (2026-12-21) the exercise, so a full-body exercise says "Show full body" instead of "Move back" / "Step back further" */
  exerciseId?: string;
}

export interface SetupDecision { stage: SetupStage; text: string; cap: number; ready: boolean; /** show it at once, no calm delay */ urgent?: boolean }

export function createSetupGuide() {
  function update(i: SetupInputs): SetupDecision {
    // (Ari 2026-11-27) "Step into view" showed while he WAS in view, just too close: the camera starts with him standing at the phone (he just tapped it), and at
    // that distance Vision often finds no body at all. While setting up, "nobody found" is therefore said as "Move back", never "Step into view".
    const hinted = i.hintLine === GUIDE_LINES.intoPicture ? GUIDE_LINES.backUp : i.hintLine;
    const fitText = fullBodyFor(hinted ?? (i.handsExercise ? GUIDE_LINES.backHands : GUIDE_LINES.backBody), i.exerciseId) as string;
    // (Ari 2026-11-27: "Hold still" showed for 5 s at 25% while the native setup said wrists and hips were not in view: he was too close.) That is "Move back", at once.
    if (i.jointsMissing) return { stage: 'fit', text: fullBodyFor(GUIDE_LINES.backUp, i.exerciseId) as string, cap: SETUP_TUNING.capFit, ready: false, urgent: true };
    const blind = i.expectSamples !== false && !i.seen;
    if (blind || (i.seen && !i.healthy) || i.frameHint) return { stage: 'fit', text: fitText, cap: SETUP_TUNING.capFit, ready: false };
    return { stage: 'ready', text: GUIDE_LINES.holdStill, cap: SETUP_TUNING.capReady, ready: true };
  }
  return { update, reset() { /* no state: every answer comes from the inputs */ } };
}
export type SetupGuide = ReturnType<typeof createSetupGuide>;

/** (2026-12-21) the setup line on screen is a "get the camera to see you" line (not "Hold still" / "Ready. Go!"): the confidence number is then capped at the step's cap, so the words and the number agree. */
export function setupLineIsProblem(phase: string, shown: string | null, stage: SetupStage | null | undefined): boolean {
  return phase === 'setup' && !!shown && stage === 'fit' && shown !== GUIDE_LINES.holdStill && shown !== GUIDE_LINES.ready;
}
export function capSetupMeter(target: number, problem: boolean): number { return problem ? Math.min(target, SETUP_TUNING.capFit) : target; }
