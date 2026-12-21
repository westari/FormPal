/**
 * lib/googleSignIn.ts (round 16) "Continue with Google" through Supabase's free Google sign-in (OAuth in the system browser sheet).
 * Flow: Supabase gives the Google page address -> an in-app browser sheet opens it -> Google sends the person back to the app (formpal://auth-callback) with the
 * session in the address -> we give that session to Supabase. A cancelled sheet is not an error.
 * It only works once the Supabase project has the Google provider switched on and formpal://auth-callback allowed (see reports/window-a.md, "Google sign-in setup").
 */
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../constants/supabase';

export const AUTH_CALLBACK_PATH = 'auth-callback';

export interface CallbackParts { code?: string; accessToken?: string; refreshToken?: string; error?: string }

/** Reads what Supabase put on the return address: ?code=... (PKCE) or #access_token=...&refresh_token=... (implicit), or an error. */
export function parseAuthCallback(url: string): CallbackParts {
  const out: CallbackParts = {};
  const grab = (s: string) => {
    for (const part of s.split('&')) {
      if (!part) continue;
      const i = part.indexOf('='); const k = decodeURIComponent(i < 0 ? part : part.slice(0, i)); const v = i < 0 ? '' : decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' '));
      if (k === 'code') out.code = v; else if (k === 'access_token') out.accessToken = v; else if (k === 'refresh_token') out.refreshToken = v;
      else if (k === 'error_description' || (k === 'error' && !out.error)) out.error = v;
    }
  };
  const hash = url.indexOf('#'); const q = url.indexOf('?');
  if (q >= 0) grab(url.slice(q + 1, hash > q ? hash : undefined));
  if (hash >= 0) grab(url.slice(hash + 1));
  return out;
}

export type GoogleResult = { ok: true } | { ok: false; cancelled?: boolean; message: string };

export async function signInWithGoogle(): Promise<GoogleResult> {
  try {
    const redirectTo = Linking.createURL(AUTH_CALLBACK_PATH);
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
    if (error || !data?.url) return { ok: false, message: error?.message ?? 'Google sign-in is not available right now.' };
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (res.type !== 'success' || !('url' in res) || !res.url) return { ok: false, cancelled: true, message: '' };
    const p = parseAuthCallback(res.url);
    if (p.error && !p.code && !p.accessToken) return { ok: false, message: p.error };
    if (p.code) {
      const { error: e1 } = await supabase.auth.exchangeCodeForSession(p.code);
      return e1 ? { ok: false, message: e1.message } : { ok: true };
    }
    if (p.accessToken && p.refreshToken) {
      const { error: e2 } = await supabase.auth.setSession({ access_token: p.accessToken, refresh_token: p.refreshToken });
      return e2 ? { ok: false, message: e2.message } : { ok: true };
    }
    return { ok: false, message: 'Google sign-in did not finish. Try again.' };
  } catch (e: any) {
    return { ok: false, message: e?.message ?? 'Google sign-in failed.' };
  }
}
