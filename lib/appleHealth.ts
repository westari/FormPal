/**
 * lib/appleHealth.ts
 *
 * The onboarding's "Connect to Apple Health" choice. WHAT IS REAL TODAY: the choice is saved on the phone ('wanted' for Connect, 'declined' for Not now), so a later
 * build can ask the system for permission without asking the question again. WHAT IS NOT: this build has no HealthKit module (the app has none, and adding one needs
 * a new native build with the Health entitlement), so requestHealthAccess() answers 'unavailable' and the system permission sheet is NOT shown. The screen never says
 * the Health data is connected: it only records that he wants it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const HEALTH_CHOICE_KEY = 'formpal_apple_health_choice';
export type HealthChoice = 'wanted' | 'declined';

/** What FormPal would read from Apple Health (read only): shown on the screen and used for the permission request when HealthKit exists. */
export const HEALTH_READS = ['Weight', 'Workouts'] as const;

export async function requestHealthAccess(): Promise<'granted' | 'denied' | 'unavailable'> {
  // no HealthKit module in this build: nothing to ask the system yet
  return 'unavailable';
}

export async function saveHealthChoice(choice: HealthChoice): Promise<void> {
  try { await AsyncStorage.setItem(HEALTH_CHOICE_KEY, choice); } catch { /* the choice is only a convenience */ }
}
export async function getHealthChoice(): Promise<HealthChoice | null> {
  try { const v = await AsyncStorage.getItem(HEALTH_CHOICE_KEY); return v === 'wanted' || v === 'declined' ? v : null; } catch { return null; }
}
