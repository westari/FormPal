/**
 * components/onboarding/RankWheelScreen.tsx
 *
 * Native rebuild of rankwheel2.html — the Bronze→Champion coverflow. Was a
 * WebView with a hand-rolled pointer-drag wheel (very choppy); now a native
 * paged Animated.ScrollView with scroll-driven scale/opacity, so it's
 * 60fps and has snap haptics. Matches the artboard (Plus Jakarta Sans, the
 * 28px header, the "Top N%" line in blue, dot pager, black pill CTA).
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Dimensions, Platform, ScrollView, Image } from 'react-native';
import RankShield, { shieldSize } from './RankShield';
// (2026-12-19) the 7 shields are built into the app (constants/onbInline.generated.ts), so they are there the moment the wheel is: nothing to fetch
import { INLINE_RANKS } from '../../constants/onbInline.generated';
import * as Haptics from '../../lib/haptics';
import { SymbolView } from 'expo-symbols';
import { LiquidGlassButton } from '../LiquidGlass';
import OnbBackButton from './OnbBackButton';
import { PJS } from '../../constants/theme';

const ACCENT = '#2E7DFF';

const RANKS = [
  { name: 'Bronze',   blurb: 'Where everyone starts.',      pct: 'Top 100%', img: (INLINE_RANKS.bronze ?? require('../../assets/ranks/bronze.png')) },
  { name: 'Silver',   blurb: 'Consistent reps, clean form.', pct: 'Top 60%',  img: (INLINE_RANKS.silver ?? require('../../assets/ranks/silver.png')) },
  { name: 'Gold',     blurb: 'Strong lifts, dialled technique.', pct: 'Top 35%', img: (INLINE_RANKS.gold ?? require('../../assets/ranks/gold.png')) },
  { name: 'Platinum', blurb: 'Real strength, real control.', pct: 'Top 15%',  img: (INLINE_RANKS.platinum ?? require('../../assets/ranks/platinum.png')) },
  { name: 'Diamond',  blurb: 'Near-perfect form, every set.', pct: 'Top 5%',   img: (INLINE_RANKS.diamond ?? require('../../assets/ranks/diamond.png')) },
  { name: 'Master',   blurb: 'Coaching-level technique.',    pct: 'Top 1%',   img: (INLINE_RANKS.master ?? require('../../assets/ranks/master.png')) },
  { name: 'Champion', blurb: 'The top of FormPal.',          pct: 'Top 0.1%', img: (INLINE_RANKS.champion ?? require('../../assets/ranks/champion.png')) },
];

const W = Dimensions.get('window').width;
const ITEM_W = 210;
const SNAP = ITEM_W;
const SIDE_PAD = (W - ITEM_W) / 2;
const TILE_H = 300;
const SHIELD_BOX_W = ITEM_W * 0.98, SHIELD_BOX_H = TILE_H * 0.96;
// Every shield is drawn at ITS OWN proportions (round 11): the box is only a limit. The Champion shield is taller than wide (226 x 320) and the rest are square
// (320 x 320); one fixed width and height stretched the square ones, and the image's resizeMode is not reliable on every build, so the exact size is worked out here.
export const SHIELD_SIZES = RANKS.map((r) => shieldSize(r.img, SHIELD_BOX_W, SHIELD_BOX_H)); // (round 12: drawn by components/onboarding/RankShield.tsx, never stretched)

export default function RankWheelScreen({
  topInset,
  progress,
  onAdvance,
  onBack,
}: {
  topInset: number;
  progress?: number;
  onAdvance: () => void;
  onBack: () => void;
}) {
  const scrollX = useRef(new Animated.Value(0)).current;
  const listRef = useRef<ScrollView>(null);
  const mountFade = useRef(new Animated.Value(0)).current;
  const mountSlide = useRef(new Animated.Value(28)).current;
  const [index, setIndex] = useState(0);
  const idxRef = useRef(0);
  const current = RANKS[index];

  useEffect(() => {
    // Fade + slide-in, matching the exact "in" phase of the question-to-
    // question transition (animTrans in app/onboarding.tsx: 200ms timing +
    // a friction 8 / tension 60 spring back to 0). Landing on this screen
    // straight after the last question used to cut to a plain fade with no
    // slide — a different motion signature that read as an abrupt jump
    // rather than a continuation of the same transition.
    Animated.parallel([
      Animated.timing(mountFade, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.spring(mountSlide, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
    ]).start();
  }, [mountFade, mountSlide]);

  // Update the name / blurb / "Top N%" line LIVE as the wheel moves (see the
  // onScroll listener below) — not on momentum-end, which lags the wheel.
  const onScrollFrame = (e: { nativeEvent: { contentOffset: { x: number } } }) => {
    const i = Math.max(0, Math.min(RANKS.length - 1, Math.round(e.nativeEvent.contentOffset.x / SNAP)));
    if (i !== idxRef.current) {
      idxRef.current = i;
      setIndex(i);
      if (Platform.OS !== 'web') void Haptics.selectionAsync();
    }
  };

  const goTo = (i: number) => {
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    (listRef.current as any)?.scrollTo?.({ x: i * SNAP, animated: true });
  };

  return (
    // root carries the opaque white background and is NEVER animated —
    // putting opacity on the same view as the white bg (the original bug
    // here) fades the background itself out too, exposing the Stack
    // navigator's dark contentStyle behind it as a black flash. The
    // fade+slide entrance lives on this inner wrapper only.
    <View style={[s.root, { paddingTop: topInset }]}>
    <Animated.View style={{ flex: 1, opacity: mountFade, transform: [{ translateX: mountSlide }] }}>
      {/* Flow row, not absolute — matches the question header exactly (same
          s.qh shape: paddingHorizontal 20 / paddingVertical 12). The old
          absolute `top: topInset + 8` double-counted the safe area, because
          this whole wrapper already sits below a parent paddingTop:topInset
          — that's what was pushing the button "way down" and crowding the
          title underneath it. */}
      <View style={s.headerRow}>
        <OnbBackButton onPress={() => { void Haptics.selectionAsync(); onBack(); }} />
        {progress != null && (
          <View style={{ flex: 1, paddingHorizontal: 12 }}>
            <View style={s.progTrack}><View style={[s.progFill, { width: `${progress * 100}%` }]} /></View>
          </View>
        )}
      </View>

      <View style={s.header}>
        <Text style={s.h1}>FormPal has ranks</Text>
        <Text style={s.sub}>Your rank climbs as your form gets cleaner.</Text>
      </View>

      <View style={s.mid}>
      <Animated.ScrollView
        ref={listRef as any}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={SNAP}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: SIDE_PAD }}
        contentOffset={{ x: 0, y: 0 }}
        scrollEventThrottle={16}
        // (Ari 2026-11-27: the wheel got laggy) the scale / fade / slide of every shield now runs on the UI thread (native driver): it no longer waits for the JS
        // thread on every frame (which is busy loading the next onboarding pages at this point). The name / haptic still update from the same events.
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true, listener: onScrollFrame as any })}
        style={s.flow}
      >
        {RANKS.map((r, i) => {
          const inputRange = [(i - 1) * SNAP, i * SNAP, (i + 1) * SNAP];
          const scale = scrollX.interpolate({ inputRange, outputRange: [0.66, 1, 0.66], extrapolate: 'clamp' });
          const opacity = scrollX.interpolate({ inputRange, outputRange: [0.38, 1, 0.38], extrapolate: 'clamp' });
          const tx = scrollX.interpolate({ inputRange, outputRange: [30, 0, -30], extrapolate: 'clamp' });
          return (
            <Animated.View key={r.name} style={[s.tile, { opacity, transform: [{ translateX: tx }, { scale }] }]}>
              <RankShield key={r.name} src={r.img} boxW={SHIELD_BOX_W} boxH={SHIELD_BOX_H} shadow testID={'rank-shield-' + r.name} />
            </Animated.View>
          );
        })}
      </Animated.ScrollView>

      <View style={s.meta}>
        <Text style={s.name}>{current.name}</Text>
        <Text style={s.blurb}>{current.blurb}</Text>
        <Text style={s.pct}>{current.pct} of FormPal lifters</Text>
      </View>

      <View style={s.dots}>
        {RANKS.map((_, i) => (
          <Pressable key={i} onPress={() => goTo(i)} hitSlop={8}>
            <View style={[s.dot, i === index && s.dotActive]} />
          </Pressable>
        ))}
      </View>
      </View>

      <View style={s.footer}>
        <Pressable style={s.cta} onPress={() => { void Haptics.selectionAsync(); onAdvance(); }}>
          <Text style={s.ctaTxt}>Continue</Text>
        </Pressable>
        <Text style={s.foot}>Your rank updates after every workout</Text>
      </View>
    </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },

  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  backBtn: {
    width: 34, height: 34, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.10)',
    ...({ boxShadow: '0px 2px 8px rgba(0,0,0,0.10)' } as any),
  },
  // Same track/fill spec as onboarding.tsx's question header (s.pt/s.pf) —
  // one consistent progress bar across the whole flow.
  progTrack: { height: 4, backgroundColor: 'rgba(17,24,39,0.08)', borderRadius: 2, overflow: 'hidden' },
  progFill:  { height: 4, backgroundColor: '#111114', borderRadius: 2 },

  header: { paddingTop: 22, paddingHorizontal: 26, alignItems: 'center' },
  h1: { fontFamily: PJS.extrabold, fontSize: 28, color: '#111114', letterSpacing: -1, textAlign: 'center', lineHeight: 32 },
  sub: { fontFamily: PJS.semibold, fontSize: 13.5, color: '#6e6e77', textAlign: 'center', paddingTop: 8, lineHeight: 19 },

  // Wheel + rank text + dots, vertically centred in the space below the header.
  mid: { flex: 1, justifyContent: 'center' },
  flow: { height: TILE_H, flexGrow: 0 },
  tile: { width: ITEM_W, height: TILE_H, alignItems: 'center', justifyContent: 'center' },

  meta: { paddingHorizontal: 26, alignItems: 'center', marginTop: 2 },
  name: { fontFamily: PJS.extrabold, fontSize: 26, color: '#111114', letterSpacing: -0.8 },
  blurb: { fontFamily: PJS.semibold, fontSize: 13.5, color: '#6e6e77', paddingTop: 5 },
  pct: { fontFamily: PJS.semibold, fontSize: 13.5, color: ACCENT, paddingTop: 3 },

  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingTop: 18 },
  dot: { width: 7, height: 7, borderRadius: 999, backgroundColor: '#dcdce1' },
  dotActive: { width: 22, backgroundColor: '#111114' },

  footer: { marginTop: 'auto', paddingHorizontal: 20, paddingTop: 22, paddingBottom: 26, gap: 8 },
  cta: {
    width: '100%', height: 58, borderRadius: 999, backgroundColor: '#111114',
    alignItems: 'center', justifyContent: 'center',
    ...({ boxShadow: '0px 16px 30px -16px rgba(17,17,20,0.6)' } as any),
  },
  ctaTxt: { fontFamily: PJS.bold, fontSize: 16.5, color: '#fff', letterSpacing: -0.2 },
  foot: { fontFamily: PJS.semibold, fontSize: 11.5, color: '#6e6e77', textAlign: 'center' },
});
