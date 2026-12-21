/**
 * lib/crashReporter.ts  (2026-12-21) the free crash reporter: Sentry (free "Developer" plan, 5,000 errors a month).
 *
 * OFF until a Sentry address (DSN) is set: put it in the build as EXPO_PUBLIC_SENTRY_DSN (GitHub Actions secret / .env) or in app.json extra.sentryDsn.
 * Without one, or in a development build, every function here does nothing, so the app can never break because of it.
 * NATIVE: @sentry/react-native has native code, so it needs the next iOS build (the Expo plugin is in app.json).
 */
import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';
import { crashReportingOn, resolveDsn, scrubEvent } from './crashReportConfig';

let started = false;
const env = () => ({ envDsn: process.env.EXPO_PUBLIC_SENTRY_DSN, configDsn: (Constants.expoConfig?.extra as any)?.sentryDsn as string | undefined, isDev: __DEV__ });

export function initCrashReporter(): boolean {
  if (started) return true;
  try {
    const e = env();
    if (!crashReportingOn(e)) { if (__DEV__) console.log('[CRASH] reporter off (' + (e.isDev ? 'development build' : 'no Sentry address set') + ')'); return false; }
    Sentry.init({
      dsn: resolveDsn(e) as string,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      enableAutoSessionTracking: true,
      attachScreenshot: false,   // the screen can show the camera view and a body
      beforeSend: (event: any) => scrubEvent(event),
    });
    started = true;
    return true;
  } catch { return false; }
}

/** a caught problem worth knowing about (never throws) */
export function reportError(err: unknown, where?: string): void {
  if (!started) return;
  try { Sentry.captureException(err, where ? { tags: { where } } : undefined); } catch { /* never break the app for a report */ }
}

export const wrapRoot = <T extends React.ComponentType<any>>(C: T): T => { try { return Sentry.wrap(C) as unknown as T; } catch { return C; } };
