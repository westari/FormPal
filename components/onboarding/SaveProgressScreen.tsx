/**
 * components/onboarding/SaveProgressScreen.tsx  (round 16, started over)
 * "Save your progress": plain white, NO logo. The title, then three big pill buttons centred on the screen: Continue with Apple, Continue with Google, Continue with Email.
 * The e-mail button opens the same screen with the e-mail fields. Privacy Policy and Terms of Use at the bottom open the real pages. The button you used last carries a small
 * "Last used" tag. No back button except on the e-mail form. The dev-only Skip shows only in a development build.
 *
 * Real auth: Apple via expo-apple-authentication + Supabase signInWithIdToken, Google via Supabase OAuth (lib/googleSignIn.ts), email via Supabase signUp / signInWithPassword.
 * On success it pushes the onboarding answers + local plan to Supabase, OR (a returning user with cloud data) pulls that down instead. See handleAuthed below.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, TextInput, ActivityIndicator, Linking } from 'react-native';
import Svg, { Path as SvgPath } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../../lib/haptics';
import * as AppleAuthentication from 'expo-apple-authentication';
import { SymbolView } from 'expo-symbols';
import OnbBackButton from './OnbBackButton';

// Round 12 (Ari): no drawn background. A plain, clean dark gradient: a soft charcoal at the top easing into near-black at the bottom.
// (Ari 2026-12-16) a plain WHITE screen (it was dark): the real logo and the same buttons, light-theme colours
const BG = '#ffffff';
import { signInWithGoogle } from '../../lib/googleSignIn';
import { PRIVACY_URL, TERMS_URL } from '../../constants/legal';
import { PJS } from '../../constants/theme';
import { supabase } from '../../constants/supabase';
import { loadAllUserDataFromCloud } from '../../lib/formpalSync';
import { restoreBlobToLocal, saveLocalAnswers, pushSnapshotToCloud, markRestoredFromCloud } from '../../lib/cloudSnapshot';
import { restoreProgressPhotosFromCloud } from '../../lib/progressPhotos';
import { savePlan, saveProfile } from '../../lib/planStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SESSION_LOG_KEY } from '../../lib/sessionLog';

export const LAST_SIGNIN_KEY = 'formpal_last_signin';
type Method = 'apple' | 'google' | 'email';
const rememberLast = (m: Method) => { AsyncStorage.setItem(LAST_SIGNIN_KEY, m).catch(() => {}); };

export default function SaveProgressScreen({
  topInset,
  progress,
  answers,
  onAdvance,
  onBack,
  startInEmail,
}: {
  topInset: number;
  progress?: number;
  answers: Record<string, any>;
  onAdvance: () => void;
  onBack: () => void;
  /** (only for a still picture of the e-mail form in a test) */
  startInEmail?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;
  const [emailMode, setEmailMode] = useState(!!startInEmail);
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUsed, setLastUsed] = useState<Method | null>(null);

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [fade]);
  useEffect(() => {
    AsyncStorage.getItem(LAST_SIGNIN_KEY).then((v) => { if (v === 'apple' || v === 'google' || v === 'email') setLastUsed(v); }).catch(() => {});
  }, []);

  // Called once Supabase actually has a signed-in session, whichever method
  // got us there. A fresh sign-up has no cloud data yet (hasCloudData ===
  // false) — push what onboarding just produced. Signing back INTO an
  // existing account that already has cloud data means this is a returning
  // user, not a fresh one — pull their real data down instead of
  // overwriting it with whatever this new onboarding run just generated.
  const handleAuthed = async () => {
    try {
      const cloud = await loadAllUserDataFromCloud();
      if (cloud.hasCloudData) {
        if (cloud.plan) { await savePlan(cloud.plan); markRestoredFromCloud(); }
        if (cloud.planProfile) await saveProfile(cloud.planProfile);
        if (cloud.sessionLog.length > 0) await AsyncStorage.setItem(SESSION_LOG_KEY, JSON.stringify(cloud.sessionLog));
        // (2026-12-21) the answers, weight log, profile details and name come back too (lib/cloudSnapshot.ts), and the progress photos in the background
        await restoreBlobToLocal(cloud.answers);
        void restoreProgressPhotosFromCloud().catch(() => {});
      } else {
        await saveLocalAnswers(answers);
        await pushSnapshotToCloud();
      }
    } catch (e) {
      if (__DEV__) console.log('[SaveProgressScreen] handleAuthed sync error (non-fatal):', e);
    }
    onAdvance();
  };

  const handleApple = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setError('');
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) { setError('Apple sign-in did not return a token. Try again.'); return; }
      setLoading(true);
      const { error: signInError } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
      });
      setLoading(false);
      if (signInError) { setError(signInError.message); return; }
      rememberLast('apple');
      await handleAuthed();
    } catch (e: any) {
      setLoading(false);
      if (e?.code === 'ERR_REQUEST_CANCELED') return; // user dismissed the Apple sheet — not an error
      setError(e?.message ?? 'Apple sign-in failed.');
    }
  };

  const handleGoogle = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setError('');
    setLoading(true);
    const r = await signInWithGoogle();
    setLoading(false);
    if (!r.ok) { if (!r.cancelled) setError(r.message); return; }
    rememberLast('google');
    await handleAuthed();
  };

  const handleEmailSubmit = async () => {
    if (!email || !password) { setError('Email and password are required.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setLoading(true);
    setError('');
    try {
      if (authMode === 'signup') {
        const { error: signUpError } = await supabase.auth.signUp({ email, password });
        if (signUpError) { setLoading(false); setError(signUpError.message); return; }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) { setLoading(false); setError(signInError.message); return; }
      }
      setLoading(false);
      rememberLast('email');
      await handleAuthed();
    } catch (e: any) {
      setLoading(false);
      setError(e?.message ?? 'Something went wrong.');
    }
  };

  return (
    // root carries the opaque white background and is NEVER animated (opacity on the same view as the background would fade it out and expose the
    // navigator's own dark colour behind it as a flash).
    // (2026-12-19) A NEW SCREEN, built from nothing (Ari: "make a completely new screen: clean, white, the real FormPal logo, and big clear Apple and Email buttons"):
    // the logo big and centred on a soft tile, the title and one friendly line under it, and two big buttons at the bottom: Apple (black) and Email (white with a
    // clear outline). No gym, no gradient, no Google, no check boxes. The e-mail form is the same screen with the fields instead of the buttons.
    <View style={[s.root, { paddingTop: topInset }]} testID="save-progress-screen">
      <Animated.View style={{ flex: 1, opacity: fade }}>
        <View style={s.headerRow}>
          {/* (Ari 2026-11-25) No back button and no progress bar from "building your plan" onward. The ONE exception is the e-mail form, which needs a way back. */}
          {emailMode ? <OnbBackButton scheme="light" onPress={() => { Haptics.selectionAsync(); setEmailMode(false); }} /> : null}
          <View style={{ flex: 1 }} />
          {/* development builds only: goes past sign-in without an account (never in the App Store build) */}
          {__DEV__ ? (
            <Pressable onPress={() => { Haptics.selectionAsync(); onAdvance(); }} hitSlop={12} style={s.skipBtn}>
              <Text style={s.skipTxt}>Skip</Text>
            </Pressable>
          ) : null}
        </View>

        {!emailMode ? (
          <View style={[s.center, { paddingBottom: Math.max(insets.bottom, 16) + 70 }]}>
            <Text style={s.title} accessibilityRole="header" testID="save-title">Save your progress</Text>

            <View style={{ width: '100%', marginTop: 34 }}>
              <Pressable style={s.apple} onPress={handleApple} disabled={loading} testID="save-apple">
                <SymbolView name="apple.logo" size={24} tintColor="#ffffff" type="monochrome" style={{ width: 24, height: 24, marginRight: 10, marginTop: -2 }} />
                <Text style={s.appleTxt}>Continue with Apple</Text>
              </Pressable>
              {lastUsed === 'apple' ? <View style={s.lastTag} pointerEvents="none"><Text style={s.lastTxt}>Last used</Text></View> : null}
            </View>

            <View style={{ width: '100%', marginTop: 14 }}>
              <Pressable style={s.outline} onPress={handleGoogle} disabled={loading} testID="save-google">
                <Svg width={22} height={22} viewBox="0 0 24 24" style={{ marginRight: 10 }}>
                  <SvgPath fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <SvgPath fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <SvgPath fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <SvgPath fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </Svg>
                <Text style={s.outlineTxt}>Continue with Google</Text>
              </Pressable>
              {lastUsed === 'google' ? <View style={s.lastTag} pointerEvents="none"><Text style={s.lastTxt}>Last used</Text></View> : null}
            </View>

            <View style={{ width: '100%', marginTop: 14 }}>
              <Pressable style={s.outline} onPress={() => { Haptics.selectionAsync(); setError(''); setEmailMode(true); }} disabled={loading} testID="save-email">
                <SymbolView name="envelope" size={22} weight="medium" tintColor="#111114" type="monochrome" style={{ width: 24, height: 20, marginRight: 10 }} />
                <Text style={s.outlineTxt}>Continue with Email</Text>
              </Pressable>
              {lastUsed === 'email' ? <View style={s.lastTag} pointerEvents="none"><Text style={s.lastTxt}>Last used</Text></View> : null}
            </View>

            {loading ? <ActivityIndicator color="#111114" style={{ marginTop: 18 }} /> : null}
            {error ? <Text style={s.error}>{error}</Text> : null}
          </View>
        ) : (
          <View style={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}>
            <Text style={[s.title, { textAlign: 'left', marginBottom: 22 }]} accessibilityRole="header" testID="save-title">{authMode === 'signup' ? 'Create your account' : 'Welcome back'}</Text>
            <TextInput
              style={s.input}
              placeholder="Email"
              placeholderTextColor="#9a9aa2"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance="light"
            />
            <TextInput
              style={s.input}
              placeholder="Password"
              placeholderTextColor="#9a9aa2"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              keyboardAppearance="light"
            />

            {error ? <Text style={s.error}>{error}</Text> : null}

            <Pressable style={s.apple} onPress={handleEmailSubmit} disabled={loading}>
              {loading ? <ActivityIndicator color="#ffffff" /> : (
                <Text style={s.appleTxt}>{authMode === 'signup' ? 'Create account' : 'Sign in'}</Text>
              )}
            </Pressable>

            <Pressable onPress={() => { setAuthMode(authMode === 'signup' ? 'signin' : 'signup'); setError(''); }} style={{ marginTop: 16, alignItems: 'center' }}>
              <Text style={s.switchTxt}>
                {authMode === 'signup' ? 'Already have an account? ' : "Don't have an account? "}
                <Text style={{ color: '#111114', fontFamily: PJS.bold }}>{authMode === 'signup' ? 'Sign in' : 'Sign up'}</Text>
              </Text>
            </Pressable>
          </View>
        )}
        {!emailMode ? (
          <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <Pressable onPress={() => { void Promise.resolve(Linking.openURL(PRIVACY_URL)).catch(() => {}); }} hitSlop={10} testID="save-privacy"><Text style={s.footTxt}>Privacy Policy</Text></Pressable>
            <Pressable onPress={() => { void Promise.resolve(Linking.openURL(TERMS_URL)).catch(() => {}); }} hitSlop={10} testID="save-terms"><Text style={s.footTxt}>Terms of Use</Text></Pressable>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  headerRow: { paddingTop: 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center' },
  skipBtn: { paddingHorizontal: 14, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f1f4' },
  skipTxt: { fontFamily: PJS.bold, fontSize: 14, color: '#111114' },

  title: { fontFamily: PJS.extrabold, fontSize: 34, lineHeight: 40, color: '#111114', letterSpacing: -1, textAlign: 'center' },

  // the choices sit in the middle of the screen
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  // the e-mail form
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },

  apple: { width: '100%', height: 64, borderRadius: 999, backgroundColor: '#111114', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  appleTxt: { fontFamily: PJS.bold, fontSize: 17, color: '#ffffff', letterSpacing: -0.2 },
  outline: { width: '100%', height: 64, borderRadius: 999, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#d6d6dc', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  outlineTxt: { fontFamily: PJS.bold, fontSize: 17, color: '#111114', letterSpacing: -0.2 },
  // the small dark tag on the corner of the button you used last
  lastTag: { position: 'absolute', right: 20, top: -9, height: 20, paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#1b1b1f', alignItems: 'center', justifyContent: 'center' },
  lastTxt: { fontFamily: PJS.semibold, fontSize: 11, color: '#ffffff' },

  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'center', gap: 26 },
  footTxt: { fontFamily: PJS.medium, fontSize: 13.5, color: '#8a8a94' },

  input: {
    width: '100%', height: 58, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(17,24,39,0.12)', backgroundColor: '#f7f7f9',
    paddingHorizontal: 18, fontFamily: PJS.medium, fontSize: 16, color: '#111114', marginBottom: 12,
  },

  error: { fontFamily: PJS.medium, fontSize: 13, color: '#e5303c', marginTop: 14, marginBottom: 2, textAlign: 'center' },
  switchTxt: { fontFamily: PJS.medium, fontSize: 13.5, color: '#6e6e77' },
});
