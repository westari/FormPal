/**
 * lib/cloudSnapshot.ts  (2026-12-21)
 *
 * "Sign out and back in: everything comes back." Before this, only the plan, the workout history (session log) and the streak were saved to the cloud. His onboarding
 * answers were saved once at sign-up and never put back on a new phone; his weight log, profile details (age, height, units, days, pinned), name and place were never
 * saved at all; progress photos went up but never came back down.
 *
 * ONE blob, no database change needed: the answers row (onboarding_answers.answers, a jsonb column) also carries a "__snapshot" of the small local keys below.
 *   local -> cloud : pushSnapshotToCloud() (right after sign-up, and a few seconds after every weight / profile change: scheduleSnapshotPush())
 *   cloud -> local : restoreSnapshotFromCloud(blob) (right after signing back in)
 * The pure parts (pack / unpack / collect / apply) take the storage as a parameter so scripts/test-saving.js can run them with a fake phone and a fake cloud.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** the local home of the onboarding answers (there was none: they only lived in memory until the app closed) */
export const ANSWERS_LOCAL_KEY = 'formpal_onboarding_answers';
export const SNAPSHOT_FIELD = '__snapshot';
/** the small local keys that travel in the snapshot (raw strings, restored byte for byte) */
export const SNAPSHOT_KEYS = ['formpal_weight_log', 'formpal_profile_details', 'formpal_customization', 'formpal_location', 'formpal_saved_workouts', 'formpal_audio_settings'] as const;

export interface KV { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> }

export type Snapshot = Record<string, string>;

export function packBlob(answers: Record<string, any>, snapshot: Snapshot): Record<string, any> {
  const { [SNAPSHOT_FIELD]: _old, ...clean } = answers || {};
  return { ...clean, [SNAPSHOT_FIELD]: snapshot };
}
export function unpackBlob(blob: Record<string, any> | null | undefined): { answers: Record<string, any>; snapshot: Snapshot } {
  if (!blob || typeof blob !== 'object') return { answers: {}, snapshot: {} };
  const { [SNAPSHOT_FIELD]: snap, ...answers } = blob;
  const snapshot: Snapshot = {};
  if (snap && typeof snap === 'object') for (const k of SNAPSHOT_KEYS) if (typeof (snap as any)[k] === 'string') snapshot[k] = (snap as any)[k];
  return { answers, snapshot };
}
export async function collectSnapshot(storage: KV = AsyncStorage): Promise<Snapshot> {
  const out: Snapshot = {};
  for (const k of SNAPSHOT_KEYS) { try { const v = await storage.getItem(k); if (typeof v === 'string' && v) out[k] = v; } catch { /* a missing key is just not in the snapshot */ } }
  return out;
}
export async function applySnapshot(snapshot: Snapshot, storage: KV = AsyncStorage): Promise<number> {
  let n = 0;
  for (const k of SNAPSHOT_KEYS) { const v = snapshot[k]; if (typeof v === 'string') { await storage.setItem(k, v); n++; } }
  return n;
}
export async function loadLocalAnswers(storage: KV = AsyncStorage): Promise<Record<string, any>> {
  try { const raw = await storage.getItem(ANSWERS_LOCAL_KEY); const v = raw ? JSON.parse(raw) : {}; return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export async function saveLocalAnswers(answers: Record<string, any>, storage: KV = AsyncStorage): Promise<void> {
  try { await storage.setItem(ANSWERS_LOCAL_KEY, JSON.stringify(answers || {})); } catch { /* best effort */ }
}
/** Puts what the cloud had back on this phone: the answers and every snapshot key. Returns what it restored. */
export async function restoreBlobToLocal(blob: Record<string, any> | null | undefined, storage: KV = AsyncStorage): Promise<{ answers: number; keys: number }> {
  const { answers, snapshot } = unpackBlob(blob);
  const a = Object.keys(answers).length;
  if (a) await saveLocalAnswers(answers, storage);
  const keys = await applySnapshot(snapshot, storage);
  return { answers: a, keys };
}

// ── the cloud side (not run by the node test: it needs the real Supabase) ──────────────────────────────────────────────
export async function pushSnapshotToCloud(): Promise<{ error: string | null }> {
  try {
    const { saveOnboardingAnswersToCloud } = require('./formpalSync') as typeof import('./formpalSync');
    const blob = packBlob(await loadLocalAnswers(), await collectSnapshot());
    const r = await saveOnboardingAnswersToCloud(blob);
    return { error: r.error ?? null };
  } catch (e: any) { return { error: e?.message ?? 'push_failed' }; }
}
/** set when this sign-in brought his plan down from the cloud: the end of onboarding must then NOT build a new plan over it */
let restoredFromCloud = false;
export const markRestoredFromCloud = (): void => { restoredFromCloud = true; };
export const wasRestoredFromCloud = (): boolean => restoredFromCloud;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
/** a few seconds after the last weight / profile change: save the snapshot (does nothing when signed out; never throws) */
export function scheduleSnapshotPush(delayMs = 4000): void {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = null; void pushSnapshotToCloud(); }, delayMs);
}
