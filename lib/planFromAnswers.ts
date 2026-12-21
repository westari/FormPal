/**
 * lib/planFromAnswers.ts  (2026-12-21)
 *
 * Found by scripts/test-plan-logic.js: nothing ever turned the onboarding answers into the REAL plan. The "Your plan is ready" page is a design; the plan the app runs
 * (store/planStore createPlan -> lib/planGenerator generatePlan) was never created at the end of onboarding (a new user got the starter template), and the answers for
 * injuries, session length, home equipment and the gym's missing equipment were never read by the generator at all.
 *
 * Pure (no React Native): answers -> PlanProfile, injuries -> exercises to leave out, session minutes -> exercises per session.
 */
import type { PlanProfile, Goal, Experience } from '../types/plan';

const norm = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

// ── injuries: which exercises load a body part that hurts ──────────────────────────────────────────────────────────────
// By exercise id, in plain words per body part. PLACEHOLDER judgement (common coaching practice, not medical advice): the app says "we'll avoid exercises that could
// aggravate these" and these lists are what that means. Never remove an entry because the plan runs short; the generator throws no exercise away silently otherwise.
const SQUATS = ['squat', 'gobletSquat', 'airSquat', 'frontSquat', 'backSquat', 'sumoSquat'];
const LUNGES = ['lunge', 'splitSquat', 'reverseLunge', 'stepUp', 'bulgarianSplitSquat'];
const PUSHUPS = ['pushup', 'kneePushup', 'inclinePushup', 'widePushup', 'diamondPushup', 'declinePushup', 'closegripPushup'];
const PRESSES = ['shoulderPress', 'overheadPress', 'arnoldPress', 'dumbbellShoulderPress', 'machineShoulderPress'];
const BENCH = ['chestPress', 'barbellBenchPress'];
const HINGES = ['romanianDeadlift', 'deadlift', 'goodMorning', 'kettlebellSwing', 'singleLegRDL', 'cablePullThrough'];
const ROWS = ['bentOverRow', 'barbellRow', 'singleArmRow', 'invertedRow', 'tBarRow', 'seatedCableRow', 'machineRow'];
const TRICEP_OVERHEAD = ['overheadTricepExtension', 'skullcrusher'];
const CURLS = ['curl', 'hammerCurl', 'concentrationCurl', 'preacherCurl', 'reverseCurl', 'cableCurl'];

export const INJURY_AVOID: Record<string, string[]> = {
  'Knees': [...SQUATS, ...LUNGES, 'jumpingJack', 'legCurl'],
  'Shoulders': [...PRESSES, ...BENCH, ...PUSHUPS, ...TRICEP_OVERHEAD, 'lateralRaise', 'frontRaise', 'dips', 'pullup', 'latPulldown'],
  'Lower back': [...HINGES, 'bentOverRow', 'barbellRow', 'tBarRow', 'backSquat', 'frontSquat', 'crunch', 'overheadPress'],
  'Wrists': [...PUSHUPS, ...CURLS, 'dips', 'frontSquat', 'skullcrusher', 'barbellBenchPress', 'chestPress'],
  'Neck': [...PRESSES, 'crunch', 'backSquat', 'facePull', 'pullup', 'kettlebellSwing'],
  'Hips': [...SQUATS, ...LUNGES, ...HINGES, 'jumpingJack'],
};
export const INJURY_NONE = 'No injuries. All clear';

export function exerciseAvoidedByInjuries(exerciseId: string, injuries: readonly string[] | undefined): boolean {
  if (!injuries || !injuries.length) return false;
  return injuries.some((i) => (INJURY_AVOID[i] ?? []).includes(exerciseId));
}

// ── session length -> how many exercises a session holds ───────────────────────────────────────────────────────────────
// One exercise takes: its sets x (about 40 s of work + the rest between sets) + about a minute to set up and move on. PLACEHOLDER timings (no measured data yet).
export const WORK_SECONDS_PER_SET = 40;
export const SETUP_MINUTES_PER_EXERCISE = 1;
export function minutesPerExercise(sets: number, restSeconds: number): number { return sets * (WORK_SECONDS_PER_SET + restSeconds) / 60 + SETUP_MINUTES_PER_EXERCISE; }
export function exercisesPerSession(minutes: number, sets: number, restSeconds: number): number {
  return Math.max(2, Math.min(10, Math.round(minutes / minutesPerExercise(sets, restSeconds))));
}
export function estimateSessionMinutes(exercises: { targetSets: number; restSeconds: number }[]): number {
  return exercises.reduce((m, e) => m + minutesPerExercise(e.targetSets, e.restSeconds), 0);
}
/** "15-20 min" -> 18, "30 min" -> 30, "75+ min" -> 75; anything else: undefined (the generator then uses its own default) */
export function sessionMinutesFromAnswer(v: unknown): number | undefined {
  const s = norm(v); const m = /(\d+)(?:\s*-\s*(\d+))?/.exec(s);
  if (!m) return undefined;
  const a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
  const n = Math.round((a + b) / 2);
  return n >= 10 && n <= 180 ? n : undefined;
}

// ── equipment ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// (values of constants/exercises.ts Equipment: none, dumbbell, barbell, machine, cable, pullup_bar)
export function equipmentFromAnswers(a: Record<string, any>): string[] {
  const loc = norm(a.trainingLocation);
  const home = new Set<string>(['none']);
  const hasHome = list(a.homeEquipment);
  if (hasHome.includes('Dumbbells') || hasHome.includes('Kettlebells')) home.add('dumbbell');
  if (hasHome.includes('Pull-up bar')) home.add('pullup_bar');
  if (hasHome.includes('Barbell & plates')) home.add('barbell');
  const gym = new Set<string>(['none', 'dumbbell', 'barbell', 'machine', 'cable', 'pullup_bar']);
  const missing = list(a.gymMissingEquipment);
  if (missing.includes('Free weights')) { gym.delete('dumbbell'); gym.delete('barbell'); }
  if (missing.includes('Cable machines')) gym.delete('cable');
  if (missing.includes('Leg machines') || missing.includes('Chest / press machines') || missing.includes('Back / row machines')) gym.delete('machine');
  if (missing.includes('Squat rack')) gym.delete('barbell');
  if (loc === 'Home') return [...home];
  if (loc === 'Gym') return [...gym];
  if (loc === 'Mix of both') return [...new Set([...gym, ...home])];
  return [...home];   // no answer: the safe small list
}

export function planProfileFromAnswers(a: Record<string, any>): PlanProfile {
  const g = norm(a.mainGoal);
  const goal: Goal = g.startsWith('Lose fat & build') || g.startsWith('Tone up') ? 'toned' : g.startsWith('Lose fat') ? 'weightloss' : g.startsWith('Build muscle') ? 'strength' : 'general';
  const e = norm(a.experience);
  const experience: Experience = e === 'Advanced' ? 'advanced' : e === 'Intermediate' ? 'intermediate' : 'beginner';
  const days = parseInt(norm(a.daysPerWeek), 10);
  const daysPerWeek = Number.isFinite(days) ? Math.max(1, Math.min(7, days)) : 3;
  const loc = norm(a.trainingLocation);
  const location = loc === 'Home' ? 'home' : 'gym';   // "Mix of both" trains at a gym part of the time: its equipment list comes from equipmentFromAnswers
  const injuries = list(a.injuries).filter((i) => i !== INJURY_NONE && INJURY_AVOID[i]);
  const sessionMinutes = sessionMinutesFromAnswer(a.duration);
  const profile: PlanProfile = { goal, experience, daysPerWeek, location: location as PlanProfile['location'], equipment: equipmentFromAnswers(a) };
  if (injuries.length) profile.injuries = injuries;
  if (sessionMinutes) profile.sessionMinutes = sessionMinutes;
  return profile;
}
