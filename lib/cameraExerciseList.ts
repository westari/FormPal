/** lib/cameraExerciseList.ts (round 16) The "See all N" list: every exercise with camera coaching, grouped by muscle, A to Z. Reads the ONE list in constants/cameraExercises.ts. */
import { EXERCISE_CATALOG } from '../constants/exercises';
import { hasCameraCoaching, cameraExerciseCount } from '../constants/cameraExercises';

export const GROUP_LABELS: Record<string, string> = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', legs: 'Legs', core: 'Core' };
const ORDER = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];

export interface CameraGroup { key: string; label: string; names: string[] }

export function cameraExercisesByMuscle(): CameraGroup[] {
  const by: Record<string, string[]> = {};
  for (const e of EXERCISE_CATALOG as unknown as { id: string; displayName: string; muscleGroups: string[] }[]) {
    if (!hasCameraCoaching(e.id)) continue;
    const g = ORDER.find((k) => e.muscleGroups.includes(k)) ?? e.muscleGroups[0] ?? 'core';
    (by[g] ||= []).push(e.displayName);
  }
  return ORDER.filter((k) => by[k]?.length).map((k) => ({ key: k, label: GROUP_LABELS[k] ?? k, names: by[k].sort((a, b) => a.localeCompare(b)) }));
}

/** the sentences that describe the app (paywall and anywhere else): the count is always the real one */
export const cameraCoachingLine = (n = cameraExerciseCount()) => `Live camera coaching on ${n} exercises. We're always working on adding more.`;
export const cameraListLinkText = (n = cameraExerciseCount()) => `Wondering if your exercises are in there? See all ${n}`;
