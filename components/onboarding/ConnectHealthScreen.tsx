/**
 * components/onboarding/ConnectHealthScreen.tsx  (round 16, started over)
 * "Connect Apple Health?": white, centered. The FormPal app tile and the Apple Health logo, big, side by side with a check between them, the big title, ONE short line
 * ("FormPal reads your weight and saves your workouts."), a big black Connect and a quiet Not now. Almost no grey text.
 * Connect asks the system for Health permission for real (lib/appleHealth.ts: reads body weight, writes workouts). "Don't allow" is calm: the screen simply goes on.
 */
import React, { useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import * as Haptics from '../../lib/haptics';
import OnbBackButton from './OnbBackButton';
import FormPalLogo from './FormPalLogo';
import { PJS } from '../../constants/theme';
import { INLINE_PICS } from '../../constants/onbInline.generated';
import { requestHealthAccess, saveHealthChoice, syncWeightFromHealth } from '../../lib/appleHealth';

const HEART = INLINE_PICS['apple-health-heart.png'] ?? require('../../assets/images/apple-health-heart.png');

export default function ConnectHealthScreen({ topInset, progress, onAdvance, onBack }: {
  topInset: number; progress: number; onAdvance: () => void; onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const busy = useRef(false);
  const connect = async () => {
    if (busy.current) return; busy.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await saveHealthChoice('wanted');
    // the system sheet (read body weight, write workouts). Whatever he picks there, the screen goes on: nothing here is an error.
    try { const r = await requestHealthAccess(); if (r === 'asked') void syncWeightFromHealth(); } catch { /* no HealthKit in this build */ }
    onAdvance();
  };
  const notNow = async () => {
    if (busy.current) return; busy.current = true;
    Haptics.selectionAsync();
    await saveHealthChoice('declined');
    onAdvance();
  };
  return (
    <View style={[s.root, { paddingTop: topInset }]} testID="connect-health-screen">
      <View style={s.header}>
        <OnbBackButton scheme="light" onPress={() => { Haptics.selectionAsync(); onBack(); }} />
        <View style={s.pc}><View style={s.pt}><View style={[s.pf, { width: `${Math.max(0, Math.min(1, progress)) * 100}%` }]} /></View></View>
      </View>

      <View style={s.center}>
        <View style={s.tilesRow} testID="health-hero">
          <View style={[s.tile, s.tileLogo]} testID="health-tile-formpal"><FormPalLogo size={84} /></View>
          <View style={s.link}>
            <View style={s.check}><SymbolView name="checkmark" size={16} weight="bold" tintColor="#ffffff" type="monochrome" style={{ width: 16, height: 16 }} /></View>
          </View>
          <View style={[s.tile, s.tileHealth]} testID="health-tile-apple"><Image source={HEART} style={{ width: 108, height: 108 }} resizeMode="contain" /></View>
        </View>
        <Text style={s.title} accessibilityRole="header" testID="health-title">Connect Apple Health?</Text>
        <Text style={s.body} testID="health-line">FormPal reads your weight and saves your workouts.</Text>
      </View>

      <View style={[s.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Pressable style={s.connect} onPress={connect} testID="health-connect" accessibilityRole="button">
          <Text style={s.connectTxt}>Connect</Text>
        </Pressable>
        <Pressable onPress={notNow} hitSlop={14} style={s.notNow} testID="health-notnow" accessibilityRole="button">
          <Text style={s.notNowTxt}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  pc: { flex: 1, paddingHorizontal: 12 },
  pt: { height: 4, backgroundColor: 'rgba(17,24,39,0.08)', borderRadius: 2, overflow: 'hidden' },
  pf: { height: 4, backgroundColor: '#111114', borderRadius: 2 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 30 },
  tilesRow: { flexDirection: 'row', alignItems: 'center' },
  tile: { width: 140, height: 140, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  tileLogo: { backgroundColor: '#111114' }, // the white logo on a dark tile (like the app icon): on a light tile it was nearly invisible
  tileHealth: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: 'rgba(17,17,20,0.08)', ...({ boxShadow: '0 14px 30px -14px rgba(40,50,90,0.35)' } as any) },
  link: { marginHorizontal: -14, zIndex: 2 },
  check: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#111114', borderWidth: 3, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: PJS.extrabold, fontSize: 36, lineHeight: 42, color: '#111114', letterSpacing: -1.1, textAlign: 'center', marginTop: 44 },
  body: { fontFamily: PJS.medium, fontSize: 18, lineHeight: 25, color: '#111114', opacity: 0.7, textAlign: 'center', marginTop: 12 },

  bottom: { paddingHorizontal: 20 },
  connect: { height: 64, borderRadius: 999, backgroundColor: '#111114', alignItems: 'center', justifyContent: 'center' },
  connectTxt: { fontFamily: PJS.bold, fontSize: 17, color: '#ffffff', letterSpacing: -0.2 },
  notNow: { height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  notNowTxt: { fontFamily: PJS.semibold, fontSize: 16, color: '#6e6e77' },
});
