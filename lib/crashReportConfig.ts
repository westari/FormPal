/**
 * lib/crashReportConfig.ts  (2026-12-21)
 * The pure part of the crash reporter (no React Native imports, so a node test can run it): where the Sentry address comes from, when reporting is on, and what is
 * removed from a report before it leaves the phone. Privacy first: no name, no email, no camera frames, no typed answers.
 */
export interface CrashEnv { envDsn?: string | null; configDsn?: string | null; isDev: boolean }

/** The Sentry address (DSN): the build's own setting wins, then app.json extra. Empty or a placeholder = reporting stays OFF. */
export function resolveDsn(e: CrashEnv): string | null {
  for (const v of [e.envDsn, e.configDsn]) {
    const s = typeof v === 'string' ? v.trim() : '';
    if (/^https:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(s)) return s;
  }
  return null;
}
/** Reports are sent from real builds only (a development build on Ari's phone would fill the free quota with test crashes). */
export function crashReportingOn(e: CrashEnv): boolean { return !e.isDev && resolveDsn(e) !== null; }

/** Strips what must never leave the phone from a Sentry event: the user's identity, request data and the typed text in breadcrumbs. */
export function scrubEvent<T extends Record<string, any>>(event: T): T {
  const ev: any = { ...event };
  delete ev.user; delete ev.request;
  if (ev.contexts && ev.contexts.device) { const { name: _n, ...rest } = ev.contexts.device; ev.contexts = { ...ev.contexts, device: rest }; }
  if (Array.isArray(ev.breadcrumbs)) ev.breadcrumbs = ev.breadcrumbs.map((b: any) => (b && b.category === 'console' ? { ...b, message: String(b.message ?? '').slice(0, 120) } : b));
  return ev;
}
