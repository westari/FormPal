/**
 * components/onboarding/ConnectHealthScreen.tsx  (2026-12-19)
 * "Connect to Apple Health": replaces the placeholder that came after "Thank you for trusting us". White, like the rest of onboarding: the back button and progress bar,
 * the FormPal logo and the Apple Health heart side by side with a check between them, two small chips naming what FormPal reads (Weight, Workouts), a clear line about it,
 * a big black "Connect" button and a quiet "Not now". The heart is Ari's own picture of the Health icon (assets/images/apple-health-heart.png).
 * What Connect does today: see lib/appleHealth.ts (it saves the choice; the system permission sheet needs a native build with HealthKit).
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
import { HEALTH_READS, requestHealthAccess, saveHealthChoice } from '../../lib/appleHealth';

const HEART = INLINE_PICS['apple-health-heart.png'] ?? require('../../assets/images/apple-health-heart.png');
const READ_ICON: Record<string, string> = { Weight: 'scalemass.fill', Workouts: 'figure.run' };

export default function ConnectHealthScreen({ topInset, progress, onAdvance, onBack }: {
  topInset: number; progress: number; onAdvance: () => void; onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const busy = useRef(false);
  const connect = async () => {
    if (busy.current) return; busy.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await saveHealthChoice('wanted');
    try { await requestHealthAccess(); } catch { /* no HealthKit in this build */ }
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

      <View style={s.hero} testID="health-hero">
        <View style={s.tilesRow}>
          <View style={[s.tile, s.tileLogo]} testID="health-tile-formpal"><FormPalLogo size={64} /></View>
          <View style={s.link}>
            <View style={s.dash} />
            <View style={s.check}><SymbolView name="checkmark" size={14} weight="bold" tintColor="#ffffff" type="monochrome" style={{ width: 14, height: 14 }} /></View>
            <View style={s.dash} />
          </View>
          <View style={[s.tile, s.tileHealth]} testID="health-tile-apple"><Image source={HEART} style={{ width: 84, height: 84 }} resizeMode="contain" /></View>
        </View>
        <View style={s.chips}>
          {HEALTH_READS.map((r) => (
            <View key={r} style={s.chip} testID={'health-read-' + r}>
              <SymbolView name={READ_ICON[r] as any} size={15} tintColor="#111114" type="monochrome" style={{ width: 16, height: 16, marginRight: 7 }} />
              <Text style={s.chipTxt}>{r}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.copy}>
        <Text style={s.title} accessibilityRole="header">Connect to{'\n'}Apple Health</Text>
        <Text style={s.body} testID="health-line">FormPal reads your weight and your workouts from Apple Health, so your progress stays up to date without typing it in. It only reads: it never changes or shares your Health data.</Text>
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

  hero: { alignItems: 'center', paddingTop: 44 },
  tilesRow: { flexDirection: 'row', alignItems: 'center' },
  tile: { width: 112, height: 112, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  tileLogo: { backgroundColor: '#111114' }, // the white logo on a dark tile (like the app icon): on a light tile it was nearly invisible
  tileHealth: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: 'rgba(17,17,20,0.08)', ...({ boxShadow: '0 14px 30px -14px rgba(40,50,90,0.35)' } as any) },
  link: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 8 },
  dash: { width: 14, height: 2, borderRadius: 1, backgroundColor: 'rgba(17,17,20,0.22)' },
  check: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#111114', alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  chips: { flexDirection: 'row', gap: 10, marginTop: 26 },
  chip: { flexDirection: 'row', alignItems: 'center', height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: '#f6f6f8' },
  chipTxt: { fontFamily: PJS.semibold, fontSize: 15, color: '#111114' },

  copy: { paddingHorizontal: 28, paddingTop: 40 },
  title: { fontFamily: PJS.extrabold, fontSize: 34, lineHeight: 40, color: '#111114', letterSpacing: -1 },
  body: { fontFamily: PJS.medium, fontSize: 16, lineHeight: 23, color: '#6e6e77', marginTop: 14 },

  bottom: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20 },
  connect: { height: 64, borderRadius: 999, backgroundColor: '#111114', alignItems: 'center', justifyContent: 'center' },
  connectTxt: { fontFamily: PJS.bold, fontSize: 17, color: '#ffffff', letterSpacing: -0.2 },
  notNow: { height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  notNowTxt: { fontFamily: PJS.semibold, fontSize: 16, color: '#6e6e77' },
});
