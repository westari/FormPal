/**
 * lib/exerciseRequests.ts (round 16) "Ask us to add it": each request (exercise name + date) is saved on the phone first, then to the user's account (table
 * exercise_requests, supabase_schema.sql). A request that could not reach the account yet (offline, not signed in) stays queued and is sent next time.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../constants/supabase';

const KEY = 'formpal_exercise_requests';
export interface ExerciseRequest { exercise: string; at: string; sent: boolean }

export const REQUEST_THANKS = 'Got it! Thanks for helping make FormPal better.';
export const NO_COACHING_NOTE = 'No camera coaching for this one yet. You can still log it.';
export const REQUEST_BUTTON = 'Ask us to add it';

async function load(): Promise<ExerciseRequest[]> {
  try { const raw = await AsyncStorage.getItem(KEY); const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v : []; } catch { return []; }
}
async function store(list: ExerciseRequest[]) { try { await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(-200))); } catch {} }

/** Send every queued request to the account. Safe to call any time; failures leave them queued. */
export async function flushExerciseRequests(): Promise<void> {
  const list = await load();
  if (!list.some((r) => !r.sent)) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const todo = list.filter((r) => !r.sent);
    const { error } = await supabase.from('exercise_requests').insert(todo.map((r) => ({ user_id: user.id, exercise: r.exercise, created_at: r.at })));
    if (error) return;
    todo.forEach((r) => { r.sent = true; });
    await store(list);
  } catch { /* offline: stays queued */ }
}

/** Save a request (name + date). Never throws, never makes the person wait for the network. */
export async function requestExercise(name: string, now: Date = new Date()): Promise<void> {
  const exercise = String(name || '').trim().slice(0, 120);
  if (!exercise) return;
  const list = await load();
  list.push({ exercise, at: now.toISOString(), sent: false });
  await store(list);
  void flushExerciseRequests();
}

export async function getExerciseRequests(): Promise<ExerciseRequest[]> { return load(); }
