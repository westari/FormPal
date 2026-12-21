/**
 * lib/appleHealth.ts (round 16) Apple Health, for real (HealthKit through @kingstinct/react-native-healthkit).
 *  - connect: asks permission on the Connect button. It READS body weight and WRITES workouts (nothing else).
 *  - the weight read from Health is added to the weight log (one entry per day, like a typed weight); a workout recap saves the workout to Health.
 *  - "Don't allow" is calm: iOS never tells an app whether a READ was refused, so the screen simply goes on. Writes that were refused are skipped quietly.
 *  - Needs a NATIVE build (the HealthKit module + the Health entitlement and the permission texts in app.json). In a build without the module (Expo Go, an old dev build)
 *    everything here answers 'unavailable' and does nothing; the app never crashes because of it.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWeightLog, logWeight } from './weightLog';

export const HEALTH_CHOICE_KEY = 'formpal_apple_health_choice';
export type HealthChoice = 'wanted' | 'declined';
export type HealthAccess = 'asked' | 'denied' | 'unavailable';

const WEIGHT_ID = 'HKQuantityTypeIdentifierBodyMass';
const WORKOUT_ID = 'HKWorkoutTypeIdentifier';

/** the module, or null where it does not exist (Android, web, a build made before it was added) */
let cached: any | undefined;
export function healthModule(): any | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS !== 'ios') return cached;
  try { const m = require('@kingstinct/react-native-healthkit'); cached = m && (m.default ?? m); if (cached && typeof cached.requestAuthorization !== 'function') cached = m; } catch { cached = null; }
  return cached;
}
/** test hook */
export function __setHealthModule(m: any | null) { cached = m; }

export async function isHealthAvailable(): Promise<boolean> {
  const hk = healthModule(); if (!hk) return false;
  try { return !!(await hk.isHealthDataAvailableAsync?.() ?? hk.isHealthDataAvailable?.()); } catch { return false; }
}

/** Shows the system Health permission sheet (read body weight, write workouts). 'asked' = the sheet was shown and closed (iOS does not say what was chosen for reads). */
export async function requestHealthAccess(): Promise<HealthAccess> {
  const hk = healthModule(); if (!hk) return 'unavailable';
  try {
    if (!(await isHealthAvailable())) return 'unavailable';
    await hk.requestAuthorization({ toRead: [WEIGHT_ID], toShare: [WORKOUT_ID] });
    return 'asked';
  } catch { return 'denied'; }
}

/** The newest body weight in Health, in pounds (null if none, or no access). */
export async function readHealthWeightLb(): Promise<{ lb: number; at: Date } | null> {
  const hk = healthModule(); if (!hk) return null;
  try {
    const rows = await hk.queryQuantitySamples(WEIGHT_ID, { limit: 1, ascending: false, unit: 'lb' });
    const r = rows && rows[0]; if (!r || !Number.isFinite(r.quantity)) return null;
    const lb = Math.round(r.quantity * 10) / 10;
    return lb >= 50 && lb <= 700 ? { lb, at: new Date(r.endDate ?? r.startDate ?? Date.now()) } : null;
  } catch { return null; }
}

/** Puts the newest Health weight in the weight log when it is newer than the newest typed one. Returns true if a weight was added. */
export async function syncWeightFromHealth(): Promise<boolean> {
  if ((await getHealthChoice()) !== 'wanted') return false;
  const w = await readHealthWeightLb(); if (!w) return false;
  const log = await getWeightLog();
  const last = log.length ? log[log.length - 1] : null;
  if (last && last.loggedAt >= w.at.getTime()) return false;
  if (last && Math.abs(last.weightLb - w.lb) < 0.05 && last.dateKey === dayKey(w.at)) return false;
  await logWeight(w.lb, w.at); return true;
}
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Saves a finished workout to Apple Health (strength training, from start for the real length). Quiet if Health is off or the write was refused. */
export async function saveWorkoutToHealth(o: { startMs: number; durationSec?: number; name?: string }): Promise<boolean> {
  if ((await getHealthChoice()) !== 'wanted') return false;
  const hk = healthModule(); if (!hk) return false;
  try {
    const start = new Date(o.startMs);
    const end = new Date(o.startMs + Math.max(60, Math.round(o.durationSec ?? 0)) * 1000);
    const type = hk.WorkoutActivityType?.traditionalStrengthTraining ?? 50;
    await hk.saveWorkoutSample(type, [], start, end, undefined, { FormPalWorkout: o.name ?? 'FormPal workout' });
    return true;
  } catch { return false; }
}

export async function saveHealthChoice(choice: HealthChoice): Promise<void> {
  try { await AsyncStorage.setItem(HEALTH_CHOICE_KEY, choice); } catch { /* the choice is only a convenience */ }
}
export async function getHealthChoice(): Promise<HealthChoice | null> {
  try { const v = await AsyncStorage.getItem(HEALTH_CHOICE_KEY); return v === 'wanted' || v === 'declined' ? v : null; } catch { return null; }
}
