import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, Animated, Pressable, ScrollView, Share, Platform, Easing, PanResponder, Image, AppState, useWindowDimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useCameraErrorGuard } from '../components/CameraErrorGuard';
export { ErrorBoundary } from '../components/CameraErrorGuard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WebView } from 'react-native-webview';
import LiquidGlass, { LiquidGlassButton, GLASS_SUPPORTED } from '../components/LiquidGlass';
import RepFeedback from '../components/RepFeedback';
import {
  hudLayout, HudLayout, HUD_BTN, HUD_BTN_GAP, HUD_BAR_GAP,
} from '../lib/cameraHudLayout';
import {
  ATHLTCameraView,
  startSession,
  stopSession,
  startTracking,
  stopTracking,
  flipCamera,
  setDiagnosticMode,
  setExercise,
  setExerciseDefinition,
  setExerciseStandard,
  addRepListener,
  addAttemptMissedListener,
  addDebugStatsListener,
  addCameraStateListener,
  addErrorListener,
  addSetupStatusListener,
  addDebugLogListener,
  isNativeModuleLinked,
  setSkeletonVisible,
} from '../modules/athlt-camera/src/index';
import { EXERCISE_STANDARDS } from '../constants/exerciseStandards';
import { EXERCISE_DEFINITIONS } from '../constants/exerciseDefinitions';
import type { ExerciseId } from '../constants/exercises';
import { getCalibration, applyOverride } from '../lib/calibration/store';
import { handleRepAudio, playReadyCue } from '../lib/audioFeedback';
import { createCalibSynth } from '../lib/calibLog';
import { prefetchSoloRecap } from '../lib/recapPrefetch';
import { postLag, postLagStart } from '../lib/postLag';
import { setFlashBrightness } from '../lib/screenFlash';
import RingLight from '../components/RingLight';
import { createRepDiagnostic, STREAM_DEAD_SEC_FLOOR } from '../lib/repDiagnostics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { persistVideo, recoverRecentClip, fileExists } from '../lib/videoStore';
import { NO_ZOOM_JS } from '../lib/noZoom';
import { shortCue } from '../lib/shortCue';
import { createMovementMatch } from '../lib/movementMatch';
import { createCameraConfidence } from '../lib/cameraConfidence';
import { createGuide, createCoach, createCalmLine, createCueHold, createStartReps, guideLine, GUIDE_LINES, handsMatter } from '../lib/guideCoach';
import { getExerciseDef } from '../constants/exercises';
import { crossDue, backAtStart, leftStartZone, deepHalfRep, startLevel, finishLevel, tinyStroke, tinySwing, CROSS_MAX_WAIT_MS, CROSS_EXPECTED_RETURN_MS } from '../lib/verdictTiming';
import { createSilentWatch, createPositionWatch, POSITION_GAP_WINDOW_MS } from '../lib/noSilentReps';
import { createRepWatch, type RepWatch } from '../lib/repWatch';
import { createSetupGuide, SETUP_TUNING, setupLineIsProblem, capSetupMeter, type SetupDecision } from '../lib/setupGuide';
import { createAttemptDetector, type DetectorEvent } from '../lib/attemptDetector';
import { hapticError, hapticMain, hapticSelect, hapticWarning } from '../lib/haptics';
import { METER_MAX_RATE, METER_SETUP_RATE, METER_PERSON_FLOOR, GUIDE_PROBLEM_CAP, METER_GUIDE_RATE, capForGuide, SETUP_NO_PERSON_HINTS, isFrameHint, showVerdict, showFrameHint, JUDGED_QUIET_MS, meterTarget, createMeterSmoother, trackingIsHigh, NO_PERSON_CUE, createSteadyGate, READY_STEADY_MS, createCounterSignal, READY_COUNTER_WINDOW_MS, READY_COUNTER_MIN_SAMPLES, type CounterSignal } from '../lib/liveTracking';
import { useAudioSettingsStore } from '../store/audioSettingsStore';
import { useFormTheme, type FormTheme } from '../lib/activeTheme';
import type { DebugStatsEvent, RepEvent, ExerciseType } from '../modules/athlt-camera/src/index';
import { getDemoCues } from '../lib/demoCues';

const FORMCHECK_BUILD = 'fc-7';
if (__DEV__) console.log(`[formcheck] build ${FORMCHECK_BUILD}`);

// ─── Palette ──────────────────────────────────────────────────────────────────
const C = {
  bg:     '#0A0B0C',
  glass:  'rgba(21,22,26,0.82)',
  text:   '#F0F0F2',
  muted:  '#9A9AA2',
  dim:    '#62626A',
  good:   '#4ADE80',
  warn:   '#FB923C',
  border: 'rgba(255,255,255,0.08)',
};

// App display font — Bricolage Grotesque, loaded in app/_layout.tsx. The
// camera overlays were rendering in the bare system font, which read as
// off-brand next to the rest of the app.
const F = {
  light:   'BricolageGrotesque_300Light',
  regular: 'BricolageGrotesque_400Regular',
  bold:    'BricolageGrotesque_700Bold',
  extra:   'BricolageGrotesque_800ExtraBold',
};

// The real MyPal mark (same two-star shape as app/(tabs)/index.tsx's
// sparkle SVG, rasterized to a PNG) — a unicode "✦" glyph was tried here
// first but read as "one big star, wrong shape, same size as the text",
// since Text can only inline real Text/Image children, not an Svg
// component. A PNG is the only way to get the exact icon AND have it flow
// inline right after the cue text's own last word.
const SPARKLE_DUO = require('../assets/icons/sparkle-duo.png');

// The exact instepdrawer.html artboard — see its render call's own comment
// for why this is the real file and not a native rebuild of it.
const IN_STEP_DRAWER_HTML = require('../assets/app screens/instepdrawer.html');
const CONF_SHOW_BELOW = 70;   // the camera confidence row shows only under this number
const CONF_HIDE_FROM = 76;    // ...and goes away again from this one
const DRAWER_HEIGHT = 580;
// (2026-12-19) NO strip at the bottom any more: the demo drawer waits fully below the screen (nothing peeks up) and a small "Demo" pill opens it. The drawer's own top
// 56 pt is still the handle you drag / tap to close it (DRAWER_HANDLE_H).
const DRAWER_PEEK_HEIGHT = 0;
const DRAWER_HANDLE_H = 56;
const HUD_BOTTOM_RESERVE = 52; // the rep count row sits this far above the bottom edge (it used to clear the 56 pt demo strip)
const DRAWER_PEEK_Y = DRAWER_HEIGHT - DRAWER_PEEK_HEIGHT;

// Workout HUD vertical stack, bottom to top, each clearing the one below it
// by a real gap — the stop button and the "Set X of Y" pill were landing
// at the same bottom offset and overlapping (which is what made the
// button look "square": the pill was cutting across it).
const HUD_STOP_BOTTOM    = HUD_BOTTOM_RESERVE + 24; // the 'Starting camera' / 'Saving session' hint sits here
// The "Set X of Y / Next" pill moved up near the top (right under the
// segment row) per explicit request, so it no longer needs clearance down
// here — the counter now only has to clear the stop circle below it, so it
// can sit lower than before (was covering too much of the camera above it).
const HUD_COUNTER_BOTTOM = HUD_STOP_BOTTOM + 76 + 24; // 200

const VIDEO_LOG_KEY = 'formpal_video_log';
// JSON array of exercise ids the repCounter-only intro card has already been
// shown for — see repCounterIntroSeen above.
const REP_COUNTER_INTRO_KEY = 'formpal_repcounter_intro_seen';

async function logSessionVideo(uri: string) {
  try {
    const raw = await AsyncStorage.getItem(VIDEO_LOG_KEY);
    const log: { uri: string; ts: number }[] = raw ? JSON.parse(raw) : [];
    // keep the clip permanently (the temp folder is emptied by iOS) so "View recap" on an older workout can still play it
    log.push({ uri: persistVideo(uri), ts: Date.now() });
    await AsyncStorage.setItem(VIDEO_LOG_KEY, JSON.stringify(log));
  } catch {}
}

// Record<ExerciseId, ...> — every catalog exercise required, checked at
// compile time. A missing entry here was the LITERAL mechanism of the
// squat fallback (see exerciseType below: `exercise in SETUP_INFO ? exercise
// : 'squat'`) — now impossible to ship without an entry for every exercise.
const SETUP_INFO: Record<ExerciseId, { icon: string; title: string; sub: string }> = {
  // Side-view exercises
  squat:               { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  lunge:               { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  gobletSquat:         { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  airSquat:            { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  frontSquat:          { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  backSquat:           { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  sumoSquat:           { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  splitSquat:          { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  reverseLunge:        { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body in frame. Ankle to shoulder' },
  stepUp:              { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body and box in frame' },
  bulgarianSplitSquat: { icon: 'arrow.left.and.right', title: 'Stand sideways',                   sub: 'Full body and bench in frame' },
  // Phone-on-floor exercises (push-up family)
  pushup:              { icon: 'iphone', title: 'Phone on the floor, to your side',               sub: 'Get in position. Full body in frame' },
  kneePushup:          { icon: 'iphone', title: 'Phone on the floor, to your side',               sub: 'Get in position. Knees and hands in frame' },
  inclinePushup:       { icon: 'iphone', title: 'Phone on the floor, to your side',               sub: 'Get in position. Shoulders and hands in frame' },
  widePushup:          { icon: 'iphone', title: 'Phone on the floor, to your side',               sub: 'Get in position. Full body in frame' },
  diamondPushup:       { icon: 'iphone', title: 'Phone on the floor, to your side',               sub: 'Get in position. Full body in frame' },
  declinePushup:       { icon: 'iphone', title: 'Phone on the floor, to your side',               sub: 'Get in position. Shoulders and hands in frame' },
  // Face-camera exercises (curl + shoulder press families)
  curl:                { icon: 'camera.fill', title: 'Face the camera',                           sub: 'Stand back. Both arms and hands in view' },
  hammerCurl:          { icon: 'camera.fill', title: 'Face the camera',                           sub: 'Stand back. Both arms and hands in view' },
  concentrationCurl:   { icon: 'camera.fill', title: 'Face the camera',                           sub: 'Working arm and elbow clearly visible' },
  preacherCurl:        { icon: 'camera.fill', title: 'Face the camera',                           sub: 'Both arms and elbows fully in frame' },
  reverseCurl:         { icon: 'camera.fill', title: 'Face the camera',                           sub: 'Stand back. Both arms and hands in view' },
  cableCurl:           { icon: 'camera.fill', title: 'Face the cable machine',                    sub: 'Stand back. Both arms and hands in view' },
  shoulderPress:         { icon: 'camera.fill', title: 'Face the camera',                         sub: 'Stand back. Arms and shoulders in frame' },
  overheadPress:         { icon: 'camera.fill', title: 'Face the camera',                         sub: 'Stand back. Arms and shoulders in frame' },
  arnoldPress:           { icon: 'camera.fill', title: 'Face the camera',                         sub: 'Stand back. Arms and shoulders in frame' },
  dumbbellShoulderPress: { icon: 'camera.fill', title: 'Face the camera',                         sub: 'Stand back. Arms and shoulders in frame' },
  machineShoulderPress:  { icon: 'camera.fill', title: 'Face the camera',                         sub: 'Stand back. Arms and shoulders in frame' },
  // Chest press — unlike the squat/tricep/row side-camera families, this one
  // is normally done LYING DOWN (bench/floor dumbbell press), not standing;
  // the exerciseDefinitions.ts cameraSetup.setupInstruction already said
  // "Stand or lie sideways" — this copy just hadn't matched it, and reading
  // "Stand sideways" while lying on a bench is what prompted the complaint.
  chestPress:            { icon: 'arrow.left.and.right', title: 'Stand or lie sideways',           sub: 'Shoulder, elbow, and wrist in frame' },
  // Copy matched EXACTLY to exerciseDefinitions.ts's own setupInstruction
  // text (see the comment on chestPress just above — a mismatch here once
  // already caused a real complaint, "stand sideways" shown while the
  // person was actually lying on a bench).
  barbellBenchPress:     { icon: 'arrow.left.and.right', title: 'Lie on a bench, side-on',          sub: 'Shoulder, elbow, and wrist in frame' },
  jumpingJack:           { icon: 'camera.fill', title: 'Face the camera',                         sub: 'Full body in frame. Arms and legs visible' },
  // Close-grip push-up (push-up family) — same as other push-up variants
  closegripPushup:          { icon: 'iphone', title: 'Phone on the floor, to your side',          sub: 'Get in position. Shoulders and hands in frame' },
  // Tricep family — side-on camera
  tricepPushdown:           { icon: 'arrow.left.and.right', title: 'Stand sideways',              sub: 'Arms in frame. Shoulder to wrist' },
  overheadTricepExtension:  { icon: 'arrow.left.and.right', title: 'Stand sideways',              sub: 'Arms fully above head in frame' },
  skullcrusher:             { icon: 'arrow.left.and.right', title: 'Set camera to your side',     sub: 'Lie flat on bench. Arms in frame' },
  // Row family — all side-on camera
  bentOverRow:    { icon: 'arrow.left.and.right', title: 'Stand sideways',            sub: 'Hinge forward. Shoulder to wrist in frame' },
  barbellRow:     { icon: 'arrow.left.and.right', title: 'Stand sideways',            sub: 'Hinge forward over bar. Shoulder to wrist in frame' },
  singleArmRow:   { icon: 'arrow.left.and.right', title: 'Stand sideways',            sub: 'Working arm in frame. Shoulder to wrist visible' },
  invertedRow:    { icon: 'arrow.left.and.right', title: 'Set camera to your side',   sub: 'Body straight under bar. Arms clearly in frame' },
  tBarRow:        { icon: 'arrow.left.and.right', title: 'Stand sideways',            sub: 'Hinge forward over bar. Shoulder to wrist in frame' },
  seatedCableRow: { icon: 'arrow.left.and.right', title: 'Sit sideways to camera',   sub: 'Hip and wrist both in frame. Arm extended toward cable' },
  machineRow:     { icon: 'arrow.left.and.right', title: 'Sit sideways to camera',   sub: 'Hip and wrist both in frame. Arm extended toward handles' },
  // Hip-hinge family — side-on camera, torso travel + hip movement both visible
  romanianDeadlift: { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full body in frame. Hips and shoulders visible' },
  deadlift:         { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full body in frame. Hips and shoulders visible' },
  goodMorning:      { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full body in frame. Hips and shoulders visible' },
  kettlebellSwing:  { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full body in frame. Hips and shoulders visible' },
  singleLegRDL:     { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full body in frame. Hips and shoulders visible' },
  // Shoulder/arm isolation raise family
  lateralRaise: { icon: 'camera.fill', title: 'Face the camera', sub: 'Stand back. Both arms and shoulders in view' },
  frontRaise:   { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full arm in frame. Shoulder to wrist visible' },
  // Lat pulldown — back-to-camera, seated (CHANGED this round — was
  // front-facing; see constants/exerciseDefinitions.ts's latPulldownVariant()
  // for the full orientation investigation). Grip variants removed — one
  // exercise only.
  latPulldown: { icon: 'camera.fill', title: 'Back to the camera', sub: 'Sit back. Both arms in frame, overhead to shoulders' },
  // Face pull — front-facing, both arms visible at once (no near/far-side
  // ambiguity, unlike every side-on pull family). Copy matched to
  // facePullVariant()'s own setupInstruction, same convention as chestPress/
  // barbellBenchPress above.
  facePull: { icon: 'camera.fill', title: 'Face the camera', sub: 'Stand back. Both arms fully in frame' },
  // Cable pull-through — same side-on, standing camera copy as the rest of
  // the hip-hinge family (romanianDeadlift/deadlift/etc above).
  cablePullThrough: { icon: 'arrow.left.and.right', title: 'Stand sideways', sub: 'Full body in frame. Hips and shoulders visible' },
  // Pull-up — front-facing, matches pullup's own cameraSetup.setupInstruction
  // in exerciseDefinitions.ts (shoulders/elbows/hips visible, hands don't
  // need to be — that's the whole point of the wrist-free metric).
  pullup: { icon: 'camera.fill', title: 'Face the camera', sub: "Shoulders, elbows, and hips in frame. Hands don't need to be" },
  // Leg curl (machine) — side-on, matches its own setupInstruction.
  legCurl: { icon: 'arrow.left.and.right', title: 'Set camera to your side', sub: 'Hip, knee, and ankle in frame' },
  // Crunch — lying down, side-on. Matches its own setupInstruction; see
  // that exercise's comment for the confirmed on-device
  // lying-pose-detection risk this shares with the removed gluteBridge.
  crunch: { icon: 'arrow.left.and.right', title: 'Phone on a chair beside you, angled down', sub: 'Fit your whole body with room above your head' },
  dips:   { icon: 'figure.strengthtraining.functional', title: 'Stand side-on to the camera', sub: 'Shoulder and elbow in frame. Whole body visible' },
};

// ─── Positioning-guide box orientation ───────────────────────────────────────
// The exercise definition's `guideBox` ('standing' | 'floor') is the override;
// this set is the practical default for the floor/horizontal exercises that
// don't set it. Anything not here and without a definition value → 'standing'.
const FLOOR_GUIDE = new Set<string>([
  'pushup', 'kneePushup', 'inclinePushup', 'widePushup', 'diamondPushup',
  'declinePushup', 'closegripPushup', 'crunch', 'skullcrusher', 'barbellBenchPress',
]);

function guideBoxFor(id: string): 'standing' | 'floor' {
  return (EXERCISE_DEFINITIONS as Record<string, { guideBox?: 'standing' | 'floor' }>)[id]?.guideBox
    ?? (FLOOR_GUIDE.has(id) ? 'floor' : 'standing');
}

// ─── Liquid Glass panel ─────────────────────────────────────────────────────
// Apple's Liquid Glass (iOS 26) is a THIN, mostly-clear material: you see the
// content behind it, softened — the "glass" read comes from the EDGE, not a
// heavy frost. So: expo-blur's real `systemThinMaterialDark` (the same UIKit
// material Apple's own menus use), only a whisper of dark scrim for white-text
// legibility over a bright camera, a bright specular highlight along the top
// edge, a crisp light rim, a continuous (squircle) corner curve, and a soft
// wide drop shadow to float it. No dark slab fill — that reads as a card, not
// glass.
function GlassPanel({ children, style, radius = 28 }: {
  children?: React.ReactNode;
  style?: any;
  radius?: number;
}) {
  return (
    <View style={[gp.shadow, { borderRadius: radius, borderCurve: 'continuous' }, style]}>
      <BlurView
        intensity={28}
        tint="systemThinMaterialDark"
        style={[gp.clip, { borderRadius: radius, borderCurve: 'continuous' }]}
      >
        {/* legibility scrim — a soft neutral grey wash, kept light so it still
            reads as glass, not a card */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(24,26,30,0.34)' }]} />
        {/* specular highlight raking across the top edge — the glass "tell" */}
        <LinearGradient
          colors={['rgba(255,255,255,0.5)', 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0)']}
          locations={[0, 0.12, 0.5]}
          start={{ x: 0.1, y: 0 }} end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {children}
        {/* crisp light rim, a touch brighter along the top */}
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, { borderRadius: radius, borderCurve: 'continuous', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }]}
        />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, { borderRadius: radius, borderCurve: 'continuous', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.45)' }]}
        />
      </BlurView>
    </View>
  );
}
const gp = StyleSheet.create({
  shadow: { shadowColor: '#000', shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.38, shadowRadius: 34, elevation: 12 },
  clip:   { overflow: 'hidden' },
});

// ─── Cue pill ───────────────────────────────────────────────────────────────
// THE glass message pill. Setup guidance ("Perfect. Hold still", "Back up a
// bit") and live cues ("Rep not counted", "Step back into frame") both render
// through this one component, so they can never look different from each other.
function CueGlass({ text, ready }: { text: string; ready?: boolean }) {
  // The Guide is one line. A line that cannot fit wraps to a second line BESIDE the stars; the text is centred and the stars keep
  // their original size (Ari's phone test: bigger stars looked wrong). The card has a fixed width, so a changing line never resizes
  // it mid-way (which is what cut "...your shoulders" off); if a line is still too long the type shrinks a little instead of clipping.
  const icon = 22;
  return (
    <GlassPanel radius={999} style={s.trackingCueCard}>
      <View style={s.trackingCueInner}>
        {ready
          ? <SymbolView name="checkmark.circle.fill" size={icon} tintColor={C.good} type="monochrome" style={{ width: icon, height: icon }} />
          : <Image source={SPARKLE_DUO} style={s.trackingCueIcon} />}
        <Text style={s.trackingCueText} numberOfLines={2}>{text}</Text>
      </View>
    </GlassPanel>
  );
}

// ─── Camera-lens corner brackets ────────────────────────────────────────────
// Four fixed-size corner marks, matching the real design file exactly
// (assets/app screens/inworkout.html: 58×58, 4px border, 26 radius) — plain
// RN border-box Views, not a hand-derived SVG path. Every previous SVG-path
// version of this (and of the scorecard below) kept producing corner/arc
// artifacts that only showed up on-device, never in the math on paper.
// Native per-side border width + per-corner border radius is a real,
// directly-supported RN style feature — nothing to get subtly wrong here.
function CornerFrame({ color, calm }: { color: string; calm?: boolean }) {
  // Ari's design 2026-11-16: 42 pt arms, 3 pt thick, 20 pt corner radius. (2026-12-16) once the set is running they are the quiet kind: shorter, thinner, fainter
  const SIZE = calm ? 34 : 42, BW = calm ? 2 : 3, R = 20;
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: SIZE, height: SIZE, borderColor: color, borderTopWidth: BW, borderLeftWidth: BW, borderTopLeftRadius: R }} />
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, width: SIZE, height: SIZE, borderColor: color, borderTopWidth: BW, borderRightWidth: BW, borderTopRightRadius: R }} />
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, width: SIZE, height: SIZE, borderColor: color, borderBottomWidth: BW, borderLeftWidth: BW, borderBottomLeftRadius: R }} />
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, right: 0, width: SIZE, height: SIZE, borderColor: color, borderBottomWidth: BW, borderRightWidth: BW, borderBottomRightRadius: R }} />
    </>
  );
}

// ─── Positioning-guide overlay ───────────────────────────────────────────────
// A camera-lens / scanner-style viewfinder (see CornerFrame) — four open
// corner marks, not a filled or fully-bordered box, so the camera preview
// underneath reads clearly. Always white — no ready/green accent (explicit
// request). Sized generously (legs / full standing body fit inside).
// Purely visual — doesn't hit-test joints (that's native).
function PositioningGuide({
  ready, children, layout, calm, gone,
}: { box?: 'standing' | 'floor'; ready: boolean; children?: React.ReactNode; clearHud?: boolean; layout: HudLayout; calm?: boolean; gone?: boolean }) {
  // (2026-12-19) the brackets are for FRAMING: they show while setting up and fade away once the set starts (gone = true), 450 ms, and stay away
  const vis = useRef(new Animated.Value(gone ? 0 : 1)).current;
  useEffect(() => { Animated.timing(vis, { toValue: gone ? 0 : 1, duration: gone ? 450 : 150, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(); }, [gone, vis]);
  // The brackets are the same frame in the workout and in the solo form check (Ari 2026-11-16): measured from the safe areas, 31 pt from each
  // side, the bottom clear of the rep count and the demo drawer (lib/cameraHudLayout.ts).
  const rect = { top: layout.frame.top, bottom: layout.frame.bottom, side: layout.frame.left };

  // Subtle breathe while waiting (0.86 -> 1 opacity); locks solid on ready.
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (ready) { pulse.stopAnimation(); pulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.86, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1,    duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [ready, pulse]);

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <Animated.View
        style={{
          position: 'absolute',
          top: rect.top as any, bottom: rect.bottom as any,
          left: rect.side as any, right: rect.side as any,
          opacity: Animated.multiply(pulse, vis),
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        {/* Always white — no ready/green accent any more, per explicit
            request (the brief green flash was still reading as "it keeps
            turning green"). */}
        <CornerFrame color={calm ? 'rgba(255,255,255,0.55)' : '#ffffff'} calm={calm} />
        {children}
      </Animated.View>
    </View>
  );
}

// ─── Top bar (2026-12-16, calmer): back on the left; on the right the three buttons (sound, flash, flip camera). While the set RUNS they are not needed every
// second, so they fold into ONE round "more" button that opens a small glass stack of the same three (one tap away, closes by itself). Before the set (setting up)
// all three stay out where they were: that is when the framing and the light are being sorted. No feature is gone.
function TopBar({ topPad, tracking, title, onBack, audioEnabled, onMute, flashActive, onFlash, onFlip }: {
  topPad: number; tracking: boolean; title: string; onBack: () => void; audioEnabled: boolean; onMute: () => void; flashActive: boolean; onFlash: () => void; onFlip: () => void;
}) {
  const [menu, setMenu] = useState(false);
  useEffect(() => { if (!tracking) setMenu(false); }, [tracking]);
  useEffect(() => { if (!menu) return; const t = setTimeout(() => setMenu(false), 5000); return () => clearTimeout(t); }, [menu]);
  const btn = (name: any, onPress: () => void, tint: string = C.text, key?: string) => (
    <LiquidGlassButton key={key} onPress={() => { hapticSelect(); onPress(); }} radius={HUD_BTN / 2} colorScheme="dark" fallbackColor="rgba(40,41,48,0.55)" style={s.topBtn}>
      <SymbolView name={name} size={16} tintColor={tint} type="monochrome" style={{ width: 16, height: 16 }} />
    </LiquidGlassButton>
  );
  const sound = btn(audioEnabled ? 'speaker.wave.2.fill' : 'speaker.slash.fill', () => { onMute(); }, C.text, 'sound');
  const flash = btn(flashActive ? 'bolt.fill' : 'bolt.slash.fill', () => { onFlash(); }, flashActive ? '#FFD60A' : C.text, 'flash');
  const flip = btn('arrow.triangle.2.circlepath.camera.fill', () => { onFlip(); }, C.text, 'flip');
  return (
    <View style={[s.topBar, { paddingTop: topPad }]}>
      {btn('chevron.left', onBack)}
      <Text style={s.title} numberOfLines={1}>{title}</Text>
      {tracking ? (
        <View style={{ alignItems: 'flex-end' }} testID="topbar-more">
          {btn(menu ? 'xmark' : 'ellipsis', () => setMenu((v) => !v), C.text, 'more')}
          {menu && <View style={{ marginTop: HUD_BTN_GAP, gap: HUD_BTN_GAP }} testID="topbar-menu">{sound}{flash}{flip}</View>}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: HUD_BTN_GAP }} testID="topbar-three">{sound}{flash}{flip}</View>
      )}
    </View>
  );
}

// ─── Rep counter — bare number + label, no frame ─────────────────────────────
// repCounterOnly: this exercise's form isn't judged (see exerciseDefinitions
// `mode`), so show a neutral "REP COUNTER" tag instead of a good-rep count.
function RepCounter({
  reps, target, repCounterOnly, theme, spin, layout,
}: { reps: number; goodReps: number; target: number; repCounterOnly: boolean; theme: FormTheme; spin?: Animated.AnimatedInterpolation<string>; layout: HudLayout }) {
  // Solo form check: the SAME rep count as the workout (Ari 2026-11-16 evening): "3 / 10", the target is the exercise's default reps
  return <RepCount reps={reps} total={target} layout={layout} color={!theme.isDefault ? theme.repText : undefined} spin={spin} tag={repCounterOnly ? 'REP COUNTER · FORM NOT SCORED' : undefined} />;
}

/** The big rep count at the bottom centre (Ari's design): the number large and bold, "/ 10" smaller and grey. SF Pro (the system font). */
function RepCount({ reps, total, layout, color, spin, tag }: {
  reps: number; total: number | null; layout: HudLayout; color?: string; spin?: Animated.AnimatedInterpolation<string>; tag?: string;
}) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[wh.countWrap, { top: layout.count.top, height: layout.count.height }, spin ? { transform: [{ rotate: spin }] } : null]}
    >
      {!!tag && <Text style={wh.countTag}>{tag}</Text>}
      <View style={wh.countRow}>
        <Text allowFontScaling={false} style={[wh.countNum, color ? { color } : null]}>{reps}</Text>
        {total != null && <Text allowFontScaling={false} style={wh.countTotal}>/ {total}</Text>}
      </View>
    </Animated.View>
  );
}

// ─── Scorecard corner notch ─────────────────────────────────────────────────
// Matches the real design file (assets/app screens/inworkout.html) exactly —
// it doesn't draw one big concave-sided badge shape at all (every attempt at
// that produced some kind of corner artifact that only ever showed up on a
// real device, never on paper). Instead the hanging timer tab is just a
// plain rect with square top corners, and a tiny 16×16 "hole" patch sits at
// each of its top corners to carve out a quarter-circle — the classic
// CSS-radial-gradient notch trick, done here as a real SVG cutout (needed
// since the true background behind it is the live camera feed, not a solid
// color a gradient could fake). One shape, independently verified by hand:
// solid square minus the quarter-disk centered at its OWN bottom-left
// corner. The mirrored (right) notch reuses this exact path via a scaleX
// flip instead of a second hand-derived formula, so there's only one arc to
// get right, not two.
// The camera screen's positions come from lib/cameraHudLayout.ts (Ari's design 2026-11-16), measured from the safe areas.

/** Real Liquid Glass where the build has it; the same blur glass every other pill here uses where it does not (never a flat white card). */
function HudGlass({ radius, style, children }: { radius: number; style?: any; children?: React.ReactNode }) {
  if (GLASS_SUPPORTED) return <LiquidGlass radius={radius} variant="regular" colorScheme="dark" style={style}>{children}</LiquidGlass>;
  return <GlassPanel radius={radius} style={style}>{children}</GlassPanel>;
}

const NOTCH_PATH = 'M0 0 L16 0 L16 16 A16 16 0 0 0 0 0 Z';
function ScoreNotch({ side }: { side: 'left' | 'right' }) {
  return (
    <View
      pointerEvents="none"
      style={[
        wh.scoreNotch, side === 'left' ? { left: -16 } : { right: -16, transform: [{ scaleX: -1 }] },
      ]}
    >
      <Svg width={16} height={16} viewBox="0 0 16 16">
        <Path d={NOTCH_PATH} fill="#f2f2f5" />
      </Svg>
    </View>
  );
}

// ─── Workout-flow HUD — the instepdrawer.html/inworkout.html artboard's
// giant counter + segment progress + Reps/Next pill, restyled onto the
// SAME real reps/goodReps this screen already tracks (see isWorkoutHud's
// own comment) — not a second, separate rep-tracking system. ──────────────
function WorkoutHud({
  repsIntoSet, targetReps, completedSets, targetSets, elapsedSec, layout,
}: {
  repsIntoSet: number; targetReps: number; completedSets: number; targetSets: number; elapsedSec: number; layout: HudLayout;
}) {
  const m = Math.floor(elapsedSec / 60);
  const sec = elapsedSec % 60;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      {/* Set bars: each set is its OWN thin Liquid Glass pill, spread out with gaps (Ari 2026-11-16 evening). Finished and current sets have a bright white
          fill, upcoming sets a dim white fill. NO COLOUR (Ari 2026-11-25: there was still a hint of green / yellow): the fills are plain views drawn ON TOP of the glass shell,
          never children of the glass (a child of real glass is tinted by the camera picture behind it). */}
      <View style={{ position: 'absolute', top: layout.bar.top, left: layout.bar.left, width: layout.bar.width, height: layout.bar.height, flexDirection: 'row', gap: HUD_BAR_GAP }}>
        {Array.from({ length: targetSets }).map((_, i) => {
          const on = i <= completedSets;
          return (
            <View key={i} style={[{ flex: 1, height: layout.bar.height }, on ? wh.setGlow : null]}>
              <HudGlass radius={layout.bar.height / 2} style={{ flex: 1, height: layout.bar.height }} />
              <View pointerEvents="none" style={[wh.setFill, on ? wh.setFillOn : wh.setFillOff]} />
            </View>
          );
        })}
      </View>
      {/* Timer: a small, quiet glass pill with a stopwatch icon, centred under the bar (2026-12-16: smaller) */}
      <View style={{ position: 'absolute', top: layout.timer.top, left: layout.timer.left, width: layout.timer.width, height: layout.timer.height }}>
        <HudGlass radius={layout.timer.height / 2} style={{ width: layout.timer.width, height: layout.timer.height }}>
          <View style={wh.timerRow}>
            <SymbolView name="timer" size={13} weight="medium" tintColor="rgba(255,255,255,0.8)" type="monochrome" style={{ width: 14, height: 14 }} />
            <Text style={wh.timerTxt}>{m}:{String(sec).padStart(2, '0')}</Text>
          </View>
        </HudGlass>
      </View>
      <RepCount reps={repsIntoSet} total={targetReps} layout={layout} />
    </View>
  );
}

// ─── Debug log panel — set false to hide without removing code ────────────────
const DEBUG_LOG_ENABLED = true;

// ─── Phase type ───────────────────────────────────────────────────────────────
type Phase = 'idle' | 'starting' | 'setup' | 'setup-done' | 'tracking' | 'stopping' | 'review';

// ─── Rep summary parsed from [REP] log lines ─────────────────────────────────
// Format: [REP] #N top=X.X bottom=Y.Y swing=Z.Z ROM=ok/short cue=CUE [ | key=val ...]
// The optional " | key=val ..." suffix carries raw form check values. Parse cue from the
// main section only (before the pipe) so `cue === 'GOOD'` comparison works correctly.
type RepSummary = { num: number; good: boolean; peak: string; cue: string };

function parseRepSummaries(lines: string[]): RepSummary[] {
  const result: RepSummary[] = [];
  for (const line of lines) {
    const pipeIdx = line.indexOf(' | ');
    const main = pipeIdx >= 0 ? line.slice(0, pipeIdx) : line;
    const m = main.match(/^\[REP\] #(\d+) .*?bottom=([-\d.]+) .*?cue=(.+)/);
    if (!m) continue;
    const cue = m[3].trim();
    result.push({ num: parseInt(m[1]), good: cue === 'GOOD', peak: m[2], cue });
  }
  return result;
}

// ─── RepCounterIntro — one-time "this exercise only counts reps" card ─────────
// Shown once per exercise id (see repCounterIntroSeen/dismissRepCounterIntro
// above) before the camera starts. Native, not the repcountscreen.html
// artboard — this screen has no per-user dynamic data to inject, so a plain
// RN screen matching this file's own visual language (Bricolage, white,
// black pill CTA) is simpler and more consistent than wiring up a WebView
// bridge just for a static card.
function RepCounterIntro({ topInset, bottomInset, onContinue }: {
  topInset: number; bottomInset: number; onContinue: () => void;
}) {
  return (
    <View style={[ri.root, { paddingTop: topInset, paddingBottom: bottomInset + 24 }]}>
      <View style={ri.body}>
        <View style={ri.badge}>
          <Text style={ri.badgeTxt}>8</Text>
        </View>
        <Text style={ri.h1}>Some exercises{'\n'}only count reps</Text>
        <Text style={ri.sub}>No form check on this one, just the count. Nothing here affects your rank.</Text>
      </View>
      <Pressable style={ri.cta} onPress={() => { hapticMain(); onContinue(); }}>
        <Text style={ri.ctaTxt}>Continue</Text>
      </Pressable>
    </View>
  );
}

const ri = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff', paddingHorizontal: 28 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    width: 88, height: 88, borderRadius: 26, backgroundColor: '#F2F2F6',
    alignItems: 'center', justifyContent: 'center', marginBottom: 26,
  },
  badgeTxt: { fontFamily: F.extra, fontSize: 36, color: '#111114' },
  h1: { fontFamily: F.extra, fontSize: 26, color: '#111114', textAlign: 'center', letterSpacing: -0.5, lineHeight: 31, marginBottom: 12 },
  sub: { fontFamily: F.regular, fontSize: 15, color: '#6e6e77', textAlign: 'center', lineHeight: 21, maxWidth: 300 },
  cta: {
    width: '100%', height: 58, borderRadius: 999, backgroundColor: '#111114',
    alignItems: 'center', justifyContent: 'center',
  },
  ctaTxt: { fontFamily: F.bold, fontSize: 16.5, color: '#fff', letterSpacing: -0.2 },
});

// ─── Tracking meter ───────────────────────────────────────────────────────────
// A small Liquid Glass pill (the same GlassPanel + Plus Jakarta Sans as the
// cue pills): the percent and a thin bar that fills with it. The number glides toward the (de-bounced) target — see
// createMeterSmoother in lib/liveTracking.ts — in its own state, so its ticks
// never re-render the whole camera screen. Always mounted (renders nothing when
// !show) so the "is it high yet" report that gates "Ready. Go!" keeps working.
function TrackingMeter({ target, show, layout, guideText, spin, onHighChange, counter, counterActive, flags, confidence, guideProblem, initialDisplay }: {
  /** (only for a still picture of the screen in a test) the number it starts at */
  initialDisplay?: number;
  /** true while the Guide shows a camera-problem line: the number follows it down quickly (and recovers slowly once the line is gone) */
  guideProblem: { current: boolean };
  target: number; show: boolean; layout: HudLayout; guideText: string | null; spin?: Animated.AnimatedInterpolation<string>;
  onHighChange: (high: boolean) => void;
  counter: CounterSignal; counterActive: boolean; flags: { diag: boolean; cue: boolean };
  /** the live CAMERA CONFIDENCE (lib/cameraConfidence.ts), or null before tracking has produced one */
  confidence: { current: number | null };
}) {
  const [display, setDisplay] = useState(initialDisplay ?? 0);
  const [infoOpen, setInfoOpen] = useState(false);
  // (2026-12-19) the confidence row (info icon, %, bar) is shown only when the number is LOW: it appears under CONF_SHOW_BELOW and goes away again from CONF_HIDE_FROM
  // (two numbers, so it does not flicker around 70). When it is fine there is nothing to read: only the Guide line, or no pill at all.
  const [lowRow, setLowRow] = useState((initialDisplay ?? 0) < CONF_SHOW_BELOW);
  useEffect(() => { setLowRow((v) => (v ? display < CONF_HIDE_FROM : display < CONF_SHOW_BELOW)); }, [display]);
  const smoother = useRef(createMeterSmoother()).current;
  const targetRef = useRef(target);
  targetRef.current = target;
  const activeRef = useRef(counterActive);
  activeRef.current = counterActive;
  const flagsRef = useRef(flags);
  flagsRef.current = flags;
  const highRef = useRef(false);
  useEffect(() => {
    const id = setInterval(() => {
      // While tracking, the number can never be higher than what the rep counter itself can see (same signal it counts from).
      const now = Date.now();
      let tgt = targetRef.current;
      // While tracking the number IS the counter's continuous score (the soft warnings fade in and out inside it), not the
      // old 100 / 55 / 35 steps; the steps are only a fallback when no counter signal exists (release build, no debug log).
      // CAMERA CONFIDENCE (Movement Match + counting + path coverage) is the number; the old rep-counter score is only the fallback.
      // The cue caps (frame hint 35, setup step caps) still hold it down.
      if (activeRef.current && tgt > 0) {
        if (confidence.current !== null) tgt = Math.min(tgt, confidence.current);
        else if (counter.seen()) tgt = counter.score(now);
      }
      // a person is in the picture whenever the target is above 0 (0 = nobody): the number never goes under the floor (Ari 2026-11-22)
      if (targetRef.current > 0 && tgt < METER_PERSON_FLOOR) tgt = METER_PERSON_FLOOR;
      // never a jump: at most a few points a second while tracking (the setup meter may move faster while the person is still getting into place)
      const d = smoother.tick(tgt, now, activeRef.current ? (guideProblem.current ? METER_GUIDE_RATE : METER_MAX_RATE) : METER_SETUP_RATE);
      setDisplay((prev) => (prev === d ? prev : d));
      const high = trackingIsHigh(d, smoother.effectiveTarget);
      if (high !== highRef.current) { highRef.current = high; onHighChange(high); }
    }, 33);
    return () => clearInterval(id);
  }, [smoother, onHighChange, counter, confidence, guideProblem]);
  // the explanation closes by itself
  useEffect(() => {
    if (!infoOpen) return;
    const id = setTimeout(() => setInfoOpen(false), 9000);
    return () => clearTimeout(id);
  }, [infoOpen]);
  if (!show) return null;
  const rowOn = lowRow;
  if (!guideText && !rowOn) return null;   // nothing to say: no pill on screen
  const level = display >= 75 ? C.good : display <= 35 ? C.warn : '#FFFFFF';
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: layout.pill.top, left: layout.pill.left, width: layout.pill.width }}>
      <Animated.View pointerEvents="box-none" style={[{ alignSelf: 'stretch' }, spin ? { transform: [{ rotate: spin }] } : null]}>
        {/* ONE glass pill (Ari's design 2026-11-16): the Guide line on top; under it the info icon, the camera confidence % and its bar.
            No separate "Camera confidence" label: tapping the info icon explains the number. */}
        <HudGlass radius={26} style={{ width: layout.pill.width }}>
          <View style={s.pillInner}>
            {!!guideText && (
              <View style={s.pillGuideRow}>
                <Image source={SPARKLE_DUO} style={s.pillStars} />
                {/* ONE line (Ari 2026-11-27: a 5-word line wrapped after 4 words): the pill is wide enough for the longest Guide line; it shrinks a little only if a phone's text is bigger */}
                <Text style={s.pillGuide} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{guideText}</Text>
              </View>
            )}
            {rowOn && <View style={s.pillRow}>
              <Pressable onPress={() => setInfoOpen((v) => !v)} hitSlop={16} accessibilityRole="button" accessibilityLabel="What camera confidence means">
                <SymbolView name={infoOpen ? 'info.circle.fill' : 'info.circle'} size={13} tintColor="rgba(255,255,255,0.6)" type="monochrome" style={{ width: 13, height: 13 }} />
              </Pressable>
              <Text style={s.pillPct}>{display}%</Text>
              <View style={s.pillTrack}>
                <View style={[s.pillFill, { width: `${display}%`, backgroundColor: level }]} />
              </View>
            </View>}
          </View>
        </HudGlass>
        {infoOpen && rowOn && (
          <HudGlass radius={20} style={{ marginTop: 8, width: layout.pill.width }}>
            <Text style={s.pillInfo}>
              {'Camera confidence is how well the camera can see the joints this exercise needs, and whether your reps are being counted. 90 or more is great. If it drops, the line above says why.'}
            </Text>
          </HudGlass>
        )}
      </Animated.View>
    </View>
  );
}

// The demo drawer's peek strip, drawn natively so it is there from the very first frame (see drawerReady). Same look as instepdrawer.html's own top: the dark
// card, the small handle, "Demo video" and the exercise chip.
function DrawerPeekPlaceholder({ name }: { name: string }) {
  return (
    <View pointerEvents="none" style={dp.wrap}>
      <View style={dp.handle} />
      <View style={dp.row}>
        <Text style={dp.title}>Demo video</Text>
        <View style={dp.chip}><Text style={dp.chipTxt}>{name}</Text></View>
      </View>
    </View>
  );
}
const dp = StyleSheet.create({
  wrap:    { ...StyleSheet.absoluteFillObject, backgroundColor: '#111114' },
  handle:  { width: 38, height: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.55)', marginTop: 6, alignSelf: 'center' },
  row:     { paddingTop: 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title:   { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 18, letterSpacing: -0.4, color: '#FFFFFF' },
  chip:    { borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)', paddingVertical: 4, paddingHorizontal: 10 },
  chipTxt: { fontFamily: 'PlusJakartaSans_500Medium', fontSize: 12, color: '#6e6e77' },
});

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function FormCheckScreen() {
  const router = useRouter();
  useCameraErrorGuard(); // any uncaught error on this screen closes it back to the previous one (never a stuck error page)
  // The screen must not dim or lock while the camera is on (released when this screen unmounts).
  // The screen must never dim or lock while the camera is on. Why the first fix did not work on the phone (the [AWAKE] lines said
  // "held" the whole time, yet the screen dimmed): expo-keep-awake only switches the iOS idle timer off when its FIRST tag is added.
  // Anything else that touches the timer afterwards (the camera module used to switch it back on when a session stopped) leaves it on,
  // and asking again changes nothing because the module believes it is already off. So every 15s (and on return to the app) the lock
  // is released and taken again, which really re-applies it, and the native camera no longer touches the timer when it stops.
  useEffect(() => {
    let alive = true;
    const TAG = 'formcheck-screen';
    const hold = async () => {
      try { await deactivateKeepAwake(TAG); } catch { /* not active yet */ }
      try { await activateKeepAwakeAsync(TAG); if (alive) console.log('[AWAKE] screen lock re-applied (released and taken again), the screen cannot dim'); }
      catch (e: any) { console.log('[AWAKE] keep-awake FAILED: ' + (e && e.message ? e.message : String(e))); }
    };
    void hold();
    const id = setInterval(() => { void hold(); }, 15000);
    // every app state change is logged: when the screen dims-and-locks the app goes inactive / background, so the NEXT log shows exactly when
    // (and how long after the last [AWAKE] line) it happened. [AWAKE] lines also come from the native camera on a new build.
    let lastState = AppState.currentState;
    console.log('[AWAKE] camera screen open, app state ' + lastState + ', keep-awake held every 15s');
    const sub = AppState.addEventListener('change', st => { console.log('[AWAKE] app state ' + lastState + ' -> ' + st + (st === 'active' ? ' (back on screen, lock re-applied)' : ' (the screen locked or the app was covered: this is NOT the keep-awake failing silently, check the lines just before)')); lastState = st; if (st === 'active') void hold(); });
    return () => { alive = false; clearInterval(id); sub.remove(); void deactivateKeepAwake(TAG); };
  }, []);
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  // User's unlocked rank colour for the ✓ orb / rep counter / accent glow —
  // resolves to the shipped green/red when "Classic" (or nothing) is selected.
  const theme = useFormTheme();
  const {
    exercise = 'squat',
    returnTo,
    workoutExerciseId,
    targetSets: targetSetsParam,
    targetReps: targetRepsParam,
    nextExerciseName,
  } = useLocalSearchParams<{
    exercise?:          string;
    returnTo?:          string;
    workoutExerciseId?: string;
    targetSets?:        string;
    targetReps?:        string;
    nextExerciseName?:  string;
  }>();
  const exerciseType = (exercise in SETUP_INFO ? exercise : 'squat') as ExerciseType;
  // Workout-flow sessions only (both come from run.tsx's navigation
  // params) — drive the reps-per-set progress dots and the "Next" pill.
  // Falls back to a single "set" the size of whatever's counted so far
  // for a solo/non-workout session, where there's no real target to show.
  const targetSets = targetSetsParam != null ? parseInt(targetSetsParam, 10) || 1 : null;
  const targetReps = targetRepsParam != null ? parseInt(targetRepsParam, 10) || 1 : null;
  // Floor exercises (sit-up): the phone is propped in landscape beside a
  // person on the ground, so the portrait UI text reads sideways to them.
  // Rotate the on-screen commands 90° so they run the way the phone is held.
  const isFloor = guideBoxFor(exerciseType) === 'floor';
  // 'repCounter' exercises: still count reps live, but no ✓/✗ coaching and no
  // form score reaches ranks/stats. See exerciseDefinitions.ts `mode`.
  const repCounterOnly = (EXERCISE_DEFINITIONS[exerciseType]?.mode ?? 'formCheck') === 'repCounter';

  // First time a user opens THIS SPECIFIC repCounter exercise, show a one-time
  // explainer ("some exercises only count reps") before the camera. Tracked
  // per-exercise-id (not a single global flag) — opening a different
  // repCounter exercise for the first time still shows it once of its own.
  // null = still checking AsyncStorage (render nothing extra yet); true =
  // already seen (or this exercise isn't repCounter-only, so it never
  // applies) — proceed straight to the normal flow; false = show it now.
  // Seeded synchronously (not null) for every ordinary formCheck exercise —
  // repCounterOnly is already known on this very first render, so there's no
  // real reason to wait a tick before deciding. Only an actual repCounter
  // exercise needs the async AsyncStorage check below. Before this, EVERY
  // exercise paid a guaranteed one-frame blank-white flash between the demo
  // screen's "I'm ready" tap and the camera appearing — read as "the
  // transition into the camera looks glitchy" — because the state started
  // at null regardless of whether there was ever anything to check.
  const [repCounterIntroSeen, setRepCounterIntroSeen] = useState<boolean | null>(() => repCounterOnly ? null : true);
  useEffect(() => {
    if (!repCounterOnly) { setRepCounterIntroSeen(true); return; }
    let cancelled = false;
    AsyncStorage.getItem(REP_COUNTER_INTRO_KEY)
      .then((raw) => {
        if (cancelled) return;
        const seen: string[] = raw ? JSON.parse(raw) : [];
        setRepCounterIntroSeen(seen.includes(exerciseType));
      })
      // Fail open — a storage error shouldn't block the exercise itself.
      .catch(() => { if (!cancelled) setRepCounterIntroSeen(true); });
    return () => { cancelled = true; };
  }, [repCounterOnly, exerciseType]);

  const dismissRepCounterIntro = useCallback(() => {
    setRepCounterIntroSeen(true);
    AsyncStorage.getItem(REP_COUNTER_INTRO_KEY)
      .then((raw) => {
        const seen: string[] = raw ? JSON.parse(raw) : [];
        if (!seen.includes(exerciseType)) {
          return AsyncStorage.setItem(REP_COUNTER_INTRO_KEY, JSON.stringify([...seen, exerciseType]));
        }
      })
      .catch(() => {});
  }, [exerciseType]);

  const [phase,    setPhase]    = useState<Phase>('idle');
  const [error,    setError]    = useState<string | null>(null);
  const [stats,    setStats]    = useState<DebugStatsEvent | null>(null);
  const [reps,     setReps]     = useState(0);
  const [goodReps, setGoodReps] = useState(0);

  const [setupAllVisible,   setSetupAllVisible]   = useState(false);
  // (2026-11-27) the native setup's own answer, with its time: joints the exercise needs are not in view = too close
  const setupAllVisibleRef = useRef<{ v: boolean; at: number; missing: string }>({ v: false, at: 0, missing: '' });
  const [setupHoldProgress, setSetupHoldProgress] = useState(0);
  const [setupHint,         setSetupHint]         = useState('');
  const setupHintRef = useRef('');
  setupHintRef.current = setupHint;
  // Vision's own "a person is in the picture", read DURING setup too (native sends setup updates only when the rep metric can be measured, so a person
  // it sees but cannot measure left the old "Get in frame" hint and a 0 on screen: the 2026-11-22 My Workout goblet squat). undefined = no word yet.
  const [setupPersonSeen, setSetupPersonSeen] = useState<boolean | undefined>(undefined);
  const setupPersonRef = useRef<{ seen: boolean | undefined; at: number; frames: number }>({ seen: undefined, at: 0, frames: 0 });

  const [feedback, setFeedback] = useState<{ good: boolean; reason: string; seq: number } | null>(null);
  const feedbackSeq    = useRef(0);

  // "Watch the demo again" overlay — workout-flow sessions only. Opening it
  // pauses the SET (both live listeners below early-return while it's open,
  // so no rep — good or bad — counts while you're reviewing, and nothing
  // gets pushed into repEvents). The native engine itself has no
  // pause/resume call (see modules/athlt-camera's exported API — only
  // stopTracking(), which ends the set for good), so this is a display-
  // level pause: tracking keeps running underneath, covered by the
  // overlay, and its next real rep event after Close/Resume just continues
  // the count normally. Fine in practice — there's no reason to be mid-rep
  // while stopped to watch a video.
  // Ref only, not state — nothing renders off this directly any more (the
  // scrim/stop-button/etc. all key off drawerY or hudActive instead), so a
  // separate re-render-triggering state would just be dead weight.
  const demoOpenRef = useRef(false);
  const demoDrawerRef = useRef<WebView>(null);
  // Drives the drawer's own position NATIVELY (translateY on the WebView's
  // outer container), not a CSS transition living inside the WebView's JS
  // — a WebView reload (which this screen's own re-renders used to cause,
  // see demoDrawerDataJs's comment) can't reset a value that lives in RN,
  // so this can't have the "pulling it up does nothing" bug the old
  // CSS-driven version had. 0 = fully open, DRAWER_PEEK_Y = only the
  // header peeking above the bottom edge.
  const drawerY = useRef(new Animated.Value(DRAWER_PEEK_Y)).current;
  // The demo drawer's page (instepdrawer.html) takes a few seconds to load on a fresh screen, and its bare WebView is WHITE until it paints: a white card sat
  // over the demo strip for about 5 s (Ari 2026-11-22). The strip is drawn natively from the first frame (DrawerPeekPlaceholder, the same dark card, handle,
  // title and chip as the page), the page loads hidden behind it from the moment the screen opens, and shows once it has loaded.
  const [drawerReady, setDrawerReady] = useState(false);
  const screenOpenedAt = useRef(Date.now());
  // Real accumulated paused time (ms), so the elapsed-time HUD can freeze
  // while the drawer's open and resume from where it left off afterward,
  // instead of jumping forward by however long the drawer was open — see
  // the elapsedSec effect below, which is the only thing that reads this.
  const pausedMsRef = useRef(0);
  const pauseStartRef = useRef<number | null>(null);
  function setDemoOpenBoth(open: boolean) {
    demoOpenRef.current = open;
    if (open) {
      // Paused: drop any cue already on screen so nothing lingers/plays over the pause.
      setFeedback(null);
      pauseStartRef.current = Date.now();
    } else if (pauseStartRef.current != null) {
      pausedMsRef.current += Date.now() - pauseStartRef.current;
      pauseStartRef.current = null;
    }
    Animated.timing(drawerY, {
      toValue: open ? 0 : DRAWER_PEEK_Y,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }
  // Real drag, not a tap target pretending to be one — the grey pill is
  // there to be pulled. This is a plain RN View + PanResponder sitting on
  // TOP of the WebView, covering just the peek strip (the handle + title
  // row), so it captures the gesture before the WebView underneath ever
  // sees it; the WebView's own click handler on that same area is still
  // there but can't fire once this overlay exists, so a quick tap with
  // barely any movement is handled here too (falls through to a toggle),
  // not dropped. Close/Resume inside the open sheet are below this strip,
  // still plain WebView taps.
  const dragStartY = useRef(DRAWER_PEEK_Y);
  // A little resistance (0.72x finger movement) instead of tracking 1:1 —
  // 1:1 read as "too easy"/flimsy; real bottom sheets (and Apple's own)
  // add a touch of drag so it feels like it has actual weight.
  const DRAG_RESISTANCE = 0.72;
  const drawerPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragStartY.current = demoOpenRef.current ? 0 : DRAWER_PEEK_Y;
        drawerY.stopAnimation();
      },
      onPanResponderMove: (_evt, g) => {
        const next = Math.min(DRAWER_PEEK_Y, Math.max(0, dragStartY.current + g.dy * DRAG_RESISTANCE));
        drawerY.setValue(next);
      },
      onPanResponderRelease: (_evt, g) => {
        if (Math.abs(g.dy) < 4 && Math.abs(g.vy) < 0.1) {
          setDemoOpenBoth(!demoOpenRef.current); // a tap, not a drag
          return;
        }
        const current = dragStartY.current + g.dy * DRAG_RESISTANCE;
        const shouldOpen = current < DRAWER_PEEK_Y / 2 || g.vy < -0.5;
        setDemoOpenBoth(shouldOpen);
      },
    }),
  ).current;
  const flashAnim      = useRef(new Animated.Value(0)).current;
  // Floor exercises: smoothly rotate the tracking-phase text 90° once setup
  // is done, so it reads the way the phone is propped beside you.
  const floorRot       = useRef(new Animated.Value(0)).current;
  // Workout-HUD stop button — a soft spring press-scale (down on touch, back
  // up on release) so tapping it feels like a real responsive control
  // instead of a flat image that's either there or not.
  const stopScale      = useRef(new Animated.Value(1)).current;
  // Idle circle -> "recording" rounded-square morph (0 = idle, 1 = in
  // frame) — an animated shape change, not a conditional swap between two
  // separately-rendered views (that "just spawns in," per explicit
  // request; real camera shutter buttons morph).
  const recordMorph    = useRef(new Animated.Value(0)).current;
  const notLinked      = !isNativeModuleLinked();

  const startTimestamp = useRef<number | null>(null);
  const recapDurationRef = useRef<number | null>(null);
  const repEvents      = useRef<{ timeSec: number; good: boolean; reason: string }[]>([]);
  const sessionStopped = useRef(false);
  const isTrackingRef  = useRef(false);
  // True only once real native tracking has genuinely begun (after
  // startTracking() resolves and phase actually becomes 'tracking') — see
  // the setupSub listener below for why this is a SEPARATE flag from
  // isTrackingRef (which flips true earlier, before the 1.5s setup-done
  // grace period even starts).
  const trackingActiveRef = useRef(false);
  const hintTimer      = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setupDoneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Native setup passed, but "Ready. Go!" (shown + spoken) is held until the
  // TRACKING meter actually reads high — see the readyPending effect below.
  const [readyPending, setReadyPending] = useState(false);
  const readyPendingRef = useRef(false);
  readyPendingRef.current = readyPending;
  const announceReadyRef = useRef<(() => void) | null>(null);
  // Full body tracked without a break (see createSteadyGate in lib/liveTracking.ts); gates "Ready. Go!" together with the meter.
  const steadyGate = useRef(createSteadyGate()).current;
  // What the rep counter itself can see, read from the same native log lines it counts from (drives the confidence
  // number and part of the Ready/Go gate).
  const counterRef = useRef(createCounterSignal()).current;
  // The setup steps before Go (lib/setupGuide.ts): one decision for the words, the confidence cap and Go.
  const setupGuideRef = useRef(createSetupGuide());
  const guideRef = useRef<SetupDecision | null>(null);
  const [guide, setGuide] = useState<SetupDecision | null>(null);
  const setupCalm = useRef(createCalmLine()).current;     // keeps the setup line calm (no flicker)
  const lastSetupShown = useRef<string | null>(null);
  const [setupShown, setSetupShown] = useState<string | null>(null);
  // Shown instead of "Perfect. Hold still" while Go waits for the start position (shoulder press: hands at the shoulders).
  const [startPoseWaiting, setStartPoseWaiting] = useState(false);
  // Front-camera flash (lib/screenFlash.ts): the button is always shown; the light only turns on for the FRONT camera
  const [camPosition, setCamPosition] = useState<'front' | 'back' | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const flashActive = flashOn && camPosition === 'front';
  useEffect(() => { if (camPosition === 'back') setFlashOn(false); }, [camPosition]);
  useEffect(() => { void setFlashBrightness(flashActive); }, [flashActive]);
  useEffect(() => () => { void setFlashBrightness(false); }, []);

  // Full session log buffer — accumulates EVERY line for post-session review.
  // Not a state value; we never need it to trigger re-renders during the session.
  const sessionLogRef = useRef<string[]>([]);
  // Turns the raw [METRIC]/[REP]/[UNIV] stream into clean [CALIB] lines +
  // an end-of-set summary with suggested thresholds. See docs/CALIBRATION.md.
  const calibRef = useRef(createCalibSynth());

  // "Why aren't reps counting?" — reads the same [METRIC]/[REP]/rejection
  // stream the counter does and turns a silent 0-rep session into one short
  // on-screen instruction. See lib/repDiagnostics.ts.
  const statsRef = useRef<DebugStatsEvent | null>(null);
  // Attempt detector (lib/attemptDetector.ts): is the person clearly TRYING the movement, separate from whether a rep passed.
  const attemptRef = useRef(createAttemptDetector({ exerciseId: exerciseType, log: (m: string) => { console.log(m); } }));
  // MOVEMENT MATCH / CAMERA CONFIDENCE / THE GUIDE / THE COACH (docs/movement-match.md, lib/coachTuning.ts, all placeholders).
  // The Guide = the line with the Cue stars (setup only, never form). The Coach = the check / X with a reason (form only, never setup).
  const tagLog = useCallback((m: string) => { console.log(m); sessionLogRef.current.push(m); }, []);
  const matchRef = useRef(createMovementMatch({ log: (m: string) => tagLog(m) })).current;
  const confRef = useRef(createCameraConfidence({ log: (m: string) => tagLog(m) })).current;
  const guideEngine = useRef(createGuide({ log: (m: string) => tagLog(m) })).current;
  // "Start your reps": said ONCE when he stands in frame after Go and no rep comes for ~6 s (lib/guideCoach.ts createStartReps)
  const startRepsEngine = useRef(createStartReps({ log: (m: string) => tagLog(m) })).current;
  const goAtRef = useRef(0);
  const coachRef = useRef(createCoach({ log: (m: string) => tagLog(m) })).current;
  // Which native camera is on the phone? The NEW native camera prints "[AWAKE] native: ..." as soon as the session starts (and is the only one that can send
  // onAttemptMissed, the half-rep cross). The OLD one never does. So the log says it plainly (the 2026-11-25 log had neither: the new build was not installed yet).
  const nativeBuildSeen = useRef<'new' | 'unknown'>('unknown');
  useEffect(() => {
    if (notLinked) return;
    const t = setTimeout(() => { console.log(nativeBuildSeen.current === 'new' ? '[BUILD] native camera: NEW build (it sends onAttemptMissed, so half reps get a cross)' : '[BUILD] native camera: OLD build (no native [AWAKE] line arrived 8 s after the camera opened): half-rep crosses cannot show on this binary, install the newest iOS Dev Build'); }, 8000);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const guideProblemLogged = useRef(false);
  // VERDICT TIMING AND NO SILENT REPS (Ari 2026-11-25), see lib/verdictTiming.ts and lib/noSilentReps.ts
  const silentWatch = useRef(createSilentWatch()).current;
  const pendingCrossRef = useRef<{ reason: string; at: number; reached: number; needed: number; rest?: number; onPath?: boolean } | null>(null);
  const lastMetricRef = useRef<{ v: number; t: number } | null>(null);
  const unreliableAtRef = useRef(0);
  // (Ari 2026-11-27) out of position (walking to the phone, not clearly seen): nothing is judged until he is clearly seen again (lib/noSilentReps.ts createPositionWatch)
  const positionWatch = useRef(createPositionWatch()).current;
  const outOfPositionRef = useRef(false);
  // the exercise's start lines (the start zone a stroke must leave to be a rep attempt, the same zone a held cross waits for)
  const startLinesRef = useRef<{ topAngle: number; repExitThreshold: number; repEnterThreshold: number } | null>(null);
  // (2026-11-28) the screen's own watch for an engine stuck in a rep (lib/repWatch.ts): only for exercises with a start-position gate (the shoulder presses), the only ones that can get stuck that way
  const repWatchRef = useRef<RepWatch | null>(null);
  { const dl = EXERCISE_DEFINITIONS[exerciseType] as any; startLinesRef.current = dl && typeof dl.topAngle === 'number' && typeof dl.repExitThreshold === 'number' && typeof dl.repEnterThreshold === 'number' ? { topAngle: dl.topAngle, repExitThreshold: dl.repExitThreshold, repEnterThreshold: dl.repEnterThreshold } : null; }
  const deliverCrossRef = useRef<(reason: string, at: number, why: string, value: number | null, strokeOnPath?: boolean, newStroke?: boolean) => void>(() => {});
  // (2026-11-27) a held cross is checked the moment a metric reading arrives and when its expected return time is up, not only on the 200 ms tick
  const checkHeldCrossRef = useRef<() => void>(() => {});
  const repWatchTickRef = useRef<() => void>(() => {});
  const lastMissedSizeRef = useRef<{ size: number; at: number } | null>(null);
  const restRef = useRef<{ v: number; at: number }>({ v: 0, at: 0 });   // the highest reading in the start zone over the last ~3 s: where his rack is (for when a cross is due; the stuck-rep watch has its own, lib/repWatch.ts)   // the engine's own size (in rep spans) of the half rep it just reported
  const phantomCrossRef = useRef<(reached: number) => void>(() => {});
  const guideProblemRef = useRef(false);   // a camera-problem Guide line is on screen right now: the number follows it down at the quick rate
  const confidenceRef = useRef<number | null>(null);   // the live camera confidence (0-100), read by the meter
  const lastCountAtRef = useRef(0);                      // when the last rep counted (native or soft)
  const missedSinceCountRef = useRef(0);                 // attempts that did not count since then
  const [guideTrack, setGuideTrack] = useState<string | null>(null); // the Guide's line while tracking
  // The camera's own "Step back into frame" / no-person signal can flicker on and off while the user stands still (2026-11-13 log: the
  // number fell 100 -> 35 -> 100 and the Guide said "Step back further" with no movement). It only counts once it has held GUIDE.cuePersistSec.
  const frameCueHold = useRef(createCueHold()).current;
  const cueIgnoredLogged = useRef(false);
  const [frameCueHeld, setFrameCueHeld] = useState(false);
  const softRepsRef = useRef(0);          // reps the detector counted itself (engine paused / adapted range); negative = a counted rep it took back
  const softGoodRef = useRef(0);          // the same, for good reps
  const lastNativeRep = useRef<{ at: number; good: boolean; retracted: boolean } | null>(null);
  const nativeRepsRef = useRef(0), nativeGoodRef = useRef(0);
  const [attemptCue, setAttemptCue] = useState<string | null>(null);
  const attemptCueTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAttemptX = useRef(0);
  const onAttemptRef = useRef<(evs: DetectorEvent[]) => void>(() => {});
  const lastJudgedAt = useRef(0);
  const [judgedTick, setJudgedTick] = useState(0); // re-render once the "just judged" quiet period ends
  const repDiagRef = useRef(createRepDiagnostic(isFloor ? STREAM_DEAD_SEC_FLOOR : undefined, exerciseType));
  const [repDiag, setRepDiag] = useState<string | null>(null);

  // Pending nav params stored right before switching to 'review' phase, so the
  // review's Done button can navigate with the correct final rep counts/videoUri.
  const pendingNavRef = useRef<{
    reps: number; goodReps: number; videoUri: string;
  } | null>(null);

  // Live push-up metric readout (elbow angle)
  const [liveMetric, setLiveMetric] = useState<{
    value: number; state: string; enter: number; exit: number; rom: number;
  } | null>(null);

  // ── Debug log listener ────────────────────────────────────────────────────

  useEffect(() => {
    if (!DEBUG_LOG_ENABLED || notLinked) return;
    const sub = addDebugLogListener(e => {
      console.log('[DEBUG]', e.message);
      if (e.message.indexOf('[AWAKE] native') === 0) nativeBuildSeen.current = 'new';
      { const mv = /^\[METRIC\][^\n]*? value=([-\d.]+)/.exec(e.message) || /^\[REP-TRACE\][^\n]*?angle=([-\d.]+)/.exec(e.message); if (mv) { lastMetricRef.current = { v: parseFloat(mv[1]), t: Date.now() }; { const sl0 = startLinesRef.current; const vv = parseFloat(mv[1]); if (sl0 && vv >= startLevel(sl0) && (vv > restRef.current.v || Date.now() - restRef.current.at > 3000)) restRef.current = { v: vv, at: Date.now() }; } checkHeldCrossRef.current();
          if (trackingActiveRef.current && !readyPendingRef.current) { const sl = startLinesRef.current; if (sl && !repWatchRef.current && (EXERCISE_DEFINITIONS[exerciseType] as any)?.startPositionGate) { const dl = EXERCISE_DEFINITIONS[exerciseType] as any; repWatchRef.current = createRepWatch({ enter: sl.repEnterThreshold, startLevel: startLevel(sl), finishLevel: finishLevel(sl), barely: Math.abs(sl.repEnterThreshold - (dl?.goodROMThreshold ?? sl.repEnterThreshold)) * (dl?.phantomGuardFraction ?? 0.3), span: Math.abs(sl.topAngle - (dl?.goodROMThreshold ?? sl.repEnterThreshold)) }); }
            const rmin = /repMinAngle=([-\d.]+)/.exec(e.message); repWatchRef.current?.sample(Date.now(), parseFloat(mv[1]), e.message.startsWith('[REP-TRACE]') || / state=down /.test(e.message), rmin ? parseFloat(rmin[1]) : undefined); repWatchTickRef.current(); } } }
      { const ph = /^\[REP\] rejected .*?peak=([-\d.]+)\).*\(phantom\)/.exec(e.message);
        if (ph && trackingActiveRef.current) { const already = repWatchRef.current ? repWatchRef.current.nativeRejected() : false;
          if (!already) { const reached = parseFloat(ph[1]); console.log('[ONE-RESULT] the engine threw a rep away at its end (phantom: it barely passed the rep line, reached ' + reached.toFixed(1) + '): it gets its cross now'); phantomCrossRef.current(reached); } } }
      { const sz = /^\[ATTEMPT-MISSED\] (?!from )\S+ short_\w+ reached=[-\d.]+ needed=[-\d.]+ size=([\d.]+)R/.exec(e.message); if (sz) lastMissedSizeRef.current = { size: parseFloat(sz[1]), at: Date.now() }; }
      if (/^\[REP\] rejected .{1,3} tracking unreliable/.test(e.message)) { unreliableAtRef.current = Date.now(); console.log('[CAMERA] the engine rejected a rep: tracking unreliable (the camera cannot judge it): the number drops and the Guide says why'); }
      counterRef.feedLog(e.message, Date.now());
      matchRef.feed(e.message);
      // Full session buffer: every line, no limit — feeds the post-session review only.
      sessionLogRef.current.push(e.message);
      // Synthesize clean [CALIB] lines alongside the raw stream.
      for (const c of calibRef.current.feed(e.message)) {
        sessionLogRef.current.push(c);
        console.log('[DEBUG]', c);
      }
      // Live "why aren't reps counting" diagnosis.
      repDiagRef.current.feed(e.message);
      const d = repDiagRef.current.message();
      setRepDiag(prev => (prev === d ? prev : d));
      // Attempts: only while really tracking (after Go), never during setup or the Ready wait
      if (trackingActiveRef.current && !readyPendingRef.current) {
        const evs = attemptRef.current.feed(e.message);
        if (evs.length) { for (const ev of evs) if (ev.kind === 'attempt') {
          // a stroke that never left the start zone is barely moving, not a rep attempt: it gets no result (Ari 2026-11-27)
          if (startLinesRef.current && (ev.outcome === 'missed' || ev.outcome === 'rejected') && ev.low <= startLinesRef.current.repEnterThreshold) { console.log('[ONE-RESULT] stroke #' + ev.n + ' went all the way down (low ' + ev.low.toFixed(1) + '): a FULL rep, never a backup cross (the engine counts it, or the stuck-rep watch does)'); continue; }
          if (startLinesRef.current && (ev.outcome === 'missed' || ev.outcome === 'rejected') && !leftStartZone(ev.low, startLinesRef.current)) { console.log('[ONE-RESULT] stroke #' + ev.n + ' ignored: it never left the start position (low ' + ev.low.toFixed(1) + '), barely moving is not a rep'); continue; }
          { const sl2 = startLinesRef.current; const dl2 = EXERCISE_DEFINITIONS[exerciseType] as any; if (sl2 && dl2?.startPositionGate && (ev.outcome === 'missed' || ev.outcome === 'rejected') && tinySwing(ev.high, ev.low, Math.abs(sl2.topAngle - (dl2?.goodROMThreshold ?? sl2.repEnterThreshold)))) { console.log('[ONE-RESULT] stroke #' + ev.n + ' ignored: it only swung ' + Math.abs(ev.high - ev.low).toFixed(1) + ' degrees (under 0.4 of a rep): the arms drifting, not a rep'); continue; } }
          silentWatch.noteAttempt({ n: ev.n, outcome: ev.outcome, blocker: ev.blocker, lowAt: ev.lowAt }, Date.now(), Date.now() - unreliableAtRef.current < 3000);
        } }
        if (evs.length) { for (const ev of evs) if (ev.kind === 'attempt') sessionLogRef.current.push(`[ATTEMPT] #${ev.n} score=${ev.score} low=${ev.low.toFixed(1)} high=${ev.high.toFixed(1)} outcome=${ev.outcome} blocker=${ev.blocker}`); onAttemptRef.current(evs); }
      }
      // Parse [METRIC] lines for live push-up readout
      if (e.message.startsWith('[METRIC]')) {
        const vMatch  = e.message.match(/value=([-\d.]+)/);
        const sMatch  = e.message.match(/state=(\w+)/);
        const enMatch = e.message.match(/enter=([-\d.]+)/);
        const exMatch = e.message.match(/exit=([-\d.]+)/);
        const romMatch = e.message.match(/rom=([-\d.]+)/);
        if (vMatch && sMatch) {
          setLiveMetric({
            value: parseFloat(vMatch[1]),
            state: sMatch[1],
            enter: enMatch  ? parseFloat(enMatch[1])  : 0,
            exit:  exMatch  ? parseFloat(exMatch[1])  : 0,
            rom:   romMatch ? parseFloat(romMatch[1]) : 0,
          });
        }
      }
      // [GATE] lines no longer exist — the ready gate that emitted them was removed natively.
    });
    return () => sub.remove();
  }, []);

  // ── Session lifecycle ──────────────────────────────────────────────────────

  useEffect(() => {
    if (notLinked) {
      setError('ATHLTCamera native module not linked.\nRun a dev build. Expo Go does not support this screen.');
      return;
    }

    let mounted = true;
    sessionStopped.current  = false;
    isTrackingRef.current   = false;
    trackingActiveRef.current = false;

    const errSub   = addErrorListener(e => { if (mounted) { hapticError(); setError(e.message); } });
    const camSub   = addCameraStateListener(e => {
      if (mounted && e.position) setCamPosition(e.position);
      if (mounted && e.running) setPhase(p => (p === 'starting' ? 'setup' : p));
    });
    const setupSub = addSetupStatusListener(event => {
      if (!mounted) return;
      setSetupAllVisible(event.allJointsVisible);
      setupAllVisibleRef.current = { v: event.allJointsVisible, at: Date.now(), missing: event.hint || '' };
      setSetupHoldProgress(event.holdProgress);
      if (!trackingActiveRef.current) {
        const broke = steadyGate.feed(event.allJointsVisible, Date.now(), event.passed);
        if (broke) console.log('[READY-GATE] steady run broken (body not fully tracked or frames stopped) — counting again from zero');
        if (event.passed) console.log('[READY-GATE] native setup passed; steady so far ' + steadyGate.steadyMs(Date.now()) + 'ms, need ' + READY_STEADY_MS + 'ms (placeholder)');
      }

      // Live positioning cue. Show a new cue immediately so guidance tracks
      // the user in real time (React de-dupes an identical string); only
      // DEBOUNCE the clear, so a one-frame "all good" blip doesn't wipe a
      // still-relevant cue mid-adjustment. (The old code debounced every
      // update by 400ms, which — because onSetupStatus fires every frame —
      // meant a continuous stream of cues kept resetting the timer and the
      // hint never actually appeared.)
      if (event.hint) {
        if (hintTimer.current) { clearTimeout(hintTimer.current); hintTimer.current = null; }
        setSetupHint(event.hint);
      } else if (!hintTimer.current) {
        hintTimer.current = setTimeout(() => {
          hintTimer.current = null;
          if (mounted) setSetupHint('');
        }, 300);
      }

      if (event.passed) {
        if (!isTrackingRef.current) {
          isTrackingRef.current = true;
          // "Ready. Go!" used to fire the instant native's setup hold finished,
          // even while the on-screen TRACKING number was still climbing (or
          // low). Now it waits for the meter to genuinely read high — see the
          // readyPending effect. Spoken cue still goes out at that same moment
          // (see playReadyCue's own comment for why it must work for every
          // exercise, not just back-facing ones).
          announceReadyRef.current = () => {
            setPhase('setup-done');
            playReadyCue();
            if (setupDoneTimer.current) clearTimeout(setupDoneTimer.current);
            setupDoneTimer.current = setTimeout(async () => {
              if (!mounted) return;
              setStats(null);
              setReps(0);
              setGoodReps(0);
              setLiveMetric(null);
              sessionLogRef.current = []; // clear buffer at start of each tracking session
              calibRef.current.reset();
              repDiagRef.current.reset();
              attemptRef.current.reset();
              matchRef.reset(); confRef.reset(); guideEngine.reset(); coachRef.reset(); silentWatch.reset(); positionWatch.reset(); outOfPositionRef.current = false; repWatchRef.current?.reset(); pendingCrossRef.current = null;
              confidenceRef.current = null; lastCountAtRef.current = 0; missedSinceCountRef.current = 0; setGuideTrack(null);
              softRepsRef.current = 0; softGoodRef.current = 0; lastNativeRep.current = null; nativeRepsRef.current = 0; nativeGoodRef.current = 0;
              setAttemptCue(null);
              setRepDiag(null);
              startTimestamp.current = Date.now();
              repEvents.current      = [];
              setPhase('tracking');
              trackingActiveRef.current = true;
              await startTracking();
              setupDoneTimer.current = null;
            }, 1500);
          };
          setReadyPending(true);
        } else {
          setPhase('tracking');
          trackingActiveRef.current = true;
        }
      } else {
        // ROOT CAUSE ("FACE THE CAMERA" reappearing mid-set on lat pulldown,
        // reported as a misfiring live cue): native's runSetupCheck() only
        // ever runs while enginePhase == .setup, and enginePhase never goes
        // back to .setup once it flips to .active — so a genuine, in-order
        // onSetupStatus event can't legitimately arrive once real tracking
        // has begun. But isTrackingRef flips true the INSTANT the first
        // passed:true event arrives — well before startTracking() is even
        // called (there's a deliberate 1.5s grace delay first) — so for that
        // whole window native can still be emitting a stream of genuine
        // .setup-phase events, some of which are passed:false from ordinary
        // micro-movement (adjusting grip, settling). Any one of those,
        // delivered with the bridge's normal event-queue latency, could
        // arrive AFTER this JS side already committed to 'tracking'
        // (isTrackingRef.current was already true, setupDoneTimer already
        // cleared) and incorrectly re-trigger setPhase('setup') below,
        // showing the setup screen's "Face the camera" title as if it were a
        // live correction. trackingActiveRef only flips true once tracking
        // has GENUINELY started (after the grace delay, right where
        // startTracking() is actually called) — once that's true, any
        // further not-passed event is definitely stale and is ignored
        // entirely instead of reverting the phase.
        if (trackingActiveRef.current) return;
        if (setupDoneTimer.current) {
          clearTimeout(setupDoneTimer.current);
          setupDoneTimer.current = null;
          isTrackingRef.current = false;
          announceReadyRef.current = null;
          setReadyPending(false);
        }
        if (isTrackingRef.current) {
          setPhase('setup');
        }
      }
    });

    setPhase('starting');
    void setDiagnosticMode(true);
    // Explicit ask: "remove the blue skeleton overlay, it's broken" — the
    // native toggle for this already existed (setSkeletonVisible) but was
    // never actually called anywhere, so the overlay always rendered.
    void setSkeletonVisible(false);
    startSession().then(async result => {
      if (!mounted) return;
      if (!result.success) {
        hapticError();
        setError(result.error ?? 'Camera failed to start. Check camera permission in Settings.');
        setPhase('idle');
      } else {
        await setExercise(exerciseType);
        const baseDef = EXERCISE_DEFINITIONS[exerciseType] ?? null;
        const calib = baseDef ? await getCalibration(exerciseType).catch(() => null) : null;
        const defEntry = baseDef ? applyOverride(baseDef, calib?.overrides) : null;
        // Explicit applied/none (not just omitted) so a silent bad override left over
        // from testing the calibration tool is easy to spot in the session log.
        const defMsg = `[DEF-LOOKUP] id=${exerciseType} found=${defEntry !== null ? 'yes' : 'no'} ` +
          (calib ? `overrides=applied(${new Date(calib.calibratedAt).toLocaleDateString()})` : 'overrides=none');
        console.log(defMsg);
        if (DEBUG_LOG_ENABLED) sessionLogRef.current.push(defMsg);
        await setExerciseDefinition(defEntry);
        void setExerciseStandard(EXERCISE_STANDARDS[exerciseType] ?? null);
      }
    });

    return () => {
      mounted = false;
      errSub.remove();
      camSub.remove();
      setupSub.remove();
      if (hintTimer.current)      { clearTimeout(hintTimer.current);      hintTimer.current = null; }
      if (setupDoneTimer.current) { clearTimeout(setupDoneTimer.current); setupDoneTimer.current = null; }
      if (!sessionStopped.current) void stopSession();
    };
  }, []);

  // ── Setup: is a person in the picture? (Vision's own answer) ───────────────
  // Native's setup updates only come when the rep metric can be measured. For a squat filmed too close (legs cut off) a person IS seen but no update
  // ever arrives, so the last "Get in frame" hint stayed on screen and the number stayed 0 (My Workout, 2026-11-22). onDebugStats still flows every
  // second with personDetected, so the setup now reads it too: a person seen = the stale "nobody" hint is dropped, the number is at least 25, and the
  // Guide asks him to step back instead of staying on "Step into view".
  useEffect(() => {
    if (notLinked) return;
    if (phase !== 'starting' && phase !== 'setup') return;
    const sub = addDebugStatsListener((e: DebugStatsEvent) => {
      const seen = !!e.personDetected;
      const before = setupPersonRef.current.seen;
      setupPersonRef.current = { seen, at: Date.now(), frames: e.totalFramesReceived };
      if (before !== seen) console.log('[SETUP-SEEN] Vision says a person is ' + (seen ? 'IN' : 'NOT in') + ' the picture (frames received ' + e.totalFramesReceived + ', analysed ' + e.totalFramesAnalyzed + ')');
      setSetupPersonSeen((prev) => (prev === seen ? prev : seen));
      if (seen && SETUP_NO_PERSON_HINTS.includes(setupHintRef.current)) {
        console.log('[SETUP-SEEN] dropping the old "' + setupHintRef.current + '" hint: Vision sees a person but native has no joint update for this exercise yet');
        if (hintTimer.current) { clearTimeout(hintTimer.current); hintTimer.current = null; }
        setSetupHint('');
      }
    });
    return () => sub.remove();
  }, [phase]);

  // THE ONE PLACE A CROSS IS SHOWN. A half rep arrives from the engine the moment the stroke turns at its shallow bottom, which is EARLIER than a check (the engine
  // reports a counted rep only once the arms are back at the start position): the cross is held until the metric is back at the start zone (lib/verdictTiming.ts).
  checkHeldCrossRef.current = () => {
    const pc = pendingCrossRef.current;
    if (!pc) return;
    const now = Date.now();
    const lm = lastMetricRef.current;
    const lines = startLinesRef.current;
    // (2026-11-27) only a reading taken AFTER the engine event counts: the last one before it is from the way down, still in the start zone, and showed the cross at the bottom of the rep
    const val = lm && now - lm.t < 700 && lm.t >= pc.at - 30 ? lm.v : null;
    const d = lines ? crossDue(pc, now, val, lines) : { due: true, why: 'no start line for this exercise' };
    // (a real half rep after a rest is shown even while Movement Match is low, but only when a READING shows the arms really came back up: a complete stroke, down and
    // back. So while Movement Match is low it does not go on the expected return time; it waits for that reading, or the most it may wait.)
    const mLow = (() => { const mm = matchRef.result(); return mm.haveData && mm.notTrying; })();
    if (d.due && pc.onPath && mLow && !(val !== null && !!lines && backAtStart(val, lines)) && /about back/.test(d.why)) return;   // (2026-11-28: a reading on the way up used to deliver it withheld)
    if (d.due) { pendingCrossRef.current = null; deliverCrossRef.current(pc.reason, pc.at, d.why, val, pc.onPath && !!lines && backAtStart(val, lines), true); }
  };
  // (2026-11-28) a rep the engine threw away at its end (phantom guard) = a half press: its cross at once (the arms are back: the engine rejects it when it ends)
  phantomCrossRef.current = (reached: number) => {
    if (pendingCrossRef.current) { const old = pendingCrossRef.current; pendingCrossRef.current = null; deliverCrossRef.current(old.reason, old.at, 'a newer stroke arrived', lastMetricRef.current ? lastMetricRef.current.v : null); }
    missedSinceCountRef.current += 1;
    deliverCrossRef.current('short_bottom', Date.now(), 'the engine threw the rep away at its end (it barely passed the rep line, reached ' + reached.toFixed(1) + ')', lastMetricRef.current ? lastMetricRef.current.v : null, false);
  };
  // (2026-11-28) the stuck-rep watch (lib/repWatch.ts): a full press the engine did not count while stuck in its rep = a check and a rep from here; a half press then = a cross
  repWatchTickRef.current = () => {
    const w = repWatchRef.current; if (!w || repCounterOnly) return;
    for (const ev of w.tick(Date.now())) {
      if (ev.kind === 'half') {
        console.log('[ONE-RESULT] ' + (ev.why === 'barely' ? 'the press only just touched the rep line (low ' + ev.low.toFixed(1) + '): the engine will throw it away, so it gets its cross now' : ev.why === 'unreported' ? 'the engine did not report this half press (low ' + ev.low.toFixed(1) + '): the screen gives it its cross' : 'the engine is stuck in a rep (its start-position check did not see the elbows back down): the screen saw a HALF press end (low ' + ev.low.toFixed(1) + ')'));
        if (pendingCrossRef.current) { const old = pendingCrossRef.current; pendingCrossRef.current = null; deliverCrossRef.current(old.reason, old.at, 'a newer stroke arrived', lastMetricRef.current ? lastMetricRef.current.v : null); }
        missedSinceCountRef.current += 1;
        deliverCrossRef.current('short_bottom', ev.endT, ev.why === 'barely' ? 'the press only just touched the rep line' : ev.why === 'unreported' ? 'the engine did not report this half press' : 'the screen saw a half press end while the engine was stuck in a rep', lastMetricRef.current ? lastMetricRef.current.v : null, false, true);
        continue;
      }
      // a FULL press: it counts, and gets its check
      const now = Date.now();
      console.log('[ONE-RESULT] the engine is stuck in a rep (its start-position check did not see the elbows back down): the screen counts this FULL press itself (low ' + ev.low.toFixed(1) + ') and gives its check ' + (now - ev.endT) + ' ms after the arms were back');
      softRepsRef.current += 1; softGoodRef.current += 1;
      setReps(nativeRepsRef.current + softRepsRef.current); setGoodReps(nativeGoodRef.current + softGoodRef.current);
      lastCountAtRef.current = now; missedSinceCountRef.current = 0;
      silentWatch.noteAnswered(now);
      if (pendingCrossRef.current) { const old = pendingCrossRef.current; pendingCrossRef.current = null; deliverCrossRef.current(old.reason, old.at, 'a counted rep arrived', lastMetricRef.current ? lastMetricRef.current.v : null); }
      const timeSec = startTimestamp.current != null ? (now - startTimestamp.current) / 1000 : 0;
      repEvents.current.push({ timeSec, good: true, reason: '' });
      // (2026-12-21) ONE REP = ONE RESULT, both ways: a number that goes up always has its check or X. Walking to the phone (out of position) is the one case that is not judged,
      // and there the rep is taken back off the number too, so the number and the results can never disagree.
      if (outOfPositionRef.current) { softRepsRef.current -= 1; softGoodRef.current -= 1; setReps(nativeRepsRef.current + softRepsRef.current); setGoodReps(nativeGoodRef.current + softGoodRef.current); repEvents.current.pop(); console.log('[ONE-RESULT] that press was not judged (out of position), so it is not counted either'); continue; }
      const cv = coachRef.verdict({ now, match: matchRef.result(), source: 'native', exerciseId: exerciseType, good: true, reason: '' });
      if (!cv.show) continue;
      lastJudgedAt.current = now;
      setTimeout(() => setJudgedTick(t => t + 1), JUDGED_QUIET_MS + 50);
      setFeedback({ good: cv.show === 'check', reason: cv.reason, seq: ++feedbackSeq.current });
      hapticSelect();
    }
  };
  deliverCrossRef.current = (reason, at, why, value, strokeOnPath, newStroke) => {
    const now = Date.now();
    silentWatch.noteAnswered(now);
    repWatchRef.current?.noteAnswered();
    // out of position (walking to the phone, not clearly seen): nothing is judged (Ari 2026-11-27)
    if (outOfPositionRef.current) { console.log('[ONE-RESULT] missed attempt but NO X shown: out of position (not clearly seen), nothing is judged'); return; }
    // the camera cannot judge it while the Guide is saying so (the number is already capped) or nobody is seen
    if (statsRef.current?.personDetected === false || guideProblemRef.current) { console.log('[CUE] missed attempt but NO X shown: the camera cannot judge it (' + (guideProblemRef.current ? 'the Guide shows a camera problem' : 'no person') + ')'); return; }
    const cv = coachRef.verdict({ now, match: matchRef.result(), source: 'missed', missedReason: reason, strokeOnPath, exerciseId: exerciseType, newStroke });
    if (cv.show !== 'x') return;
    lastJudgedAt.current = now;
    setTimeout(() => setJudgedTick(t => t + 1), JUDGED_QUIET_MS + 50);
    setFeedback({ good: false, reason: cv.reason, seq: ++feedbackSeq.current });
    hapticWarning();
    console.log('[TIMING] cross shown ' + (now - at) + ' ms after the engine event, when ' + why + (value !== null ? ' (metric ' + value.toFixed(1) + ')' : ''));
  };

  // ── Tracking listeners ────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== 'tracking') return;
    const repSub = addRepListener((rep: RepEvent) => {
      if (demoOpenRef.current) return;
      // (2026-11-28) the engine's ONE late count for a stretch it was stuck in, whose presses the screen already counted and judged: no check, no extra rep
      if (repWatchRef.current?.nativeRep()) {
        softRepsRef.current -= 1; if (rep.good) softGoodRef.current -= 1;
        nativeRepsRef.current = rep.reps; nativeGoodRef.current = rep.goodReps;
        setReps(rep.reps + softRepsRef.current); setGoodReps(rep.goodReps + softGoodRef.current);
        console.log('[ONE-RESULT] the engine counted ONE rep late for the stretch it was stuck in: the screen already counted and judged each press there, so this one adds nothing (no check, no extra rep)');
        return;
      }
      nativeRepsRef.current = rep.reps; nativeGoodRef.current = rep.goodReps;
      repWatchRef.current?.noteAnswered();
      setReps(rep.reps + softRepsRef.current);
      setGoodReps(rep.goodReps + softGoodRef.current);
      lastNativeRep.current = { at: Date.now(), good: rep.good, retracted: false };
      lastCountAtRef.current = Date.now(); missedSinceCountRef.current = 0; matchRef.noteRep(rep.depthAngle); // a rep counted: reps are counting (but a rep far below the exercise's path is not evidence of the exercise)
      setAttemptCue(null);
      // A rep landed — re-ask the diagnostic rather than force-clearing. If
      // several reps are merging (attempts >> counted) or the legs kicked,
      // it keeps a "why" on screen instead of going quiet after each merge.
      setRepDiag(repDiagRef.current.message());
      // Never a check / X while the screen is also saying "step into frame": if the camera cannot see the person well
      // enough to give a frame hint, it cannot judge the rep either. The rep still counts; only the verdict is withheld.
      const frameHintNow = repDiagRef.current.message() ?? statsRef.current?.trackingCue ?? null;
      // (Ari 2026-11-25) a COUNTED rep always gets its verdict unless nobody is in the picture: it used to be withheld by the camera's raw frame hint even when the Guide
      // ignored that hint (the metric kept flowing), which left reps with no check, no cross and a number that did not move.
      // (Ari 2026-11-27) ...and not while he is out of position (walking to the phone): the rep still counts, it is just not judged
      const verdictOk = !outOfPositionRef.current;   // (2026-12-21) a counted rep is judged even if Vision lost the person for a frame: the engine only counts what it saw
      silentWatch.noteAnswered(Date.now());
      if (pendingCrossRef.current) { const old = pendingCrossRef.current; pendingCrossRef.current = null; deliverCrossRef.current(old.reason, old.at, 'a counted rep arrived', lastMetricRef.current ? lastMetricRef.current.v : null); }
      if (!verdictOk) {
        // out of position (walking to the phone): not judged, so it is not counted either (the number never goes up without a result)
        softRepsRef.current -= 1; if (rep.good) softGoodRef.current -= 1;
        setReps(rep.reps + softRepsRef.current); setGoodReps(rep.goodReps + softGoodRef.current);
        console.log('[ONE-RESULT] a press while out of position is not judged, so it is not counted either (frame hint "' + (frameHintNow ?? 'none') + '")');
        return;
      }
      // THE COACH decides: a check / X only when Movement Match says the user is really doing this exercise (LOW = no check, no X), and the
      // X carries a plain FORM reason (never a camera / setup line: that is the Guide's).
      let shownGood = rep.good, shownReason = rep.reason;
      if (!repCounterOnly) {
        const cv = coachRef.verdict({ now: Date.now(), match: matchRef.result(), source: 'native', exerciseId: exerciseType, good: rep.good, reason: rep.reason, onPath: matchRef.repOnPath(rep.depthAngle) });
        if (!cv.show) {
          const timeSecC = startTimestamp.current != null ? (Date.now() - startTimestamp.current) / 1000 : 0;
          repEvents.current.push({ timeSec: timeSecC, good: rep.good, reason: rep.reason });
          return;
        }
        shownGood = cv.show === 'check'; shownReason = cv.reason;
      }
      lastJudgedAt.current = Date.now();
      setTimeout(() => setJudgedTick(t => t + 1), JUDGED_QUIET_MS + 50);
      flashAnim.setValue(1);
      Animated.timing(flashAnim, { toValue: 0, duration: 700, useNativeDriver: true }).start();
      (shownGood ? hapticSelect() : hapticWarning()); // rep counted = light tap, rejected (the X) = warning
      if (repCounterOnly) {
        // Reps only — no ✓/✗ orb, no corrective speech. Just a rep tick + the
        // milestone count announcement, driven by total reps.
        handleRepAudio(true, '', rep.reps, false);
      } else {
        setFeedback({ good: shownGood, reason: shownReason, seq: ++feedbackSeq.current });
        handleRepAudio(rep.good, rep.reason, rep.goodReps);
      }
      const timeSec = startTimestamp.current != null
        ? (Date.now() - startTimestamp.current) / 1000 : 0;
      repEvents.current.push({ timeSec, good: rep.good, reason: rep.reason });
    });
    // A half rep, from the ENGINE (it sees every frame, so it knows which end was short). Same verdict path as a counted rep: one event, one X.
    // An older native build never sends this, so nothing shows for half reps there.
    const missSub = addAttemptMissedListener((ev) => {
      if (demoOpenRef.current || repCounterOnly) return;
      console.log('[ATTEMPT-MISSED] from the engine: ' + ev.reason + ' reached=' + ev.reached.toFixed(1) + ' needed=' + ev.needed.toFixed(1));
      repWatchRef.current?.engineHalf(Date.now());
      // ONE REP = ONE RESULT (Ari 2026-11-27): a "half rep" that never left the start zone is the arms settling / a small bounce right after a verdict, not a rep.
      // It gets no result, it does not change tracking, and the next real rep is judged normally.
      const sl = startLinesRef.current;
      // (2026-12-16) a stroke smaller than a real half rep (the engine tells its size in its log line, which arrives just before this event) is the arms wobbling: no result
      { const ms = lastMissedSizeRef.current; const size = ms && Date.now() - ms.at < 600 ? ms.size : null;
        if (ev.reason === 'short_bottom' && tinyStroke(size)) { console.log('[ONE-RESULT] engine half rep ignored: only ' + (size as number).toFixed(2) + 'R big (a real half rep is 0.55R or more): the arms wobbling, not a rep'); return; } }
      if (ev.reason === 'short_bottom' && sl && !leftStartZone(ev.reached, sl)) { console.log('[ONE-RESULT] engine half rep ignored: it never left the start position (reached ' + ev.reached.toFixed(1) + ', the start zone begins at ' + (sl.repExitThreshold + 0.6 * (sl.topAngle - sl.repExitThreshold)).toFixed(1) + '): barely moving is not a rep'); return; }
      missedSinceCountRef.current += 1;
      // hold the cross until the arms are back at the start position (the same moment a check lands); a second event flushes the first so nothing is lost
      const now0 = Date.now();
      if (pendingCrossRef.current) { const old = pendingCrossRef.current; pendingCrossRef.current = null; deliverCrossRef.current(old.reason, old.at, 'a newer stroke arrived', lastMetricRef.current ? lastMetricRef.current.v : null); }
      pendingCrossRef.current = { reason: ev.reason, at: now0, reached: ev.reached, needed: ev.needed, rest: Date.now() - restRef.current.at < 4000 ? restRef.current.v : undefined, onPath: ev.reason === 'short_bottom' && !!sl && deepHalfRep(ev.reached, sl) };
      setTimeout(() => checkHeldCrossRef.current(), CROSS_EXPECTED_RETURN_MS + 5);
      console.log('[TIMING] engine event at the turn of a half rep (metric ' + (lastMetricRef.current ? lastMetricRef.current.v.toFixed(1) : '?') + '): the cross waits for the arms to be back at the start position (at most ' + CROSS_MAX_WAIT_MS + ' ms)');
    });
    const dbgSub = addDebugStatsListener((e: DebugStatsEvent) => {
      if (demoOpenRef.current) return;
      statsRef.current = e;
      attemptRef.current.setAngleCue(e.outOfPlaneCue || null);
      nativeRepsRef.current = e.reps; nativeGoodRef.current = e.goodReps;
      setStats(e);
      setReps(e.reps + softRepsRef.current);
      setGoodReps(e.goodReps + softGoodRef.current);
      // Re-poll the diagnostic on this ~1/sec tick too — it keeps firing
      // even when the pose is lost and the debug-log stream goes silent, so
      // a dead stream ("can't see you") still surfaces a command.
      const d = repDiagRef.current.message();
      setRepDiag(prev => (prev === d ? prev : d));
    });
    return () => { repSub.remove(); missSub.remove(); dbgSub.remove(); };
  }, [phase]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  // Shared navigation logic — called either directly from handleStop (no log)
  // or from the review screen's Done button (after user reviewed the log).
  const doNavigate = useCallback((navParams: { reps: number; goodReps: number; videoUri: string }) => {
    if (returnTo) {
      router.replace({
        pathname: returnTo as any,
        params: {
          exerciseId: workoutExerciseId ?? exerciseType,
          reps:       String(navParams.reps),
          goodReps:   String(navParams.goodReps),
          // Feeds recap.tsx's rep breakdown section for workout mode — see
          // store/workoutSessionStore.ts's ExerciseResult.repEvents.
          events:     JSON.stringify(repEvents.current),
          mode:       repCounterOnly ? 'repCounter' : 'formCheck',
        },
      });
    } else {
      const durationSec = recapDurationRef.current ?? (startTimestamp.current != null
        ? Math.round((Date.now() - startTimestamp.current) / 1000) : 0);
      prefetchSoloRecap({
        reps: navParams.reps, goodReps: navParams.goodReps, repCounter: repCounterOnly,
        durationSec, hasVideo: !!navParams.videoUri, practice: !repCounterOnly,
      });
      router.replace({
        pathname: '/recap',
        params: {
          exercise: exerciseType,
          reps:     String(navParams.reps),
          goodReps: String(navParams.goodReps),
          videoUri: navParams.videoUri,
          events:   JSON.stringify(repEvents.current),
          durationSec: String(durationSec),
          mode:     repCounterOnly ? 'repCounter' : 'formCheck',
        },
      });
    }
  }, [router, returnTo, workoutExerciseId, exerciseType, repCounterOnly]);

  // Export the log at any point — the calibration workflow needs it, and
  // getting logs out has been a recurring blocker. Also present on the
  // review screen and on recap.
  const handleStop = useCallback(async () => {
    postLagStart('Stop pressed (formcheck)');
    setPhase('stopping');
    isTrackingRef.current = false;
    const final = await stopTracking();
    postLag('formcheck: native stopTracking returned (recording finished)');
    // The workout video: what the camera handed back, and a rescue when it handed back nothing (the clip file is often still
    // in the temp folder). Without a video the Workout complete page has nothing to play, no rep feedback and no thumbnails.
    console.log('[VIDEO] stop: camera returned ' + (final.videoUri ? 'a clip (' + final.videoUri.split('/').pop() + ')' : 'NO clip') + ', ' + (startTimestamp.current ? Math.round((Date.now() - startTimestamp.current) / 1000) : 0) + 's tracked');
    // a path the camera handed back whose file is not there (or is empty) is as good as no video: rescue it the same way
    if (final.videoUri && !fileExists(final.videoUri)) { console.log('[VIDEO] the camera returned a path but the file is not there: ' + final.videoUri.split('/').pop()); final.videoUri = ''; }
    if (!final.videoUri && startTimestamp.current) {
      const rescued = recoverRecentClip(startTimestamp.current - 5000);
      if (rescued) { final.videoUri = rescued.uri; console.log('[VIDEO] rescued the clip from the temp folder: ' + rescued.uri.split('/').pop() + ' (' + rescued.bytes + ' bytes)'); }
      else console.log('[VIDEO] no clip file found in the temp folder either: this set has no video (the camera never kept a recording)');
    }
    sessionStopped.current = true;
    // The camera teardown (captureSession.stopRunning) is slow and nothing after it needs to wait for it: the final
    // numbers and the video file already exist. It runs on the camera's own serial queue, so a later startSession is
    // always queued behind it. It used to be awaited here, which delayed the Workout complete card by its duration.
    const sessionStopped0 = Date.now();
    void stopSession().then(() => postLag(`formcheck: camera teardown finished in the background (${Date.now() - sessionStopped0}ms, no longer blocks navigation)`)).catch(() => {});
    if (final.videoUri) void logSessionVideo(final.videoUri);

    // reps the attempt detector counted itself (engine paused / adapted range) are part of the set
    const navParams = { reps: final.reps + softRepsRef.current, goodReps: final.goodReps + softGoodRef.current, videoUri: final.videoUri ?? '' };

    // Fill the (already loaded) Workout Complete card NOW, as soon as the final
    // numbers exist — not at navigation time, which can be a debug-review screen
    // later. The same duration is reused at navigation so the string is identical.
    if (!returnTo) {
      recapDurationRef.current = startTimestamp.current != null
        ? Math.round((Date.now() - startTimestamp.current) / 1000) : 0;
      prefetchSoloRecap({
        reps: navParams.reps, goodReps: navParams.goodReps, repCounter: repCounterOnly,
        durationSec: recapDurationRef.current, hasVideo: !!navParams.videoUri, practice: !repCounterOnly,
      });
    }

    // End-of-set calibration summary + suggested thresholds from the real range.
    for (const l of calibRef.current.flushSummary()) sessionLogRef.current.push(l);

    // Round 7 (Ari): the SESSION LOG screen is no longer part of what the user sees. Finish goes straight to the next screen. The log is still
    // collected exactly as before (every line is in sessionLogRef and is forwarded to the dev log as [DEBUG] / [REP] / [CALIB] lines), so it is
    // kept quietly; this one line says how much was kept.
    if (DEBUG_LOG_ENABLED && sessionLogRef.current.length > 0) console.log(`[SESSION-LOG] ${sessionLogRef.current.length} lines kept quietly for this set (${navParams.reps} reps, ${navParams.goodReps} good), no review screen`);
    postLag('formcheck: navigating to the next screen');
    doNavigate(navParams);
  }, [doNavigate, returnTo, repCounterOnly]);

  const handleReviewDone = useCallback(() => {
    if (pendingNavRef.current) doNavigate(pendingNavRef.current);
  }, [doNavigate]);

  // ONE JUDGE (Ari 2026-11-15): the JS attempt detector no longer shows an X, adds a soft rep or takes a counted rep back. It only feeds Movement
  // Match and the log. A check or X comes ONLY from native events: onRepDetected (a counted rep) and onAttemptMissed (a half rep, new native build).
  onAttemptRef.current = (_evs: DetectorEvent[]) => { /* nothing on screen */ };

  const handleFlip = useCallback(() => {
    void flipCamera().then(r => { if (r && r.position) setCamPosition(r.position); }).catch(() => {});
  }, []);
  // The flash button is always on screen. On the front camera it toggles the white light; on the back camera it flips to the
  // front camera first (the light only makes sense for your face) and turns the light on.
  const handleFlash = useCallback(() => {
    if (camPosition === 'front') { setFlashOn(v => !v); return; }
    setFlashOn(true);
    void flipCamera().then(r => { setCamPosition(r && r.position ? r.position : 'front'); }).catch(() => {});
  }, [camPosition]);

  const audioEnabled    = useAudioSettingsStore(st => st.audioEnabled);
  const setAudioEnabled = useAudioSettingsStore(st => st.setAudioEnabled);
  const handleToggleMute = useCallback(() => setAudioEnabled(!audioEnabled), [audioEnabled, setAudioEnabled]);

  const handleBack = useCallback(async () => {
    sessionStopped.current = true;
    const wasTracking = isTrackingRef.current;
    isTrackingRef.current  = false;
    if (setupDoneTimer.current) { clearTimeout(setupDoneTimer.current); setupDoneTimer.current = null; }
    if (wasTracking) await stopTracking().catch(() => {});
    await stopSession();
    router.back();
  }, [router]);

  const isTracking     = phase === 'tracking';
  const isStopping     = phase === 'stopping';
  const showRepCounter = isStopping || isTracking;

  // Elapsed time for the workout HUD — real wall-clock time since
  // startTimestamp (the same source durationSec already uses when the set
  // actually stops), minus real accumulated paused time (pausedMsRef, see
  // setDemoOpenBoth) so pulling up the demo drawer actually freezes the
  // displayed number instead of just looking paused while still ticking
  // underneath. Ticks every half-second while genuinely tracking; skips the
  // update entirely while the drawer's open so it visibly holds still
  // rather than just happening to show the same rounded second.
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!isTracking) return;
    const id = setInterval(() => {
      if (demoOpenRef.current) return;
      if (startTimestamp.current != null) {
        setElapsedSec(Math.floor((Date.now() - startTimestamp.current - pausedMsRef.current) / 1000));
      }
    }, 500);
    return () => clearInterval(id);
  }, [isTracking]);

  // Workout-flow HUD — real numbers, no separate "sets within one camera
  // session" mechanic needed: targetReps/targetSets came in from run.tsx's
  // own workout data, and "how far into the current set" is just
  // reps mod targetReps. A rep count that lands exactly on a multiple of
  // targetReps (e.g. reps=20 at targetReps=10) reads as the set you JUST
  // finished, not 0 reps into a new one, until the count actually moves
  // past it.
  const isWorkoutHud = !!workoutExerciseId && targetSets != null && targetReps != null;
  const completedSets = isWorkoutHud ? Math.min(targetSets! - 1, Math.floor(reps / targetReps!)) : 0;
  const repsIntoSet = isWorkoutHud
    ? (reps > 0 && reps % targetReps! === 0 ? targetReps! : reps % targetReps!)
    : 0;
  // The workout HUD (counter/segments/pill/stop circle/drawer) used to only
  // mount once isTracking — which meant the whole bottom half of the
  // screen visibly popped into existence the moment tracking started,
  // instead of being there from when the screen opens like the existing
  // top bar already is. Visible through setup too now; only the actual
  // camera-affecting logic (rep listeners, etc.) stays gated to real
  // tracking.
  const hudActive = isWorkoutHud && (phase === 'setup' || phase === 'setup-done' || isTracking || isStopping);
  // Same visible-window as hudActive, minus the workout-only gate — the
  // circular morphing stop button is the same component/look in both
  // modes now (solo form-check used to get a separate pill-shaped
  // GlassButton here, which is what read as "different from in-workout").
  const stopButtonActive = phase === 'setup' || phase === 'setup-done' || isTracking || isStopping;
  // Every position on this screen comes from here (safe areas + the screen size), the same for the workout and the solo form check
  const hud = hudLayout({ width: screenW, height: screenH, insetTop: insets.top, peekHeight: HUD_BOTTOM_RESERVE, solo: !isWorkoutHud });
  // THE line in the centre pill: the Guide while setting up, the Guide while tracking. Never while a Coach check / X is on screen.
  const pillGuide: string | null = phase === 'setup'
    ? (guide
        ? (setupShown ?? (guide.stage === 'ready' ? GUIDE_LINES.holdStill : guide.text))
        : (guideLine(setupHint, exerciseType) ?? (setupHint || SETUP_INFO[exerciseType].title)))
    : (isTracking && !feedback ? guideTrack : null);
  // Same "ready" condition PositioningGuide's own corner brackets use —
  // the person is actually framed/positioned, not just that the HUD itself
  // is visible. Drives the stop button's idle vs. "recording" look below.
  const isInFrame = setupAllVisible || phase === 'setup-done' || isTracking || isStopping;
  useEffect(() => {
    Animated.spring(recordMorph, { toValue: isInFrame ? 1 : 0, useNativeDriver: false, friction: 6, tension: 80 }).start();
  }, [isInFrame, recordMorph]);

  // ── "Tracking" meter — V1 ────────────────────────────────────────────────
  // Explicit ask: a live 0-100 number showing how confident the camera is
  // that it can see/track the user. Renamed from "Camera lock" — explicit
  // complaint the old name "doesn't make sense". Built from signals already
  // emitted natively this round — NOT yet backed by a real continuous
  // confidence number from the native engine (that doesn't exist yet;
  // DebugStatsEvent only has booleans/cue strings — see
  // modules/athlt-camera/src/index.ts). Labeled V1 deliberately: a real
  // per-frame joint-confidence average from native would make this precise
  // instead of a reasonable heuristic off existing signals.
  //
  // BUG FOUND ("camera lock says 100 and I'm not getting any feedback" /
  // "it doesn't want to move out of 100"): this used to ONLY look at
  // personDetected/trackingCue/outOfPlaneCue, none of which reflect "a rep
  // just isn't registering" — so it could sit at 100 the whole time repDiag
  // (lib/repDiagnostics.ts) was showing a real "Move back"/"Hold still"
  // cue, exactly the good-result-vs-bad-cue contradiction already fixed for
  // the cue itself. Now reads the SAME repDiag signal the live cue pill
  // uses, so the number and the cue can never disagree.
  // The numbers themselves live in lib/liveTracking.ts (pure, tested by
  // scripts/test-live-tracking.js). Key rule from the latest round: with no
  // person visible the meter is 0%, never a leftover number.
  // While in setup: every 200ms decide the one thing to tell the person (see lib/setupGuide.ts). Without debug logging there is no
  // per-frame signal, so the guide stays off and the old behaviour applies (it can never block Go).
  useEffect(() => {
    if (phase !== 'setup' || !DEBUG_LOG_ENABLED || repCounterOnly) { guideRef.current = null; setGuide(null); return; }
    setupGuideRef.current.reset(); setupCalm.reset(); lastSetupShown.current = null; setSetupShown(null);
    const id = setInterval(() => {
      const now = Date.now();
      const hintLine = guideLine(setupHintRef.current, exerciseType);
      const frameHint = statsRef.current?.personDetected === false || setupPersonRef.current.seen === false || (isFrameHint(setupHintRef.current) && setupPersonRef.current.seen !== true);
      const dec = setupGuideRef.current.update({
        now, seen: counterRef.seen(),
        healthy: counterRef.healthy(now, 1200, 3),
        frameHint, hintLine,
        handsExercise: handsMatter(exerciseType), exerciseId: exerciseType,
        expectSamples: DEBUG_LOG_ENABLED,
        jointsMissing: setupPersonRef.current.seen === true && setupAllVisibleRef.current.at > 0 && now - setupAllVisibleRef.current.at < 1000 && !setupAllVisibleRef.current.v,
      });
      if (dec.stage !== guideRef.current?.stage || dec.text !== guideRef.current?.text) console.log(`[SETUP-GUIDE] ${dec.stage}: "${dec.text}" (confidence cap ${dec.cap}, placeholder numbers)` + (dec.urgent ? ' at once: Vision sees him but the native setup says joints are not in view (too close)' : ''));
      guideRef.current = dec;
      setGuide(prev => (prev && prev.stage === dec.stage && prev.text === dec.text ? prev : dec));
      // the line the user SEES is calm: it stays up at least 2.5s and only changes when the new reason has held ~1.5s (never 3 lines in a second)
      const shown = setupCalm.feed(now, dec.text, dec.urgent);
      if (shown !== lastSetupShown.current) { lastSetupShown.current = shown; console.log('[GUIDE] setup line now "' + shown + '" (wanted "' + dec.text + '")'); setSetupShown(shown); }
    }, 200);
    return () => clearInterval(id);
  }, [phase, exerciseType, repCounterOnly, counterRef, steadyGate]);
  const cameraLockTargetRaw = meterTarget({
    phase,
    isActive: isTracking || isStopping,
    setupAllVisible, setupHoldProgress, setupHint,
    personDetected: stats?.personDetected,
    setupPersonSeen,
    trackingCue: stats?.trackingCue,
    outOfPlaneCue: stats?.outOfPlaneCue,
    repDiag,
  });
  // ONE story for the new user: the number can only read high when the words say you are set. While setting up it is capped by
  // the current step; while a "step back / can't see" hint is showing it can never read above 35.
  // The number comes ONLY from what the camera sees (Ari 2026-11-16). No hint and no setup step caps it any more: a flickering hint used to slam it
  // 100 -> 35 -> 100. The Guide's words come from the same evidence (see lib/guideCoach.ts), never the other way round.
  // (2026-12-21) THE SETUP LINE AND THE NUMBER AGREE: while the Guide shows a "get the camera to see you" line ("Move back", "Show full body", "Step back further") the number
  // cannot read above that step's cap (35). It used to ignore it, so the words said "Move back" while the number sat high (legs out of view, nothing moved).
  const cameraLockTarget = capSetupMeter(cameraLockTargetRaw, setupLineIsProblem(phase, setupShown, guide?.stage));
  // The number glides to the target (and ignores one-frame flickers of it):
  // see createMeterSmoother in lib/liveTracking.ts. The counting lives in
  // <TrackingMeter> (its own state, so its ticks don't re-render this whole
  // screen); it only reports back when the DISPLAYED number crosses into/out
  // of "high".
  const [meterHigh, setMeterHigh] = useState(false);
  // "Ready. Go!" (Ari's rule, 2026-11-12): every joint the exercise needs is clearly visible (native's setup hold passed) and the body has been
  // steady for about 1 second. No rehearsal rep, no "hands at the shoulders" wait, no confidence-meter wait: the 2026-11-12 log shows the
  // native setup passing at 22:25:04 while the old extra gates (meter high, hands at the start, full reach seen) held Go back for ever.
  // If the hands leave the frame at the top later, the Guide handles it during the set.
  useEffect(() => {
    if (!readyPending) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tryGo = () => {
      const steady = steadyGate.steadyMs(Date.now());
      if (steady < READY_STEADY_MS) {
        console.log(`[READY-GATE] waiting: steady ${steady}ms of ${READY_STEADY_MS}ms needed (placeholder)`);
        timer = setTimeout(tryGo, Math.max(100, Math.min(300, READY_STEADY_MS - steady)));
        return;
      }
      // IN POSITION (Ari 2026-11-16): Go fired at 15:19:43 while his arms hung at his sides (the metric read ~20; the exercise's path starts around 30), before he
      // was in position. Go needs the body on the exercise's path for the same ~1 s: the last readings all inside the path band (MovementMatch.band()).
      const band = matchRef.band();
      if (counterRef.seen() && band) {
        const nowMs = Date.now();
        if (!counterRef.atStartPosition(band.lo, nowMs, READY_STEADY_MS + 200, 2)) {
          console.log(`[READY-GATE] waiting: not in position yet (the last readings are below the exercise's path, ${band.lo.toFixed(0)}+ needed; last value ${counterRef.lastValue() === null ? 'none' : (counterRef.lastValue() as number).toFixed(0)})`);
          timer = setTimeout(tryGo, 300);
          return;
        }
      }
      console.log(`[READY-GATE] Ready: native setup passed, every joint visible, in position on the exercise's path, and steady ${steady}ms >= ${READY_STEADY_MS}ms (placeholder)`);
      setReadyPending(false);
      const go = announceReadyRef.current;
      announceReadyRef.current = null;
      go?.();
    };
    tryGo();
    return () => { if (timer) clearTimeout(timer); };
  }, [readyPending, steadyGate]);

  // Re-ask the "can't see you" diagnostic on a fast timer while tracking.
  // It used to only be re-evaluated on log lines and the ~1/sec debug-stats
  // tick, which is most of why "Step back into frame" showed seconds late
  // (a lost pose also stops the log lines, so nothing woke it up).
  useEffect(() => {
    if (phase !== 'tracking') return;
    const facing = (EXERCISE_DEFINITIONS[exerciseType] as any)?.cameraSetup?.facing as 'camera' | 'side' | undefined;
    const id = setInterval(() => {
      if (demoOpenRef.current) return;
      const d = repDiagRef.current.message();
      setRepDiag(prev => (prev === d ? prev : d));
      // MOVEMENT MATCH -> CAMERA CONFIDENCE -> THE GUIDE, every 200ms while tracking (repCounterOnly exercises have no per-frame signal: skipped)
      if (repCounterOnly || !DEBUG_LOG_ENABLED) return;
      const now = Date.now();
      const m = matchRef.result();
      attemptRef.current.setPathCut(m.cut);
      const rej = attemptRef.current.recentReject(8000);
      const vis = counterRef.score(now);
      { const pw = positionWatch.update(now, { visibility: vis, personMissing: statsRef.current?.personDetected === false, recentGaps: counterRef.gapsWithin(now, POSITION_GAP_WINDOW_MS) });
        outOfPositionRef.current = pw.out;
        if (pw.changed) console.log(pw.out ? '[ONE-RESULT] stopped judging: ' + pw.why : '[ONE-RESULT] judging again: ' + pw.why); }
      const conf = confRef.update({ now, visibility: vis, match: m, lastCountAt: lastCountAtRef.current, lastJudgedAt: lastJudgedAt.current, missedSinceCount: missedSinceCountRef.current, unreliableRecently: rej.lowQuality });
      confidenceRef.current = conf.value;   // (capped below once the Guide's decision is known)
      // a held cross is shown the moment the arms are back at the start position (or after the most it may wait); a stroke with no verdict at all gets its cross here
      {
        checkHeldCrossRef.current();
        repWatchTickRef.current();
        const sil = silentWatch.tick(now, { notTrying: m.haveData && m.notTrying, engineRejectedUnreliable: now - unreliableAtRef.current < 8000 || !!m.cut, lastPoseGapAt: counterRef.lastGapAt() });
        if (sil && sil.kind === 'cross') { console.log('[SILENT] stroke #' + sil.n + ' ended with no verdict from the engine: the screen gives it its cross (' + sil.reason + ')'); deliverCrossRef.current(sil.reason, now - 1300, 'no verdict came for stroke #' + sil.n, null); }
        else if (sil && sil.kind === 'camera') console.log('[SILENT] stroke #' + sil.n + ' ended with no verdict because tracking was unreliable: the camera cannot judge it (the number drops, the Guide says why)');
      }
      const rawCue = isFloor ? null : (statsRef.current?.trackingCue || null);
      const noPersonNow = statsRef.current?.personDetected === false;
      const cueHeld = frameCueHold.feed(now, (!!rawCue && isFrameHint(rawCue)) || noPersonNow);
      setFrameCueHeld(prev => (prev === cueHeld ? prev : cueHeld));
      // EVIDENCE: the camera's "step back / no person" cue only becomes words when the metric stream backs it up. If the samples keep flowing with no pose gap
      // (2026-11-16: "Step back into frame" shown while he stood still and the metric arrived every 0.4 s) the person IS seen, so the cue is ignored.
      const streamHealthy = counterRef.seen() && counterRef.healthy(now, 1500, 2);
      const cueContradicted = cueHeld && streamHealthy;
      if (cueContradicted && !cueIgnoredLogged.current) { cueIgnoredLogged.current = true; console.log('[GUIDE] ignoring the camera cue "' + (rawCue || 'no person') + '": the metric keeps flowing with no pose gap, so you are seen (no evidence for a Guide line)'); }
      if (!cueHeld) cueIgnoredLogged.current = false;
      const cueProven = cueHeld && !cueContradicted;
      const dec = guideEngine.decide({
        now, exerciseId: exerciseType, personMissing: noPersonNow && cueProven,
        nativeCue: cueProven || !isFrameHint(rawCue) ? rawCue : null, outOfPlaneCue: statsRef.current?.outOfPlaneCue || null, diag: d,
        match: m, stuck: conf.stuck, rejectedLowQuality: rej.lowQuality, rejectedDark: rej.dark, rejectedJoints: rej.joints, facing,
      });
      // a plain framing hint is not shown right after a rep was judged (the camera obviously sees the person); a real "cannot count" fix always is
      const line = dec.reason === 'hint' && now - lastJudgedAt.current < JUDGED_QUIET_MS ? null : dec.line;
      // "Start your reps" (once, only when nothing else is wrong with the camera)
      if (!goAtRef.current) goAtRef.current = now;
      const startLine = startRepsEngine.tick({
        now, goAt: goAtRef.current,
        repSinceGo: lastCountAtRef.current >= goAtRef.current || lastJudgedAt.current >= goAtRef.current,
        trying: m.trying, personHere: !noPersonNow && streamHealthy,
      });
      const shown = line ?? startLine;
      // THE GUIDE AND THE NUMBER AGREE: a camera-problem line on screen caps the number (it falls toward it at the smoothing speed)
      const guideShowsProblem = !!line && dec.reason !== 'none';
      confidenceRef.current = capForGuide(conf.value, guideShowsProblem); if (guideShowsProblem && line === GUIDE_LINES.fullBody) confidenceRef.current = Math.min(confidenceRef.current, 35);   // the legs are out of view: the number drops under the line
      guideProblemRef.current = guideShowsProblem;
      if (guideShowsProblem !== guideProblemLogged.current) { guideProblemLogged.current = guideShowsProblem; console.log(guideShowsProblem ? '[CONFIDENCE] the Guide says "' + line + '" so the number is capped at ' + GUIDE_PROBLEM_CAP + ' (it falls with the line)' : '[CONFIDENCE] the Guide line is gone: the number is free again'); }
      setGuideTrack(prev => (prev === shown ? prev : shown));
    }, 200);
    return () => clearInterval(id);
  }, [phase, repCounterOnly, exerciseType, isFloor, matchRef, confRef, guideEngine, startRepsEngine, counterRef]);

  // ROOT CAUSE of "pulling the drawer up does nothing": this was a plain
  // template string, recomputed fresh on every render — and this screen
  // re-renders roughly once a second (the debug-stats tick alone does it).
  // injectedJavaScriptBeforeContentLoaded is a WebView CONFIGURATION prop;
  // handing it a new string identity every render reconfigures/reloads the
  // underlying native WebView, which wipes the sheet's own open/closed JS
  // state and cancels its CSS transition before it can ever finish — so
  // any attempt to pull it open got silently undone within about a
  // second. exerciseType is fixed for this screen's whole lifetime (a
  // different exercise is a different screen instance entirely), so this
  // only needs to be computed once.
  const demoDrawerDataJs = useMemo(() => `window.__FORMPAL_DRAWER = ${JSON.stringify({
    name: EXERCISE_DEFINITIONS[exerciseType]?.displayName ?? exerciseType,
    cues: getDemoCues(exerciseType),
  })}; window.__formpalRenderDrawer && window.__formpalRenderDrawer(); true;` + NO_ZOOM_JS, [exerciseType]);

  // Animate the 90° turn in/out as tracking starts/stops (floor only).
  useEffect(() => {
    Animated.timing(floorRot, {
      toValue: (isFloor && (isTracking || isStopping)) ? 1 : 0,
      duration: 420,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isFloor, isTracking, isStopping, floorRot]);
  const floorSpin = floorRot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-90deg'] });
  const isPushupFamily = ['pushup','kneePushup','inclinePushup','widePushup','diamondPushup','declinePushup'].includes(exerciseType);
  // Raise family also gets the live numeric readout — needed to read arms-down
  // vs arms-up directly on-screen while calibrating real thresholds, same as
  // push-up used it for elbow angle during its own calibration.
  const isRaiseFamily = ['lateralRaise', 'frontRaise'].includes(exerciseType);
  // Tricep family too — added to investigate the zero-rep-count report: this
  // makes the live metric vs enter/exit/rom thresholds visible on-screen while
  // actually doing reps, not just in the post-session log.
  const isTricepFamily = ['tricepPushdown', 'overheadTricepExtension', 'skullcrusher'].includes(exerciseType);
  const showPushupMetric = (isPushupFamily || isRaiseFamily || isTricepFamily) && isTracking && liveMetric != null && !isWorkoutHud;
  const liveMetricLabel = isPushupFamily ? 'ELBOW ANGLE' : isTricepFamily ? 'FOREARM ANGLE' : 'ARM ANGLE';

  // First time on THIS exercise (repCounter-only ones only) — show the
  // explainer before the camera. repCounterIntroSeen stays null for one
  // frame while AsyncStorage is checked; render nothing rather than a flash
  // of the camera UI underneath.
  if (repCounterIntroSeen !== true) {
    if (repCounterIntroSeen === null) return <View style={[s.root, { backgroundColor: '#ffffff' }]} />;
    return (
      <RepCounterIntro
        topInset={insets.top}
        bottomInset={insets.bottom}
        onContinue={dismissRepCounterIntro}
      />
    );
  }

  return (
    <View style={s.root}>
      <ATHLTCameraView style={StyleSheet.absoluteFill} />
      {/* Front-camera flash = a ring light: a soft even white glow around the whole screen edge (lights the face, never covers the body or the framing guide) */}
      {flashActive && <RingLight />}

      {/* Accent flash on rep */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.accent, opacity: Animated.multiply(flashAnim, 0.15) }]}
      />

      {/* Rep feedback badge */}
      {feedback && (
        <RepFeedback
          area={hud.orb}
          good={feedback.good} reason={feedback.reason} seq={feedback.seq}
          // (2026-12-16) only clear THIS result: when the next rep's result arrives just as the old badge ends, the old badge's end used to clear the new one before it showed
          onComplete={() => { const mine = feedback.seq; setFeedback((f) => (f && f.seq === mine ? null : f)); }}
          goodColor={theme.orbGood} badColor={theme.orbBad}
          spin={isFloor ? floorSpin : undefined}
        />
      )}

      {/* Positioning-guide box. Border goes green the instant SETUP's joint
          check passes, then stays up through the set. During SETUP the
          instruction panel is centred INSIDE the box so it never crosses the
          border. The rep counter is its own element up top (below). */}
      {(phase === 'setup' || phase === 'starting' || phase === 'setup-done' || phase === 'tracking') && (
        <PositioningGuide
          ready={setupAllVisible || phase === 'setup-done' || phase === 'tracking'}
          layout={hud}
          calm={phase === 'tracking'}
          gone={phase === 'tracking'}
        >
          {/* (the Guide line while setting up is in the centre pill now: TrackingMeter below) */}
        </PositioningGuide>
      )}

      {/* Rep counter — fixed near the top, same Liquid Glass frame as the box.
          Workout-flow sessions get the new HUD (giant set-relative counter +
          segment progress + Reps/Next pill, all off real reps/targetReps/
          targetSets — see isWorkoutHud's own comment); everything else
          (solo form-check) keeps the existing counter untouched. */}
      {showRepCounter && !isWorkoutHud && (
        <RepCounter reps={reps} goodReps={goodReps} target={getExerciseDef(exerciseType)?.defaultReps ?? 10} repCounterOnly={repCounterOnly} theme={theme} spin={isFloor ? floorSpin : undefined} layout={hud} />
      )}
      {hudActive && (
        <WorkoutHud
          repsIntoSet={repsIntoSet}
          targetReps={targetReps!}
          completedSets={completedSets}
          targetSets={targetSets!}
          elapsedSec={elapsedSec}
          layout={hud}
        />
      )}

      {/* Ready → tracking */}
      {phase === 'setup-done' && (
        <View style={[s.setupDoneOverlay, { justifyContent: 'flex-start', paddingTop: hud.pill.top }]} pointerEvents="none">
          {/* the original Ready card (big green check, green text), restored on Ari's request 2026-11-13 */}
          <GlassPanel radius={999} style={s.setupSuccessCard}>
            <View style={s.setupSuccessInner}>
              <SymbolView name="checkmark.circle.fill" size={40} tintColor={C.good} type="monochrome" style={{ width: 40, height: 40 }} />
              <Text style={s.setupSuccessText}>Ready. Go!</Text>
            </View>
          </GlassPanel>
        </View>
      )}

      {/* Top bar — real Liquid Glass now (same component/pattern as
          onboarding's back button, components/LiquidGlass.tsx), not
          GlassButton's flat rgba(20,21,26,0.88) fill standing in for it.
          Renders the actual system glass material on a build that has
          @callstack/liquid-glass linked; falls back to a plain translucent
          dark surface (still lighter/more honest than GlassButton's flat
          fill) everywhere else — see LiquidGlass.tsx's own header comment. */}
      <TopBar
        topPad={hud.buttons.top}
        tracking={phase === 'tracking'}
        title={phase === 'tracking' || phase === 'setup' || phase === 'setup-done' || phase === 'starting' ? '' : (EXERCISE_DEFINITIONS[exerciseType]?.displayName ?? exerciseType)}
        onBack={() => { void handleBack(); }}
        audioEnabled={audioEnabled} onMute={handleToggleMute}
        flashActive={flashActive} onFlash={handleFlash}
        onFlip={handleFlip}
      />

      {/* Tracking meter — explicit ask: a big, live 0-100 number showing
          how confident the camera is that it can see/track the user,
          visible in solo form-check (where this was specifically asked
          for) same as in-workout. See cameraLockTarget's own comment for
          what it's built from. */}
      <TrackingMeter
        target={cameraLockTarget}
        show={stopButtonActive && phase !== 'setup-done'}
        layout={hud}
        guideText={pillGuide}
        spin={isFloor ? floorSpin : undefined}
        onHighChange={setMeterHigh}
        counter={counterRef}
        counterActive={isTracking}
        flags={{ diag: !!repDiag, cue: !!(stats?.trackingCue || stats?.outOfPlaneCue) }}
        confidence={confidenceRef}
        guideProblem={guideProblemRef}
      />

      {/* Error */}
      {error && (
        <View style={s.errorCard}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      )}

      {/* Rep counter now lives INSIDE the positioning box (see PositioningGuide
          children above) — no separate floating panel. */}

      {/* Live metric readout — push-up elbow angle, or raise-family arm angle */}
      {showPushupMetric && (
        <View style={s.metricReadout} pointerEvents="none">
          <Text style={s.metricLabel}>{liveMetricLabel}</Text>
          <Text style={[s.metricValue, liveMetric!.state === 'down' && s.metricValueDown]}>
            {liveMetric!.value.toFixed(1)}°
          </Text>
          <Text style={[s.metricState, liveMetric!.state === 'down' && s.metricStateDown]}>
            {liveMetric!.state === 'down' ? '▼  IN REP' : liveMetric!.state === 'up' ? '▲  AT TOP' : '·  WAITING'}
          </Text>
          <Text style={s.metricThresh}>
            {'enter<'}{Math.round(liveMetric!.enter)}°{'  exit>'}{Math.round(liveMetric!.exit)}°
          </Text>
          <Text style={s.metricThresh}>good rom {'≤'} {Math.round(liveMetric!.rom)}°</Text>
        </View>
      )}

      {/* Live planarity hint — gated off workout-flow sessions, same as the
          trackingCueHint right below it. This one was missing that gate
          (trackingCueHint already had it), which is exactly how a live
          pose-correction overlay kept leaking into the workout HUD. */}
      {/* (the separate planarity hint is gone: the Guide says "Stand sideways to the phone" / "Face the phone" instead) */}
      {/* THE GUIDE while tracking: setup lines only (where to stand, where the phone goes, light), picked from WHY the camera cannot count
          (lib/guideCoach.ts). Never form words: those are the Coach's, on the check / X. */}
      {/* the Guide and a Coach verdict are NEVER on screen together (Ari 2026-11-15): while a check / X shows, the Guide is hidden */}
      {/* (the tracking Guide line is in the centre pill too) */}

      {/* Debug stats panel removed from the default view to match
          in-workout's clean look (it was solo-only before). stats itself
          still updates live regardless — if a future session needs the
          on-screen person/ready/knee/back/phase/frames readout back for
          exercise-threshold calibration (see CLAUDE.md's exercise-
          definition process), it's a quick re-add, not a rebuild. */}

      {/* Bottom controls — same circular morphing stop button in both solo
          form-check and in-workout now (used to be a separate pill-shaped
          GlassButton here). The debug stats panel + "Share logs" link that
          used to always show during solo tracking are no longer rendered by
          default either, to match in-workout's clean look — the underlying
          stats/shareLiveLog data collection is untouched, just not surfaced
          here; re-add the JSX below if a threshold-tuning session needs it
          back (see CLAUDE.md's exercise-definition process). */}
      {(phase === 'starting' || isStopping) && (
        <View style={[s.bottomBar, { paddingBottom: HUD_STOP_BOTTOM }]} pointerEvents="none">
          {phase === 'starting' && <Text style={s.hint}>Starting camera…</Text>}
          {isStopping          && <Text style={s.hint}>Saving session…</Text>}
        </View>
      )}
      {stopButtonActive && (
        // (2026-12-19) the demo video is a small "Demo" pill now (it was a full-width bar along the bottom): left end of the rep count row, Finish is at the right end
        <View style={{ position: 'absolute', left: hud.stop.right, bottom: hud.stop.bottom }} testID="demo-pill">
          <LiquidGlassButton
            onPress={() => { hapticSelect(); setDemoOpenBoth(true); }}
            radius={hud.stop.height / 2}
            colorScheme="dark"
            fallbackColor="rgba(40,41,48,0.55)"
            style={{ width: hud.stop.width, height: hud.stop.height, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }}
          >
            <SymbolView name="play.fill" size={11} tintColor="#FFFFFF" type="monochrome" style={{ width: 11, height: 11, marginRight: 5 }} />
            <Text style={s.finishTxt}>Demo</Text>
          </LiquidGlassButton>
        </View>
      )}
      {isTracking && (
        // FINISH (Ari 2026-11-16 evening: the record button is gone). A small Liquid Glass pill on the rep count's row at the right edge: it never
        // covers the count (centred), the brackets or the demo drawer's peek. Only there while tracking, because only then does it do anything.
        <View style={{ position: 'absolute', right: hud.stop.right, bottom: hud.stop.bottom }}>
          <LiquidGlassButton
            onPress={() => { hapticMain(); void handleStop(); }}
            radius={hud.stop.height / 2}
            colorScheme="dark"
            fallbackColor="rgba(40,41,48,0.55)"
            style={{ width: hud.stop.width, height: hud.stop.height, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={s.finishTxt}>Finish</Text>
          </LiquidGlassButton>
        </View>
      )}

      {/* ── "Watch the demo again" — available any time stopButtonActive is
          true (solo form-check included now, not just workout-flow — see
          stopButtonActive's own comment). The exact instepdrawer.html
          artboard, not a native rebuild of it — same
          reasoning as the demo step (see DEMO_STEP_HTML's own comment in
          workout/run.tsx). Sized to exactly the sheet's own footprint
          (DRAWER_HEIGHT) and positioned by animating THIS container's
          translateY, not a transform living inside the WebView's CSS — see
          drawerY's own comment for why. Because the WebView is only ever
          as tall as the sheet, the real camera view above it is never
          covered by anything, transparency tricks included — there's
          nothing to get wrong there. See demoOpen's own comment above for
          the pause behavior while it's open. ─────────────────────────── */}
      {/* Dims the camera feed + HUD behind the drawer as it opens — reps
          already don't count while it's open (see demoOpen's comment), but
          nothing on screen actually SHOWED that: the camera feed kept
          looking fully live underneath, so it wasn't visually obvious
          nothing was being missed. Tied directly to drawerY (same native-
          driven value the drawer itself animates/drags on), not a second
          separate animation, so it can't drift out of sync with the
          drawer's own position — fully dim exactly when fully open, fully
          clear exactly when closed, live during the drag too. */}
      {stopButtonActive && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: '#48484A', opacity: drawerY.interpolate({ inputRange: [0, DRAWER_PEEK_Y], outputRange: [0.6, 0] }) },
          ]}
        />
      )}
      {phase !== 'review' && (
        <Animated.View
          style={{
            position: 'absolute', left: 0, right: 0, bottom: 0, height: DRAWER_HEIGHT,
            borderRadius: 30, overflow: 'hidden', backgroundColor: '#111114',
            transform: [{ translateY: drawerY }],
          }}
        >
          {/* (2026-12-19) no peek strip: the drawer is fully off-screen when closed (the "Demo" pill opens it) */}
          <WebView
            ref={demoDrawerRef}
            source={IN_STEP_DRAWER_HTML}
            originWhitelist={['*']}
            style={{ flex: 1, backgroundColor: '#111114', opacity: drawerReady ? 1 : 0 }}
            onLoadEnd={() => { if (!drawerReady) { setDrawerReady(true); console.log('[DRAWER] demo page loaded ' + (Date.now() - screenOpenedAt.current) + ' ms after the screen opened (the strip was drawn natively from the first frame)'); } }}
            injectedJavaScriptBeforeContentLoaded={demoDrawerDataJs}
            onMessage={(e) => {
              const m = e.nativeEvent.data;
              if (m === 'drawerToggle') setDemoOpenBoth(!demoOpenRef.current);
              else if (m === 'drawerClose') setDemoOpenBoth(false);
            }}
            allowFileAccess
            allowFileAccessFromFileURLs
            allowUniversalAccessFromFileURLs
            javaScriptEnabled
            domStorageEnabled
            bounces={false}
            overScrollMode="never"
            // This file is still under active, frequent editing — without
            // this, the WebView can keep serving an old cached response
            // after a reload, which looks exactly like "nothing changed"
            // even though the file on disk did. (A changed design file is a new asset URL with a new hash, so the cache cannot serve an old one.)
            cacheEnabled
          />
          {/* The actual drag target — see drawerPanResponder's own comment. */}
          <View
            style={{ position: 'absolute', left: 0, right: 0, top: 0, height: DRAWER_HANDLE_H }}
            {...drawerPanResponder.panHandlers}
          />
        </Animated.View>
      )}

      {/* ── Post-session debug log review (phase === 'review') ──────────────── */}
      {/* Full-screen overlay, shown after Stop when DEBUG_LOG_ENABLED and log is non-empty. */}
      {/* The user can scroll through the entire session log, then tap Done to go to recap. */}
      {phase === 'review' && (
        <SessionLogReview
          log={sessionLogRef.current}
          reps={reps}
          goodReps={goodReps}
          exerciseType={exerciseType}
          insetTop={insets.top}
          insetBottom={insets.bottom}
          onDone={handleReviewDone}
        />
      )}
    </View>
  );
}

// ─── Session log review component ─────────────────────────────────────────────
//
// Shown after a set ends (phase === 'review'). Displays the full in-memory
// session log, grouped with [REP #N] lines highlighted so the user can scroll
// through at their own pace and see exactly what happened on each rep.
// The Share button exports the full log as text (readable on a computer).

function SessionLogReview({
  log, reps, goodReps, exerciseType, insetTop, insetBottom, onDone,
}: {
  log: string[];
  reps: number;
  goodReps: number;
  exerciseType: string;
  insetTop: number;
  insetBottom: number;
  onDone: () => void;
}) {
  const scrollRef = useRef<ScrollView | null>(null);
  const repSummaries = parseRepSummaries(log);

  const shareLog = () => {
    const header = [
      '=== ATHLT Session Debug Log ===',
      `Exercise: ${exerciseType}`,
      `Date: ${new Date().toLocaleDateString()}`,
      `Reps: ${reps} total / ${goodReps} good`,
      '================================',
      '',
    ].join('\n');
    Share.share({ message: header + log.join('\n') });
  };

  return (
    <View style={[r.overlay, { paddingTop: insetTop, paddingBottom: insetBottom }]}>
      {/* Header */}
      <View style={r.header}>
        <View style={{ flex: 1 }}>
          <Text style={r.headerTitle}>SESSION LOG</Text>
          <Text style={r.headerSub}>{reps} reps · {goodReps} good · {log.length} lines</Text>
        </View>
        <Pressable style={r.shareBtn} onPress={() => { hapticSelect(); shareLog(); }}>
          <Text style={r.shareBtnTxt}>Share</Text>
        </Pressable>
        <Pressable style={r.doneBtn} onPress={() => { hapticMain(); onDone(); }}>
          <Text style={r.doneBtnTxt}>Done</Text>
        </Pressable>
      </View>

      {/* Rep summary chips — one per [REP #N] found in the log */}
      {repSummaries.length > 0 && (
        <View style={r.repRow}>
          {repSummaries.map(rep => (
            <View key={rep.num} style={[r.repChip, rep.good ? r.repChipGood : r.repChipBad]}>
              <Text style={[r.repChipNum, rep.good ? r.repChipNumGood : r.repChipNumBad]}>
                #{rep.num} {rep.good ? '✓' : '✗'}
              </Text>
              <Text style={r.repChipPeak}>peak {rep.peak}</Text>
              {rep.cue ? <Text style={r.repChipCue} numberOfLines={1}>{rep.cue}</Text> : null}
            </View>
          ))}
        </View>
      )}

      {/* Divider */}
      <View style={r.divider} />

      {/* Full log — each line styled by type */}
      <ScrollView ref={scrollRef} style={r.scroll} contentContainerStyle={r.scrollContent}>
        {log.map((line, i) => {
          const type = logLineType(line);
          if (type === 'rep-good' || type === 'rep-bad') {
            return (
              <View key={i} style={r.repBlock}>
                <View style={r.repBlockDivider} />
                <Text style={type === 'rep-good' ? r.lineRepGood : r.lineRepBad}>{line}</Text>
              </View>
            );
          }
          return (
            <Text key={i} style={logLineStyle(type)}>{line}</Text>
          );
        })}
        {log.length === 0 && (
          <Text style={r.emptyTxt}>No log lines captured.</Text>
        )}
      </ScrollView>
    </View>
  );
}

function logLineType(line: string): 'rep-good' | 'rep-bad' | 'metric' | 'gate' | 'univ' | 'dim' | 'normal' {
  // [REP] #N ... cue=GOOD  →  rep-good
  // [REP] #N ... cue=OTHER →  rep-bad
  // [REP] rejected ...      →  rep-bad
  if (line.startsWith('[REP]')) return line.includes('cue=GOOD') ? 'rep-good' : 'rep-bad';
  if (line.startsWith('[METRIC]')) return 'metric';
  if (line.startsWith('[GATE]'))   return 'gate';
  if (line.startsWith('[UNIV') || line.startsWith('[STD') || line.startsWith('[COMPARE') ||
      line.startsWith('[DEF') || line.startsWith('[CALIB')) return 'dim';
  return 'normal';
}

function logLineStyle(type: ReturnType<typeof logLineType>) {
  switch (type) {
    case 'metric':  return r.lineMetric;
    case 'gate':    return r.lineGate;
    case 'dim':     return r.lineDim;
    default:        return r.lineNormal;
  }
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root:       { flex: 1, backgroundColor: '#000' },
  topBar:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  finishTxt:  { fontSize: 16, lineHeight: 20, fontWeight: '600', color: '#FFFFFF' },
  topBtn:     { width: HUD_BTN, height: HUD_BTN, alignItems: 'center', justifyContent: 'center' },
  // the centre pill (Ari's design): Guide line on top, info icon + % + bar under it. SF Pro (the system font).
  pillInner:  { alignItems: 'center', paddingHorizontal: 18, paddingVertical: 11, gap: 6 },
  pillGuideRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'stretch' },
  pillStars:  { width: 22, height: 22 },
  pillGuide:  { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '400', color: '#FFFFFF', textAlign: 'center', letterSpacing: -0.2 },
  pillRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pillPct:    { fontSize: 13, lineHeight: 16, fontWeight: '500', color: 'rgba(255,255,255,0.7)', fontVariant: ['tabular-nums'], minWidth: 36 },
  pillTrack:  { width: 96, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  pillFill:   { height: 4, borderRadius: 2 },
  pillInfo:   { fontSize: 14, lineHeight: 19, color: 'rgba(255,255,255,0.92)', paddingHorizontal: 18, paddingVertical: 12, textAlign: 'center' },
  title:      { flex: 1, textAlign: 'center', marginHorizontal: 10, fontFamily: F.bold, fontSize: 15, color: C.text, letterSpacing: 0.2 },
  cameraLockWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  meterPill:  { alignSelf: 'center' },
  meterInner: { alignItems: 'center', paddingHorizontal: 22, paddingVertical: 10 },
  meterRow:   { flexDirection: 'row', alignItems: 'center', gap: 14 },
  meterTrack: { width: 110, height: 9, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  meterFill:  { height: 9, borderRadius: 5 },
  meterLabel: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, lineHeight: 21, color: '#FFFFFF', letterSpacing: 0.2, marginBottom: 6, textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  meterNum:   { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 38, lineHeight: 44, color: '#fff', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  meterPct:   { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 20, color: 'rgba(255,255,255,0.75)' },
  errorCard:  { position: 'absolute', left: 24, right: 24, top: '38%', backgroundColor: C.glass, borderRadius: 16, padding: 24, borderWidth: 1, borderColor: C.border },
  errorText:  { color: C.warn, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  // No card any more — just text + shadow for legibility over the camera
  // feed (explicit "no background, just the text" request; the BlurView
  // card these used to sit in, and before that GlassPanel, both read as a
  // bordered frosted box, which is the "ugly"/"liquid glass" look asked to
  // be removed — kept everywhere else it was already working, e.g. the
  // setup/ready panels). The trailing sparkle is a nested Image, not a
  // separately positioned icon — Text's inline layout (Image is a valid
  // inline child, same as Text) is what lets it sit right after the real
  // last word, including when the cue wraps to a second line.
  outOfPlaneHint:  { position: 'absolute', top: '43%', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 26 },
  // Explicit small size + a raised baseline. A unicode "✦" glyph was tried
  // here first — it inherited the surrounding cue text's own much bigger
  // font size (the "one big star, wrong shape, same size as the word" bug)
  // and wasn't the real two-star MyPal mark anyway. SPARKLE_DUO is the
  // exact icon, rasterized from the same path used elsewhere in the app.
  // top offset seems to hit a real ceiling somewhere around -30 to -60 (no
  // visible change reported between those two) — likely iOS clipping/
  // capping how far an inline image can rise out of its own text line, not
  // a units mistake. Backed off into the range that WAS visibly moving it
  // each time, and leaned on size instead for the "move it up/make it
  // prominent" ask, since that axis isn't capped the same way.
  cueSparkleImg: { width: 18, height: 18, top: -40, marginLeft: -18 },
  outOfPlaneText:  {
    fontFamily: 'PlusJakartaSans_700Bold', fontSize: 20, color: C.warn, letterSpacing: 0.1, textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10,
  },
  // Calmer than the planarity hint — softer colour, lower on screen, out of
  // the way of the rep counter. Guidance, not an alarm.
  trackingCueHint: { position: 'absolute', top: '46%', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 26 },
  // Contained glass pill now — explicit complaint: bare floating drop-
  // shadowed text "doesn't feel clean at all." Same GlassPanel surface the
  // setup-success "Ready. Go!" card already uses.
  // Content-sized (like it always was) with a minimum width. A fixed '88%' width + flex:1 text collapsed to ZERO width inside the setup panel
  // (its parent has no width of its own), which is how the setup Guide showed only the stars (Ari's phone test, 2026-11-13).
  trackingCueCard:  { alignSelf: 'center', maxWidth: 340, minWidth: 230 },
  trackingCueInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 26, paddingVertical: 16 },
  trackingCueIcon:  { width: 22, height: 22 },
  // Messages are now short, framing-only instructions (see
  // lib/repDiagnostics.ts — "Move back", "Hold still", etc.), so a bigger
  // size reads fine inside the pill without overflowing — explicit ask:
  // "the cues need to be a bit bigger".
  trackingCueText: {
    fontFamily: 'PlusJakartaSans_700Bold', fontSize: 24, lineHeight: 28,
    color: '#fff', letterSpacing: 0.1, flexShrink: 1, textAlign: 'center',
  },

  // Rep count — bare, no frame; own shadow for legibility over the camera.
  // Bottom-anchored right above the stop button now (HUD_COUNTER_BOTTOM is
  // the same constant WorkoutHud's own counter uses), was pinned near the
  // top before.
  repBlock:  { position: 'absolute', bottom: HUD_COUNTER_BOTTOM, left: 0, right: 0, alignItems: 'center' },
  repCounterTag: {
    fontFamily: F.bold, fontSize: 11, color: 'rgba(255,255,255,0.62)', letterSpacing: 1.4,
    marginTop: 4,
    textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10,
  },
  bottomBar:  { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', paddingTop: 12, paddingHorizontal: 24, gap: 12 },
  hint:       { color: C.muted, fontSize: 13 },

  // ── Live push-up metric readout ───────────────────────────────────────────
  metricReadout: {
    position: 'absolute', bottom: 160, left: 16,
    backgroundColor: 'rgba(0,0,0,0.86)', borderRadius: 18,
    paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', minWidth: 148, gap: 3,
  },
  metricLabel:     { fontSize: 8, fontWeight: '700', color: C.dim, letterSpacing: 1.2, marginBottom: 2 },
  metricValue:     { fontFamily: 'Menlo', fontSize: 36, fontWeight: '700', color: C.text, lineHeight: 40 },
  metricValueDown: { color: C.good },
  metricState:     { fontSize: 12, fontWeight: '600', color: C.muted, marginTop: 4 },
  metricStateDown: { color: C.good },
  metricThresh:    { fontFamily: 'Menlo', fontSize: 8, color: C.dim, marginTop: 2 },

  // ── Setup instruction — ONE line, centred inside the guide box (see
  // PositioningGuide children) so it never crosses the box border. No card
  // background (same "just the text" treatment as the live tracking cues).
  setupPanel: { alignSelf: 'center', maxWidth: 340, marginHorizontal: 12, paddingHorizontal: 24 },
  // Plus Jakarta Sans (the font onboarding uses) — kept bold + smaller to
  // match the live tracking cue's own text now that neither sits on a card.
  setupBig: {
    fontFamily: 'PlusJakartaSans_700Bold', fontSize: 24, lineHeight: 30, letterSpacing: -0.3,
    color: '#fff', textAlign: 'center',
  },

  setupDoneOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center' },

  // ── "Ready — go!" pill ───────────────────────────────────────────────────
  setupSuccessCard:  { alignSelf: 'center' },
  setupSuccessInner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 30, paddingVertical: 18 },
  setupSuccessText:  { fontFamily: F.extra, fontSize: 21, color: C.good },
});

const wh = StyleSheet.create({
  segRow: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', gap: 6, alignItems: 'center' },
  // overflow:hidden removed (was clipping segFill's corners to the track) —
  // the current-set dot needs to poke slightly above the track, which that
  // would have clipped too.
  segTrack: { flex: 1, height: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' },
  segFill:  { height: '100%', borderRadius: 999, backgroundColor: '#ffffff' },
  segDot: {
    position: 'absolute', top: -4, width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: '#ffffff',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.35, shadowRadius: 6, elevation: 3,
  },

  counterWrap: {
    position: 'absolute', left: 0, right: 0, alignItems: 'center',
    ...({ textShadow: '0 2px 24px rgba(0,0,0,0.35)' } as any),
  },
  counterRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  // RN can't use fontWeight to pick a custom font's weight — the per-weight
  // fontFamily name is the actual switch (see constants/theme.ts's own
  // header comment); omitting it left these on the bare system font.
  counterNum: {
    fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 96, lineHeight: 96, letterSpacing: -4, color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  counterTotal: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 26, letterSpacing: -0.6, color: 'rgba(255,255,255,0.8)' },

  pillRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  barWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  barInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  setGlow:  { shadowColor: '#FFFFFF', shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },   // done / current sets: white with a soft WHITE glow (no green, Ari 2026-11-22)
  setFill:  { position: 'absolute', top: 2, left: 2, right: 2, bottom: 2, borderRadius: 3 },
  setFillOn:  { backgroundColor: '#FFFFFF' },                      // pure white: done and current sets
  setFillOff: { backgroundColor: 'rgba(255,255,255,0.22)' },       // the same white, dimmed: upcoming sets
  seg:      { flex: 1, height: 18, borderRadius: 9 },
  timerRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  timerTxt: { fontSize: 13.5, lineHeight: 17, fontWeight: '500', color: 'rgba(255,255,255,0.85)', fontVariant: ['tabular-nums'] },
  // the rep count at the bottom centre (Ari's design): the number large and bold, "/ 10" smaller and grey
  countWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  countRow:  { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  countNum:  { fontSize: 92, lineHeight: 92, fontWeight: '700', color: '#FFFFFF', letterSpacing: -2, fontVariant: ['tabular-nums'], ...({ textShadow: '0 2px 18px rgba(0,0,0,0.45)' } as any) },
  countTotal:{ fontSize: 26, lineHeight: 30, fontWeight: '500', color: 'rgba(255,255,255,0.55)' },
  countTag:  { position: 'absolute', top: -14, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.62)', letterSpacing: 1.4 },

  // ── Scorecard — matches assets/app screens/inworkout.html's real markup
  // (px values, colors, radii) directly, not a recreation from memory. ──────
  // Plain flex column — centers the pill and the tab below it by ordinary
  // alignItems, not by computing an overlap offset.
  scoreWrap: { alignItems: 'center' },
  // A border read as a drawn line, not what was actually asked for —
  // "more white stuff around it" meant more PADDING (a rounder, bubblier
  // pill with more breathing room around the text), not a stroke. Reverted
  // the border; paddingVertical bumped up instead (was 5).
  // the scorecard is real Liquid Glass now (HudGlass), so it has no fill of its own and its text is white
  scorePill: { alignSelf: 'center' },
  scoreSetTxt:  { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: '#ffffff', letterSpacing: -0.2 },
  scoreNextTxt: { fontFamily: 'PlusJakartaSans_500Medium', fontSize: 15.5, color: 'rgba(255,255,255,0.86)', letterSpacing: -0.2 },
  // The hanging timer tab — square top corners (butts against the pill
  // above it), rounded bottom corners. ScoreNotch patches the two top
  // corners into a smooth concave curve. marginTop:-1 pulls it up flush
  // against the pill, matching the real file's own -1px overlap — a plain
  // flex child now, not position:'absolute' (see the JSX's own comment for
  // why that was the actual bug).
  scoreTab: {
    width: 104, height: 41, marginTop: -1,
    backgroundColor: '#f2f2f5', borderBottomLeftRadius: 22, borderBottomRightRadius: 22,
    paddingTop: 1, paddingHorizontal: 5, paddingBottom: 5,
  },
  scoreNotch: { position: 'absolute', top: 1, width: 16, height: 16 },
  scoreTimeChip: {
    height: '100%', backgroundColor: '#ffffff', borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 5,
    elevation: 3,
  },
  // Design calls for weight 800; this app only has Plus Jakarta Sans up to
  // 700Bold loaded (see app/_layout.tsx's useFonts list) — 700 is the
  // closest real weight rather than naming one that isn't actually loaded.
  scoreTimeTxt: {
    fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16, color: '#ffffff', letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },

  // White ring + an inner shape that morphs between a circle (idle) and a
  // rounded square (recording) — see recordMorph's own comment. Black
  // ('#1c1c20') throughout, not red or blue or white, per earlier explicit
  // request. 74/#1c1c20/border 6 matches the real design file + the bolder
  // ring from the reference screenshot. Press-scale spring (stopScale)
  // still gives the whole button a real tactile press.
  stopCircle: {
    width: 60, height: 60, borderRadius: 30, borderWidth: 5, borderColor: '#ffffff',
    alignItems: 'center', justifyContent: 'center',
  },
  // borderRadius intentionally omitted — recordMorph animates it inline.
  stopCircleInner: { width: 24, height: 24, backgroundColor: '#1c1c20' },
});

// ─── Session log review styles ─────────────────────────────────────────────────
const r = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#080909',
    flexDirection: 'column',
  },

  // Header row: title + share + done
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  headerTitle: { fontSize: 12, fontWeight: '700', color: C.text, letterSpacing: 0.8 },
  headerSub:   { fontSize: 11, color: C.muted, marginTop: 1 },
  shareBtn: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8,
    backgroundColor: 'rgba(103,206,255,0.12)', borderWidth: 1,
    borderColor: 'rgba(103,206,255,0.28)',
  },
  shareBtnTxt: { fontSize: 13, fontWeight: '600', color: '#67CEFF' },
  doneBtn: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8,
    backgroundColor: 'rgba(74,222,128,0.12)', borderWidth: 1,
    borderColor: 'rgba(74,222,128,0.30)',
  },
  doneBtnTxt: { fontSize: 13, fontWeight: '600', color: C.good },

  // Rep summary chips
  repRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  repChip: {
    borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7,
    borderWidth: 1, minWidth: 72,
  },
  repChipGood:    { backgroundColor: 'rgba(74,222,128,0.08)', borderColor: 'rgba(74,222,128,0.25)' },
  repChipBad:     { backgroundColor: 'rgba(251,146,60,0.08)', borderColor: 'rgba(251,146,60,0.28)' },
  repChipNum:     { fontSize: 12, fontWeight: '700' },
  repChipNumGood: { color: C.good },
  repChipNumBad:  { color: C.warn },
  repChipPeak:    { fontFamily: 'Menlo', fontSize: 9, color: C.muted, marginTop: 2 },
  repChipCue:     { fontSize: 8.5, color: C.dim, marginTop: 1 },

  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)' },

  // Full log scroll
  scroll:        { flex: 1 },
  scrollContent: { paddingHorizontal: 12, paddingVertical: 10, gap: 1 },
  emptyTxt:      { fontSize: 12, color: C.dim, textAlign: 'center', marginTop: 40 },

  // Per-line styles
  // [REP #N] lines get a visual separator + prominent text
  repBlock:        { marginTop: 10, marginBottom: 2 },
  repBlockDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.10)', marginBottom: 5 },
  lineRepGood: {
    fontFamily: 'Menlo', fontSize: 10, fontWeight: '700',
    color: C.good, lineHeight: 15,
  },
  lineRepBad: {
    fontFamily: 'Menlo', fontSize: 10, fontWeight: '700',
    color: C.warn, lineHeight: 15,
  },
  // [METRIC] lines — the ones the user most wants to read
  lineMetric: {
    fontFamily: 'Menlo', fontSize: 9, color: '#C8C8CC', lineHeight: 14,
  },
  // [GATE] lines — useful but noisy; dim them
  lineGate: {
    fontFamily: 'Menlo', fontSize: 8, color: C.dim, lineHeight: 13,
  },
  // [UNIV] / [STD] / [DEF] / [CALIB] / [COMPARE] — secondary info
  lineDim: {
    fontFamily: 'Menlo', fontSize: 8.5, color: '#4A4A52', lineHeight: 13,
  },
  // Everything else
  lineNormal: {
    fontFamily: 'Menlo', fontSize: 9, color: C.muted, lineHeight: 14,
  },
});

// For scripts/test-camera-calm.js: the pieces of the camera screen's heads-up display, so a test can draw them (the screen itself needs the camera).
export const __hudParts = { TopBar, WorkoutHud, TrackingMeter, PositioningGuide, RepCount, HudGlass };
