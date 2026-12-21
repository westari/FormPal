/**
 * components/onboarding/SaveProgressScreen.tsx
 *
 * "Save your progress" (rebuilt round 10; round 12: a plain dark gradient, no drawn background): the screen behind is a simple charcoal-to-black gradient; previously a drawn gym ( low
 * light, a dumbbell rack, barbells, kettlebells), the REAL FormPal logo (assets/images/formpal-logo.png) a little below the middle, then big pill buttons at the
 * bottom: "Continue with Apple" (white), "Continue with Email" (dark grey), and the two footer links. The button you used last time carries a small "Last used" tag.
 * No back button except on the e-mail form (it needs a way back to the choices).
 * There is no Google button: Google sign-in is not built, and a button that does nothing is worse than none (the earlier instruction was "No Google for now").
 *
 * Real auth (unchanged): Apple via expo-apple-authentication + Supabase signInWithIdToken, email via Supabase signUp/signInWithPassword. On success it pushes
 * the onboarding answers + local plan to Supabase, OR (a returning user with cloud data) pulls that down instead. See handleAuthed below.
 * The back button and the progress bar are kept (white on the dark screen); the temporary Skip is kept too.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, TextInput, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../../lib/haptics';
import * as AppleAuthentication from 'expo-apple-authentication';
import { SymbolView } from 'expo-symbols';
import OnbBackButton from './OnbBackButton';

// Round 12 (Ari): no drawn background. A plain, clean dark gradient: a soft charcoal at the top easing into near-black at the bottom.
// (Ari 2026-12-16) a plain WHITE screen (it was dark): the real logo and the same buttons, light-theme colours
const BG = '#ffffff';
import FormPalLogo from './FormPalLogo';
import { PJS } from '../../constants/theme';
import { supabase } from '../../constants/supabase';
import { loadAllUserDataFromCloud } from '../../lib/formpalSync';
import { restoreBlobToLocal, saveLocalAnswers, pushSnapshotToCloud, markRestoredFromCloud } from '../../lib/cloudSnapshot';
import { restoreProgressPhotosFromCloud } from '../../lib/progressPhotos';
import { savePlan, saveProfile } from '../../lib/planStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SESSION_LOG_KEY } from '../../lib/sessionLog';

export const LAST_SIGNIN_KEY = 'formpal_last_signin';
type Method = 'apple' | 'email';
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
    AsyncStorage.getItem(LAST_SIGNIN_KEY).then((v) => { if (v === 'apple' || v === 'email') setLastUsed(v); }).catch(() => {});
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
          {/* TEMPORARY dev skip: goes past sign-in without an account. Remove before release. */}
          <Pressable onPress={() => { Haptics.selectionAsync(); onAdvance(); }} hitSlop={12} style={s.skipBtn}>
            <Text style={s.skipTxt}>Skip</Text>
          </Pressable>
        </View>

        <View style={s.hero}>
          <View style={s.logoTile} testID="save-logo-tile"><FormPalLogo size={emailMode ? 76 : 112} tone="dark" /></View>
          <Text style={s.title} accessibilityRole="header" testID="save-title">{emailMode ? (authMode === 'signup' ? 'Create your account' : 'Welcome back') : 'Save your progress'}</Text>
          <Text style={s.sub} testID="save-sub">{emailMode ? 'Use your e-mail and a password.' : 'Create a free account so your plan, workouts and ranks are always safe, on any phone.'}</Text>
        </View>

        {!emailMode ? (
          <View style={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}>
            <View>
              <Pressable style={s.apple} onPress={handleApple} disabled={loading} testID="save-apple">
                {loading ? <ActivityIndicator color="#ffffff" /> : (
                  <>
                    <SymbolView name="apple.logo" size={24} tintColor="#ffffff" type="monochrome" style={{ width: 24, height: 24, marginRight: 10, marginTop: -2 }} />
                    <Text style={s.appleTxt}>Continue with Apple</Text>
                  </>
                )}
              </Pressable>
              {lastUsed === 'apple' ? <View style={s.lastTag} pointerEvents="none"><Text style={s.lastTxt}>Last used</Text></View> : null}
            </View>

            <View style={{ marginTop: 14 }}>
              <Pressable style={s.email} onPress={() => { Haptics.selectionAsync(); setError(''); setEmailMode(true); }} testID="save-email">
                <SymbolView name="envelope" size={22} weight="medium" tintColor="#111114" type="monochrome" style={{ width: 24, height: 20, marginRight: 10 }} />
                <Text style={s.emailTxt}>Continue with Email</Text>
              </Pressable>
              {lastUsed === 'email' ? <View style={s.lastTag} pointerEvents="none"><Text style={s.lastTxt}>Last used</Text></View> : null}
            </View>

            {error ? <Text style={s.error}>{error}</Text> : null}

            <View style={s.footer}>
              <Text style={s.footTxt}>Privacy policy</Text>
              <Text style={s.footTxt}>Terms of service</Text>
            </View>
          </View>
        ) : (
          <View style={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}>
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
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  headerRow: { paddingTop: 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center' },
  skipBtn: { paddingHorizontal: 14, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f1f4' },
  skipTxt: { fontFamily: PJS.bold, fontSize: 14, color: '#111114' },

  // the top part: the logo on a soft tile, the title, one friendly line, all centred
  hero: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 34 },
  logoTile: { width: 168, height: 168, borderRadius: 44, backgroundColor: '#f4f4f7', alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  title: { fontFamily: PJS.extrabold, fontSize: 32, lineHeight: 38, color: '#111114', letterSpacing: -0.9, textAlign: 'center' },
  sub: { fontFamily: PJS.medium, fontSize: 16, lineHeight: 23, color: '#6e6e77', textAlign: 'center', marginTop: 10, maxWidth: 320 },

  // the buttons sit at the bottom
  body: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20 },

  apple: { width: '100%', height: 64, borderRadius: 999, backgroundColor: '#111114', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  appleTxt: { fontFamily: PJS.bold, fontSize: 17, color: '#ffffff', letterSpacing: -0.2 },
  email: { width: '100%', height: 64, borderRadius: 999, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#d6d6dc', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  emailTxt: { fontFamily: PJS.bold, fontSize: 17, color: '#111114', letterSpacing: -0.2 },
  // the small dark tag on the corner of the button you used last
  lastTag: { position: 'absolute', right: 20, top: -9, height: 20, paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#1b1b1f', alignItems: 'center', justifyContent: 'center' },
  lastTxt: { fontFamily: PJS.semibold, fontSize: 11, color: '#ffffff' },

  footer: { flexDirection: 'row', justifyContent: 'center', gap: 26, marginTop: 24 },
  footTxt: { fontFamily: PJS.medium, fontSize: 13.5, color: '#8a8a94' },

  input: {
    width: '100%', height: 58, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(17,24,39,0.12)', backgroundColor: '#f7f7f9',
    paddingHorizontal: 18, fontFamily: PJS.medium, fontSize: 16, color: '#111114', marginBottom: 12,
  },

  error: { fontFamily: PJS.medium, fontSize: 13, color: '#e5303c', marginTop: 14, marginBottom: 2, textAlign: 'center' },
  switchTxt: { fontFamily: PJS.medium, fontSize: 13.5, color: '#6e6e77' },
});
