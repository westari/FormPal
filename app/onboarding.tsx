import React, { useState, useRef, useEffect, useMemo, useCallback, forwardRef, useImperativeHandle } from 'react';
import { CAMERA_TIPS_KEY, cameraTipsRoute } from '../lib/cameraTips';
import {
  View, Text, StyleSheet, TouchableOpacity, Platform, ScrollView,
  Animated, PanResponder, Image, TextInput, Pressable, Easing, KeyboardAvoidingView, Alert, Dimensions,
  unstable_batchedUpdates, Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { SymbolView } from 'expo-symbols';
import { Picker } from '@react-native-picker/picker';
import * as Haptics from '../lib/haptics';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { WebView } from 'react-native-webview';
import Svg, { Path as SvgPath, Text as SvgText, Circle as SvgCircle } from 'react-native-svg';
import { useRouter, router as appRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AppBackground from '../components/AppBackground';
import { LiquidGlassButton } from '../components/LiquidGlass';
import GlassBackButton from '../components/GlassBackButton';
import LiquidGlass from '../components/LiquidGlass';
import OnbBackButton from '../components/onboarding/OnbBackButton';
import RankWheelScreen, { SHIELD_SIZES } from '../components/onboarding/RankWheelScreen';
import SaveProgressScreen from '../components/onboarding/SaveProgressScreen';
import ConnectHealthScreen from '../components/onboarding/ConnectHealthScreen';
import TryForFreeScreen from '../components/onboarding/TryForFreeScreen';
import { PUSHUP_ICON, PULLUP_ICON, SQUAT_ICON } from '../assets/onboarding/onbIcons';
// (2026-12-19) the small answer icons and the rank shields are built into the app as data (constants/onbInline.generated.ts, made by scripts/make-inline-icons.js): showing them
// needs no network. In a development build every picture came from the dev server over Wi-Fi: the first question's icons took ~10 s, the rank shields came in late.
import { INLINE_ICONS as INL, INLINE_RANKS } from '../constants/onbInline.generated';
import { FONT, W, Col, Elev } from '../constants/theme';
import { computeGoalPlan, resolveGoal } from '../lib/onboardingGoals';
import { saveLocalAnswers, scheduleSnapshotPush, wasRestoredFromCloud } from '../lib/cloudSnapshot';
import { planProfileFromAnswers } from '../lib/planFromAnswers';
import { usePlanStore } from '../store/planStore';
import { hasGiftOfferBeenShown, markGiftOfferShown } from '../lib/giftOffer';
import { loadPlan } from '../lib/planStorage';
import { CUE_ORB_JS, CUE_ORB_CSS } from '../lib/cueOrb';
import { paywallExtrasJs } from '../lib/paywallExtras';
import { setTrialReminderPick, askTrialReminderPermission, scheduleTrialReminder } from '../lib/trialReminder';
import type { Plan as PlanT } from '../types/plan';
// BUG FOUND (device crash, confirmed via the real error overlay — "Cannot
// find native module 'ExpoCamera'", thrown from a top-level `import {
// Camera } from 'expo-camera'` that used to live here): expo-camera's own
// index.js does `export default requireNativeModule('ExpoCamera')` at
// IMPORT TIME, not lazily — so a plain static import crashes this whole
// file (not just the allowCamera screen) the instant it's evaluated on any
// binary that hasn't been rebuilt with the new native module linked yet
// (exactly what happens on a plain JS reload instead of a fresh EAS/dev-
// client build). Deferred to a guarded require() inside the one place that
// actually uses it (see the allowCamera appState block's onCustomMessage)
// so an unrebuilt binary can still run the rest of onboarding normally.

// Onboarding video clips — drop the real files in at these paths and flip
// the consts to require(...). null renders a plain black frame instead, so
// the flow is fully testable before the footage exists.
//   hero — the app catching a rep (green check / red x firing), first screen
//   demo — a single rep that doesn't count, shown before the math
const HERO_VIDEO: any = require('../assets/videos/demovid.mov');
const DEMO_VIDEO: any = null; // require('../assets/onboarding/demo.mp4')

export const ONBOARDING_KEY = 'formpal_onboarding_complete';

// ── Custom answer-choice icons ──────────────────────────────────────────────
// From assets/icons — only used where a concept actually matches an answer
// choice. A few questions (sex, days-count, duration, trainingLocation's
// "Home"/"Mix of both", several equipment-machine options) have no matching
// icon in this set and keep their SF Symbol. assets/icons/streak.webp has
// "30 streak" baked into the image itself (literal text pixels) — not
// reusable as a generic icon, left out entirely.
const ICON = {
  heart: INL['heart.webp'] ?? require('../assets/icons/heart.webp'), person: INL['person.webp'] ?? require('../assets/icons/person.webp'),
  muscle: INL['muscle.webp'] ?? require('../assets/icons/muscle.webp'), calm: INL['calm.webp'] ?? require('../assets/icons/calm.webp'),
  days: INL['days.webp'] ?? require('../assets/icons/days.webp'), run: INL['run.webp'] ?? require('../assets/icons/run.webp'),
  gym: INL['gym.webp'] ?? require('../assets/icons/gym.webp'), scale: INL['scale.webp'] ?? require('../assets/icons/scale.webp'),
  camera: INL['camera.webp'] ?? require('../assets/icons/camera.webp'), arm: INL['arm.webp'] ?? require('../assets/icons/arm.webp'),
  allGood: INL['allgood.webp'] ?? require('../assets/icons/allgood.webp'), hip: INL['hip.webp'] ?? require('../assets/icons/hip.webp'),
  wrist: INL['wrist.webp'] ?? require('../assets/icons/wrist.webp'), neck: INL['neck.webp'] ?? require('../assets/icons/neck.webp'),
  shoulder: INL['shoulder.webp'] ?? require('../assets/icons/shoulder.webp'), knee: INL['knee.webp'] ?? require('../assets/icons/knee.webp'),
  notSure: INL['notsure.webp'] ?? require('../assets/icons/notsure.webp'), fire: INL['fire.webp'] ?? require('../assets/icons/fire.webp'),
  scared: INL['scared.webp'] ?? require('../assets/icons/scared.webp'), noResults: INL['progressquestion.webp'] ?? require('../assets/icons/progressquestion.webp'),
  date: INL['date.webp'] ?? require('../assets/icons/date.webp'), good: INL['good.webp'] ?? require('../assets/icons/good.webp'),
  bodyweight: INL['bodyweight.webp'] ?? require('../assets/icons/bodyweight.webp'), bench: INL['bench.webp'] ?? require('../assets/icons/bench.webp'),
  pullupBar: INL['pullupbar.webp'] ?? require('../assets/icons/pullupbar.webp'), kettlebell: INL['kettlebell.webp'] ?? require('../assets/icons/kettlebell.webp'),
  bands: INL['bands.webp'] ?? require('../assets/icons/bands.webp'), dumbbell: INL['dumbell.webp'] ?? require('../assets/icons/dumbell.webp'),
  barbell: INL['barbellandplates.webp'] ?? require('../assets/icons/barbellandplates.webp'), expertGym: INL['gymexpert.webp'] ?? require('../assets/icons/gymexpert.webp'),
  intermediateGym: INL['gymintermediate.webp'] ?? require('../assets/icons/gymintermediate.webp'), someExpGym: INL['gymsomeexperience.webp'] ?? require('../assets/icons/gymsomeexperience.webp'),
  beginnerGym: INL['gymbeginner.webp'] ?? require('../assets/icons/gymbeginner.webp'), home: INL['home.webp'] ?? require('../assets/icons/home.webp'),
  female: INL['female.webp'] ?? require('../assets/icons/female.webp'), male: INL['male.webp'] ?? require('../assets/icons/male.webp'),
  mixOfBoth: INL['mixofboth.webp'] ?? require('../assets/icons/mixofboth.webp'), back: INL['back.webp'] ?? require('../assets/icons/back.webp'),
  squatMachine: INL['squatmachine.webp'] ?? require('../assets/icons/squatmachine.webp'), backMachine: INL['backmachine.webp'] ?? require('../assets/icons/backmachine.webp'),
  chestMachine: INL['chestmachine.webp'] ?? require('../assets/icons/chestmachine.webp'), legMachine: INL['legmachine.webp'] ?? require('../assets/icons/legmachine.webp'),
  cableMachine: INL['cablemachine.webp'] ?? require('../assets/icons/cablemachine.webp'),
  // trainDuration — one per option, ascending
  justStarting: INL['juststarting.webp'] ?? require('../assets/icons/juststarting.webp'), lessThan6mo: INL['6months.webp'] ?? require('../assets/icons/6months.webp'),
  sixTo12mo: INL['12months.webp'] ?? require('../assets/icons/12months.webp'), oneToTwoYr: INL['1year.webp'] ?? require('../assets/icons/1year.webp'),
  twoToFiveYr: INL['2years.webp'] ?? require('../assets/icons/2years.webp'), fiveToTenYr: INL['5years.webp'] ?? require('../assets/icons/5years.webp'),
  tenPlusYr: INL['10years.webp'] ?? require('../assets/icons/10years.webp'),
  // cardioTypes
  running: INL['running.webp'] ?? require('../assets/icons/running.webp'), cycling: INL['cycling.webp'] ?? require('../assets/icons/cycling.webp'),
  swimming: INL['swimming.webp'] ?? require('../assets/icons/swimming.webp'), rowing: INL['rowing.webp'] ?? require('../assets/icons/rowing.webp'),
  hiit: INL['hiit.webp'] ?? require('../assets/icons/hiit.webp'), walking: INL['walking.webp'] ?? require('../assets/icons/walking.webp'),
  sports: INL['sports.webp'] ?? require('../assets/icons/sports.webp'),
  // startReason + successVision
  moreMuscle: INL['moremuscle.webp'] ?? require('../assets/icons/moremuscle.webp'), trainProperly: INL['trainproperly.webp'] ?? require('../assets/icons/trainproperly.webp'),
  getStronger: INL['getstronger.webp'] ?? require('../assets/icons/getstronger.webp'), lookBetter: INL['lookbetter.webp'] ?? require('../assets/icons/lookbetter.webp'),
  seeingResults: INL['seeingreusults.webp'] ?? require('../assets/icons/seeingreusults.webp'), betterForm: INL['betterform.webp'] ?? require('../assets/icons/betterform.webp'),
  backOnTrack: INL['backontrack.webp'] ?? require('../assets/icons/backontrack.webp'), stayConsistentIcon: INL['stayconsistent.webp'] ?? require('../assets/icons/stayconsistent.webp'),
  shirtOff: INL['shirtoff.webp'] ?? require('../assets/icons/shirtoff.webp'), leanerIcon: INL['leaner.webp'] ?? require('../assets/icons/leaner.webp'),
  // days 1-7
  oneDay: INL['1day.webp'] ?? require('../assets/icons/1day.webp'), twoDays: INL['2days.webp'] ?? require('../assets/icons/2days.webp'),
  threeDays: INL['3days.webp'] ?? require('../assets/icons/3days.webp'), fourDays: INL['4days.webp'] ?? require('../assets/icons/4days.webp'),
  fiveDays: INL['5days.webp'] ?? require('../assets/icons/5days.webp'), sixDays: INL['6days.webp'] ?? require('../assets/icons/6days.webp'),
  sevenDays: INL['7days.webp'] ?? require('../assets/icons/7days.webp'),
  // duration
  fifteenMin: INL['15mins.webp'] ?? require('../assets/icons/15mins.webp'), thirtyMin: INL['30mins.webp'] ?? require('../assets/icons/30mins.webp'),
  fortyFiveMin: INL['45mins.webp'] ?? require('../assets/icons/45mins.webp'), sixtyMin: INL['60mins.webp'] ?? require('../assets/icons/60mins.webp'),
  seventyFiveMin: INL['75mins.webp'] ?? require('../assets/icons/75mins.webp'),
  // trainTime
  morning: INL['morning.webp'] ?? require('../assets/icons/morning.webp'), afternoon: INL['afternoon.webp'] ?? require('../assets/icons/afternoon.webp'),
  night: INL['night.webp'] ?? require('../assets/icons/night.webp'),
  // howHeard
  socialMedia: INL['socialmedia.webp'] ?? require('../assets/icons/socialmedia.webp'), shareLink: INL['sharelink.webp'] ?? require('../assets/icons/sharelink.webp'),
  appStore: INL['appstore.webp'] ?? require('../assets/icons/appstore.webp'), search: INL['search.webp'] ?? require('../assets/icons/search.webp'),
  other: INL['other.webp'] ?? require('../assets/icons/other.webp'),
  // followPlan / formConfidence
  yes: INL['yes.webp'] ?? require('../assets/icons/yes.webp'), no: INL['no.webp'] ?? require('../assets/icons/no.webp'),
  onAndOff: INL['onandoff.webp'] ?? require('../assets/icons/onandoff.webp'),
  // (Ari 2026-12-16) the main-goal icons: gain = up arrow, lose = down arrow, lose fat & build muscle = recomp (96 x 96 copies of his uparrow / downarrow / recomp.webp)
  goalUp: INL['uparrow-96.png'] ?? require('../assets/icons/uparrow-96.png'), goalDown: INL['downarrow-96.png'] ?? require('../assets/icons/downarrow-96.png'), goalRecomp: INL['recomp-96.png'] ?? require('../assets/icons/recomp-96.png'),
  // trainingLocation bubbles — transparent-bg variants for the gradient art
  // (Ari 2026-11-28: these came in 5 s late) the originals are 1024 x 1024 lossless webp (114-171 KB) shown at 28 px: decoding three of them is what was slow.
  // 96 x 96 copies (8-10 KB, 3x the 28 px they are drawn at), made from the originals.
  homeNoBg: INL['homenobg-96.png'] ?? require('../assets/icons/homenobg-96.png'), gymNoBg: INL['gymnobg-96.png'] ?? require('../assets/icons/gymnobg-96.png'),
  mixNoBg: INL['homeandgymnobg-96.png'] ?? require('../assets/icons/homeandgymnobg-96.png'),
  // notifications
  notifOn: INL['notison.webp'] ?? require('../assets/icons/notison.webp'), notifOff: INL['notisoff.webp'] ?? require('../assets/icons/notisoff.webp'),
} as const;

// ── Light theme palette ────────────────────────────────────────────────────────

const L = {
  bg:         Col.bg,
  card:       Col.card,
  border:     'rgba(17,24,39,0.06)',
  text:       Col.text,
  textSub:    Col.textSub,
  textDim:    Col.textDim,
  accent:     '#0A84FF',
  accentSoft: 'rgba(10,132,255,0.08)',
  btnDark:    '#0B1020',
  navBar:     'rgba(251,251,253,0.94)',
  iconBg:     '#F4F5F8',
};

// Split slider — warm amber for home, green for gym (no blue/purple)
const HOME_CLR = '#FF9F0A';
const GYM_CLR  = '#30D158';
const THUMB_SZ  = 30;
const TRACK_H   = 52;

const haptic = (style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) => {
  if (Platform.OS !== 'web') void Haptics.impactAsync(style);
};

// (Ari 2026-12-16) the recomp answer is "Lose fat & build muscle" (it was "Tone up · Recomp"): it starts with "Lose fat" like the plain lose-weight goal, so every
// check for "lose weight" must leave it out. The old label is still understood.
const isRecompGoal = (g: any): boolean => typeof g === 'string' && (g.startsWith('Lose fat & build') || g.startsWith('Tone up'));
const isLoseGoal = (g: any): boolean => typeof g === 'string' && g.startsWith('Lose fat') && !isRecompGoal(g);
// (2026-12-19, onboarding sweep) A goal weight that points the wrong way for the goal (above his weight for "Lose fat", below it for "Build muscle") made the plan say
// "lose 10 lbs" next to a goal of 190 (the number was always shown as a plain difference). It happens after going BACK to the goal question and changing it, or after
// editing the weight / goal from the plan page. The goal weight is then dropped, so the page shows the honest "– lbs" title and the ruler starts at his weight again.
function reconcileGoalWeight(a: Record<string, any>): Record<string, any> {
  if (typeof a.goalWeight !== 'number' || typeof a.weight !== 'number') return a;
  const wrong = (isLoseGoal(a.mainGoal) && a.goalWeight > a.weight) || (typeof a.mainGoal === 'string' && a.mainGoal.startsWith('Build muscle') && a.goalWeight < a.weight);
  if (!wrong) return a;
  const { goalWeight: _dropped, ...rest } = a;
  return rest;
}
// the sentence on the "realistic target" page (was inline in the screen)
function realisticTargetSentence(a: Record<string, any>): string {
  // (2026-12-21) one source for the goal weight and the direction (lib/onboardingGoals.ts resolveGoal): a skipped or wrong-way goal weight gets the plan's modest default
  // instead of "Gaining 0 lbs", and the sentence always agrees with the plan title
  const R = resolveGoal(a);
  const delta = Math.round(Math.abs(R.goalWeight - R.weight));
  const verb = R.direction === 'lose' ? 'Losing' : 'Gaining';
  return `${verb} ${delta} lbs is a realistic target!`;
}
const AGE_OPTIONS = Array.from({ length: 73 }, (_, i) => String(i + 13));
const HEIGHT_OPTIONS: string[] = [];
for (let ft = 4; ft <= 6; ft++) {
  for (let inch = (ft === 4 ? 8 : 0); inch <= (ft === 6 ? 10 : 11); inch++) {
    HEIGHT_OPTIONS.push(`${ft}'${inch}"`);
  }
}

function Sym({ name, size, color }: { name: string; size: number; color: string }) {
  return <SymbolView name={name as any} size={size} tintColor={color} type="monochrome" style={{ width: size, height: size }} />;
}

// Every question screen sits on plain white now (matches the new design
// system / the artboards), not the colourful-blob AppBackground.
function OnboardingBackground({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, backgroundColor: '#ffffff' }}>{children}</View>;
}

// ── Rank WebView screens ─────────────────────────────────────────────────
// The rank wheel intro, strength assessment and rank reveal are the exact
// Claude-designed HTML artifacts (assets/onboarding/*.html), rendered
// verbatim in a transparent WebView over AppBackground. Inject script +
// per-screen icon wiring copied over from onboarding-test unchanged.
const ONBOARDING_WEB_INJECT = `
(function () {
  function post(m) { try { window.ReactNativeWebView.postMessage(m); } catch (e) {} }
  function btnFor(el) {
    for (var i = 0; el && i < 6; i++, el = el.parentElement) {
      var role = el.getAttribute && el.getAttribute('role');
      if (role === 'button' || el.tagName === 'BUTTON') return el;
    }
    return null;
  }
  document.addEventListener('pointerdown', function (e) { if (btnFor(e.target)) post('__tap'); }, true);
  document.addEventListener('touchstart', function (e) { if (btnFor(e.target)) post('__tap'); }, true);
  document.addEventListener('click', function (e) {
    var b = btnFor(e.target);
    if (!b) return;
    var oc = b.getAttribute('sc-camel-on-click') || '';
    if (b.getAttribute('data-glass') === 'panel' || /pick/i.test(oc)) return;
    var t = (b.textContent || '').replace(/\\s+/g, ' ').trim();
    if (/^Skip for now/i.test(t)) return post('skip');
    if (b.getAttribute('data-cta') !== null || /^Start 5 /i.test(t)) {
      var sel = document.querySelector('[data-glass="panel"][data-selected="1"]');
      var st = (sel && sel.textContent || '') + ' ' + t;
      return post(/squat/i.test(st) ? 'squat' : 'pushup');
    }
    if (/^(Start at Bronze|Continue|Start climbing|Find my rank|Next|Done|See my plan|Unlock my full plan|Unlock my plan|See plan|Start my 3-day|Start my free trial|Start free trial|Start my 3\\u2011day)\\b/i.test(t)) return post('advance');
  }, true);

  var CARD = 'div[style*="width: 472px"][style*="height: 1024px"]';
  var WRAP = 'div[style*="min-height: 100vh"][style*="padding: 40px 24px"]';
  var BAR  = 'div[style*="justify-content: space-between"][style*="padding: 22px 34px 0"]';
  var CSS = ''
    + 'html{margin:0!important;padding:0!important;background:transparent!important;overflow:hidden!important;height:100%!important;width:100%!important;}'
    + 'body{margin:0!important;padding:0!important;background:transparent!important;overflow:hidden!important;}'
    + WRAP + '{min-height:1024px!important;height:1024px!important;padding:0!important;display:block!important;background:transparent!important;overflow:hidden!important;}'
    + CARD + '{width:472px!important;height:1024px!important;border-radius:0!important;box-shadow:none!important;margin:0!important;background:transparent!important;}'
    + BAR + '{display:none!important;}'
    + 'div[style*="gap: 18px"][style*="padding: 26px 34px 0"]{display:none!important;}'
    + 'div[style*="width: 140px"][style*="height: 5px"]{display:none!important;}'
    + 'div[style*="filter: blur(52px)"]{display:none!important;}'
    + 'div[role="button"][style*="height: 62px"][style*="border-radius: 31px"]:not([data-glass="pill"]){background:#007AFF!important;opacity:1!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:0 14px 34px rgba(0,122,255,0.42)!important;}'
    + 'div[style*="font-size: 34px"][style*="letter-spacing: -0.6px"]{font-size:39px!important;line-height:44px!important;}'
    + 'svg{will-change:transform;}';

  function ensure() {
    if (document.getElementById('__rn_css')) return;
    var s = document.createElement('style');
    s.id = '__rn_css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  function wireScrollHaptics() {
    var scrollers = document.querySelectorAll('[data-rank-track],[style*="scroll-snap-type"]');
    for (var s = 0; s < scrollers.length; s++) {
      (function (sc) {
        if (sc.__rnHap) return;
        sc.__rnHap = 1;
        var last = -1;
        sc.addEventListener('scroll', function () {
          var kids = sc.children;
          if (!kids.length) return;
          var horiz = sc.scrollWidth - sc.clientWidth > sc.scrollHeight - sc.clientHeight;
          var mid = horiz ? sc.scrollLeft + sc.clientWidth / 2 : sc.scrollTop + sc.clientHeight / 2;
          var best = 0, bd = 1e9;
          for (var i = 0; i < kids.length; i++) {
            var k = kids[i];
            var c = horiz ? k.offsetLeft + k.offsetWidth / 2 : k.offsetTop + k.offsetHeight / 2;
            var d = Math.abs(c - mid);
            if (d < bd) { bd = d; best = i; }
          }
          if (best !== last) { last = best; post('__tick'); }
        }, { passive: true });
      })(scrollers[s]);
    }
  }
  function fit() {
    ensure();
    wireScrollHaptics();
    var vw = window.innerWidth, vh = window.innerHeight;
    if (!vw || !vh) return;
    var S = Math.min(vw / 472, vh / 1024);
    var b = document.body;
    if (!b || b.__rnFit === S) return;
    b.__rnFit = S;
    b.style.setProperty('width', '472px', 'important');
    b.style.setProperty('height', '1024px', 'important');
    b.style.setProperty('position', 'absolute', 'important');
    b.style.setProperty('top', '0', 'important');
    b.style.setProperty('left', Math.round((vw - 472 * S) / 2) + 'px', 'important');
    b.style.setProperty('transform', 'scale(' + S + ')', 'important');
    b.style.setProperty('transform-origin', 'top left', 'important');
  }
  fit();
  var deb;
  var obs = new MutationObserver(function () { clearTimeout(deb); deb = setTimeout(fit, 120); });
  obs.observe(document, { childList: true, subtree: true });
  window.addEventListener('resize', fit);
  [30, 120, 320, 700].forEach(function (d) { setTimeout(fit, d); });
  setTimeout(function () { obs.disconnect(); }, 1500);
  true;
})();
`;

const STRENGTH_ICONS_JS = `
(function () {
  var MAP = { 'Push-ups': ${JSON.stringify(PUSHUP_ICON)}, 'Pull-ups': ${JSON.stringify(PULLUP_ICON)}, 'Squats': ${JSON.stringify(SQUAT_ICON)} };
  function apply() {
    var labels = document.querySelectorAll('div[style*="text-align: center"][style*="font-size: 15px"]');
    var hit = 0;
    for (var i = 0; i < labels.length; i++) {
      var el = labels[i];
      var k = (el.textContent || '').trim();
      if (!MAP[k]) continue;
      if (el.__rnIcon) { hit++; continue; }
      el.__rnIcon = 1;
      el.style.display = 'flex'; el.style.flexDirection = 'column'; el.style.alignItems = 'center';
      var img = document.createElement('img');
      img.src = MAP[k];
      img.style.cssText = 'width:36px;height:36px;object-fit:contain;display:block;margin:0 0 6px';
      el.insertBefore(img, el.firstChild);
      hit++;
    }
    return hit >= 3;
  }
  if (!apply()) [150, 400, 800, 1600, 3000].forEach(function (d) { setTimeout(apply, d); });
})();
`;

// strengthassesment.html keeps its entered numbers in its own component instance (this.state.vals).
// (2026-12-16: "13 push-ups, 3 pull-ups and 30 squats gave Bronze I" = nothing was captured, strengthPoints() was 0.) The numbers used to be READ BACK OFF THE
// SCREEN: find the card label whose colour is rgb(17,17,20), find the 38px tabular-nums text, parse it. That depends on colours, font sizes and the page's exact
// markup, and in the 2026-12-16 test it never posted a single number (the real page in a browser, driven like a person: the old script posts nothing).
// Now the page reports its OWN state: the design's component class extends DCLogic (a global of the page's runtime), and every update of it goes through
// DCLogic.prototype.componentDidUpdate / componentDidMount, so wrapping those hands us `this.state.vals` (the real numbers: { pushup:{reps}, pullup:{reps},
// squat:{reps}, deadlift:{weight, reps} }) after EVERY change, with no DOM reading at all. A move marked "Not sure" counts as 0, like a skipped one. Posts
// 'savals:<json>' whenever the numbers change; the same shape the app always got (answers.strength).
const STRENGTH_CAPTURE_JS = `
(function(){
  if (window.__saCapture) return; window.__saCapture = 1;
  var last = '', pending = null, timer = 0;
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  function n(x){ x = +x; return isFinite(x) && x > 0 ? Math.round(x) : 0; }
  function send(st){
    if (!st || !st.vals) return;
    var v = st.vals, u = st.unsure || {};
    function k(key){ return u[key] ? null : (v[key] || {}); }
    var pu = k('pushup'), pl = k('pullup'), sq = k('squat'), dl = k('deadlift');
    var out = { pushup: { reps: n(pu && pu.reps) }, pullup: { reps: n(pl && pl.reps) }, squat: { reps: n(sq && sq.reps) }, deadlift: { weight: n(dl && dl.weight), reps: n(dl && dl.reps) } };
    pending = JSON.stringify(out);
    // one message when the numbers settle (a wheel turn changes them every tick and each message re-draws the whole onboarding screen), and at once before any tap
    clearTimeout(timer); timer = setTimeout(flush, 150);
  }
  function flush(){ clearTimeout(timer); if (pending !== null && pending !== last) { last = pending; post('savals:' + pending); } }
  function hook(){
    var L = window.DCLogic;
    if (!L || !L.prototype) return false;
    if (L.prototype.__saHooked) return true;
    L.prototype.__saHooked = 1;
    ['componentDidMount', 'componentDidUpdate'].forEach(function(name){
      var orig = L.prototype[name];
      L.prototype[name] = function(){
        var r = orig ? orig.apply(this, arguments) : undefined;
        try { send(this.state); } catch(e){}
        return r;
      };
    });
    return true;
  }
  ['pointerdown', 'click', 'touchstart'].forEach(function(ev){ document.addEventListener(ev, flush, true); });   // before any tap (the Get my rank button) is handled
  // the page's runtime may not have defined DCLogic yet: try again for a few seconds
  if (!hook()) { var tries = 0; var t = setInterval(function(){ if (hook() || ++tries > 150) clearInterval(t); }, 100); }
  true;
})();
`;

const ONB_HTML = {
  // Redesigned rank run + the goal-route graph (Claude Design artboards).
  // All these DC pages live in assets/app screens/. rankwheel2.html is gone
  // — RankWheelScreen (native) replaced it entirely, the HTML version was
  // never actually rendered any more. cinematicgraph.html is gone too — the
  // rank-framed two-routes graph was dropped from the flow in favor of
  // reusing recoveryroute.html, goal-framed, right after the rank reveal.
  strengthAssessment: require('../assets/app screens/strengthassesment.html'),
  // The reel-style reveal artboard (renamed from "FormPal Rank Reveal.html"
  // — the space in that filename made the WebView's require()'d asset URL
  // 404 as "asset not found" on device; every other DC page here uses a
  // no-space filename for the same reason). The bronze/silver LADDER rows
  // and get target() were edited to read window.__FORMPAL_RANK_KEY /
  // __FORMPAL_RANK_LABEL / __FORMPAL_PERCENTILE_NOTE (set by
  // rankRevealPreloadJs below) so it lands on and displays the user's real
  // computed rank instead of the file's own hardcoded "Bronze II" demo.
  rankReveal:         require('../assets/app screens/rankrevealreel.html'),
  // The pre-paywall pages. They render with their built-in default copy;
  // planReady gets its slots rewritten from the user's answers (see the
  // *Inject helpers).
  generatePlan:       require('../assets/app screens/generateplan.html'),
  planReady:          require('../assets/app screens/planisreadynow.html'),
  // Explicit ask: "Trial reminder screen: goes right before the paywall,
  // replacing the current one" — this ('trialTimeline') IS the step
  // immediately before webPaywall, so repointed its source rather than
  // adding a parallel step (same key, new file — smallest change).
  trialTimeline:      require('../assets/app screens/trialreminder.html'),
  // Explicit ask: "New paywall: replaces the current paywall."
  paywall:            require('../assets/app screens/paywallv2.html'),
  // Explicit ask: gift offer, shown at most once ever when the paywall is
  // closed without buying (see the 'giftOffer' appState block below).
  giftOffer:          require('../assets/app screens/giftoffer.html'),
  // After-purchase one-time sequence (task 3): Welcome -> How it works ->
  // Allow camera -> Ready to train -> app.
  welcomeToFormPal:   require('../assets/app screens/welcometoformpal.html'),
  howFormPalWorks:    require('../assets/app screens/formpalhowitworks.html'),
  allowCamera:        require('../assets/app screens/allowcamera.html'),
  readyToTrain:       require('../assets/app screens/readytotrain.html'),
  // Real Claude-Design artboards for steps that were native placeholders
  // (plain "PLACEHOLDER — DESIGN COMING" text / a hand-built slider /
  // native centered-text component) — used directly via WebView, not
  // rebuilt natively, per explicit direction. Same keys as their STEPS
  // ids where applicable, for easy tracing.
  giveVsWithout:       require('../assets/app screens/plancomp.html'),
  giveRealisticTarget: require('../assets/app screens/realistictarget.html'),
  formConfidence:      require('../assets/app screens/formconfidence.html'),
  goalPace:            require('../assets/app screens/goalpace.html'),
  // goodhands.html's real content turned out to be the privacy/trust
  // message ("Thank you for trusting us" / "Your privacy matters to
  // us...") — despite its filename, extraction showed this is the
  // 'thankYou' appState screen's replacement, NOT the STEPS
  // 'giveGoodHands' struggle/accomplish interstitial. That one now has
  // its own real design file (goodhandsv2.html, added later) — see below.
  thankYou:            require('../assets/app screens/goodhands.html'),
  // Real design artboards for the two remaining native-placeholder
  // interstitials. Static copy baked into each file (no struggle/
  // accomplish echo on giveGoodHands any more — the new design's own
  // fixed copy replaces the old personalized native text).
  giveGoodHands:       require('../assets/app screens/goodhandsv2.html'),
  notAlone:            require('../assets/app screens/notalone.html'),
  // Not a STEPS screen — a standalone appState shown right before
  // generatePlan (see the 'readyToBuild' appState block).
  readyToBuild:        require('../assets/app screens/readytobuild.html'),
  // Replaces PreRankLoaderScreen (the native "Answers locked in" / "Before
  // we build your plan..." two-phase placeholder) entirely — explicit ask,
  // real design now exists. Shown right after the "Remembering your
  // answers" overlay fills, before the rank wheel.
  startingPoint:       require('../assets/app screens/startingpoint.html'),
  // New — explicit ask: "add Meet Cue right after the injuries question."
  // Its own template vars ({{message}}, {{showReply}}, {{zoom}}, etc.) are
  // a self-contained scripted demo intro to the Cue feature, same as
  // giveGoodHands/notAlone — no webviewInject needed, no real user data to
  // swap in, it's an introduction, not the live chat screen (see app/cue.tsx).
  meetCue:             require('../assets/app screens/meetcue.html'),
} as const;

// Same 7 files RankWheelScreen's own RANKS array requires — kept as a
// separate keyed map (not imported from that component) so this file can
// warm them well before RankWheelScreen ever mounts (see the preload
// effect below).
const FORMPAL_LOGO = require('../assets/images/formpal-logo.png');
const RANK_SHIELD_LIST = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'champion'];
const RANK_SHIELD_ASSETS: Record<string, any> = {
  bronze:   INLINE_RANKS.bronze   ?? require('../assets/ranks/bronze.png'),
  silver:   INLINE_RANKS.silver   ?? require('../assets/ranks/silver.png'),
  gold:     INLINE_RANKS.gold     ?? require('../assets/ranks/gold.png'),
  platinum: INLINE_RANKS.platinum ?? require('../assets/ranks/platinum.png'),
  diamond:  INLINE_RANKS.diamond  ?? require('../assets/ranks/diamond.png'),
  master:   INLINE_RANKS.master   ?? require('../assets/ranks/master.png'),
  champion: INLINE_RANKS.champion ?? require('../assets/ranks/champion.png'),
};
RANK_SHIELD_LIST.forEach((k, i) => { (RANK_SHIELD_LIST as any)[i] = RANK_SHIELD_ASSETS[k]; });

// Draws the plan-ready graph line in fully via JS, triggered when the page
// actually becomes visible (see the poolActive effect below) — NOT the
// artboard's own CSS animation. Two rounds of tuning that CSS's
// animation-delay values did nothing visible, because the real problem is
// the pool prewarms this page long before the user ever sees it: the CSS
// animation fires and FINISHES during that hidden prewarm, so by reveal
// time it's not "wrongly timed", it's already 100% done — no delay tweak
// can matter once the animation has already run to completion off-screen.
// This bypasses that entirely: kill the CSS animation, hold the line/dot/
// target at their HIDDEN starting state, then drive stroke-dashoffset by
// hand with requestAnimationFrame.
//
// Rebuilt this round off the SAME technique recoveryroute.html's (working)
// graph uses — a dot riding the path itself in lockstep with the draw, not
// a separately-timed fade — except done with getPointAtLength instead of
// CSS offset-path, so the dot's position is always read directly off the
// ACTUAL current tip of the line (correct even when planReadyInject swaps
// in the mirrored down-sloping path for a lose-weight goal, since this
// never hardcodes the tip's coordinates). Two concrete complaints this
// fixes: the draw was way too fast (2000ms, front-loaded ease-out — most of
// the distance happened in the first few frames) and the TARGET badges were
// gated on an extra fixed 140ms AFTER the line finished instead of the
// instant it actually gets there.
const RESTART_GRAPH_ANIM_JS = `
(function(){
  function run(){
    var line = document.querySelector('#dc-root path[style*="pr-draw"]');
    if(!line) return false;
    var dot = document.querySelector('#dc-root circle[style*="pr-fade"]');
    var badges = document.querySelectorAll('#dc-root [style*="pr-badge"]');

    var total;
    try { total = line.getTotalLength(); } catch(e) { total = 620; }

    line.style.animation = 'none';
    line.style.strokeDasharray = String(total);
    line.style.strokeDashoffset = String(total);
    if (dot) {
      dot.style.animation = 'none';
      dot.style.transition = 'none';
      dot.style.opacity = '1';
      try { var p0 = line.getPointAtLength(0); dot.setAttribute('cx', String(p0.x)); dot.setAttribute('cy', String(p0.y)); } catch(e){}
    }
    for (var i=0;i<badges.length;i++){ badges[i].style.animation = 'none'; badges[i].style.opacity = '0'; }

    var start = null, DUR = 2800;
    function ease(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2; } // symmetric ease-in-out
    function frame(ts){
      if (start === null) start = ts;
      var t = Math.min(1, (ts - start) / DUR);
      var e = ease(t);
      line.style.strokeDashoffset = String(total - total * e);
      if (dot) {
        try {
          var pt = line.getPointAtLength(total * e);
          dot.setAttribute('cx', String(pt.x));
          dot.setAttribute('cy', String(pt.y));
        } catch(err){}
      }
      if (t < 1) { requestAnimationFrame(frame); return; }
      // The line (and the dot riding its tip) just reached the target —
      // the badges appear NOW, not after an extra fixed delay.
      for (var j=0;j<badges.length;j++){
        badges[j].style.transition = 'opacity 260ms ease, transform 260ms cubic-bezier(.34,1.4,.64,1)';
        badges[j].style.opacity = '1';
      }
    }
    requestAnimationFrame(frame);
    return true;
  }
  if (!run()) [150, 400, 900, 1600].forEach(function(d){ setTimeout(run, d); });

  // Recomp's two-line graph (built fresh in JS, not the artboard's own
  // default path) needs its own restart — same pool-prewarm problem: its
  // draw-in (see planReadyInject) runs once on first apply(), which
  // usually happens invisibly during generatePlan's prewarm, so by the
  // time the user actually sees this page it's already finished. Found by
  // stroke-width (2.6 = the two real line paths; the fill/guide/dot/text
  // siblings sharing the same class don't have it), re-run the exact same
  // dash-offset draw-in.
  function runRecomp(){
    var lines = document.querySelectorAll('#dc-root .__formpalRecompLine[stroke-width="2.6"]');
    if (!lines.length) return false;
    // End dots (r="7", solid-filled, no stroke) ride each line's tip —
    // paired to their line by matching fill color to the line's stroke
    // color, same as the initial build in planReadyInject.
    var endDots = document.querySelectorAll('#dc-root .__formpalRecompLine[r="6"]');
    var items = [];
    for (var i=0;i<lines.length;i++){
      var line = lines[i];
      var total;
      try { total = line.getTotalLength(); } catch(e) { total = 400; }
      line.style.strokeDasharray = String(total);
      line.style.strokeDashoffset = String(total);
      var color = line.getAttribute('stroke');
      var dot = null;
      for (var d=0; d<endDots.length; d++){ if (endDots[d].getAttribute('fill') === color) { dot = endDots[d]; break; } }
      items.push({ line: line, total: total, dot: dot });
    }
    var start = null, DUR = 3200;
    function ease(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2; }
    function frame(ts){
      if (start === null) start = ts;
      var t = Math.min(1, (ts - start) / DUR);
      var e = ease(t);
      for (var j=0;j<items.length;j++){
        items[j].line.style.strokeDashoffset = String(items[j].total - items[j].total * e);
        if (items[j].dot) {
          try {
            var pt = items[j].line.getPointAtLength(items[j].total * e);
            items[j].dot.setAttribute('cx', String(pt.x));
            items[j].dot.setAttribute('cy', String(pt.y));
          } catch(err){}
        }
      }
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return true;
  }
  if (!runRecomp()) [150, 400, 900, 1600].forEach(function(d){ setTimeout(runRecomp, d); });
  true;
})();
`;

// planisreadynow.html renders its values as plain {{ }} text (no sc-interp
// spans), so we can't match by class — instead we match each rendered leaf
// against the artboard's KNOWN default string and swap it. Defaults (keep in
// sync with the file's data-props): goalWeight "195 lb" (×2), goalDate
// "Dec 1" (×2), weight "184 lb", height 5'11", age "27", experience
// "Beginner". ctaLabel "Unlock my full plan" -> "Continue".
//
// GOAL-DIRECTION — the artboard's graph line/fill are two hardcoded SVG
// paths that always slope UP (weight/progress rising left-to-right). Real
// for "build muscle"/"get stronger", backwards for "lose weight" (the user
// wants the line falling toward their goal, not rising). Since the shapes
// are static path data — not computed from the user's numbers — the fix is
// a plain vertical mirror of both known `d` strings (reflected about their
// own horizontal midline, y' = 222 - y), swapped in only when losing weight
// is the primary goal. The trailing checkmark badge isn't repositioned (it's
// a small decorative flourish near the old top-right end) — flag if that
// looks wrong once you see it lose-weight side.
const PR_LINE_D   = 'M14 152 C48 150 70 146 98 136 C132 124 154 94 192 82 C220 73 246 71 292 70';
const PR_FILL_D    = PR_LINE_D + ' L292 160 L14 160 Z';
const PR_LINE_D_DOWN = 'M14 70 C48 72 70 76 98 86 C132 98 154 128 192 140 C220 149 246 151 292 152';
const PR_FILL_D_DOWN  = PR_LINE_D_DOWN + ' L292 160 L14 160 Z';

// Exact wording per explicit spec — sentence case, no date in the header
// any more (that's the {{SUBLINE}} token -> "Starting today"), no
// "You're set to hit". Used to string-replace planisreadynow.html's own
// {{HEADER}} token BEFORE the WebView loads it (see DcPagePool) — not via
// DOM injection, which is what kept silently breaking across rounds.
// Replacement value for {{HEADER}} is spliced straight into raw HTML text
// (a plain string .replace(), not textContent), so inline markup here
// renders for real — used to restore the original design's blue-highlight
// on the value, same #2E7DFF the rest of this page's chart/badges use.
// Recomp gets "Starting today." appended to the sentence itself — explicit
// ask — since its two-line crossing graph doesn't carry the same "Starting
// today" sub-line read as clearly as the single-line kinds do.
function planReadyHeaderText(goal: ReturnType<typeof computeGoalPlan>, noNumber = false): string {
  // (Ari 2026-11-27) no goal weight (or no weight) answered: there is no real number, so the title says "Your goal is to gain – lbs" (no made-up "0 lbs by Dec 4")
  // (2026-12-21) never a dash: with no real number the title says the goal without one ("lose weight"); with the numbers it is "lose 5 lbs by ..."
  if (noNumber && (goal.kind === 'fat' || goal.kind === 'muscle')) return `<span style="font-size: 38px;">Your goal is to <span style="color: #2E7DFF;">${goal.kind === 'fat' ? 'lose weight' : 'gain weight'}</span></span>`;
  // Date is back — explicit ask: "by [date], date comes from the goal
  // helper using realistic rates" — goalDateLabel is exactly that
  // (computeGoalPlan's own rate-projected date, lib/onboardingGoals.ts).
  // Bigger again — explicit ask repeated this round ("make the header text
  // bigger," after an earlier bump to 34/26 still read small) — the
  // artboard's own default is 28px.
  if (goal.kind === 'fat')    return `<span style="font-size: 38px;">Your goal is to lose <span style="color: #2E7DFF;">${goal.deltaLbs} lbs</span> by ${goal.goalDateLabel}</span>`;
  // Exact two-line split per explicit ask — same 30px font size, untouched
  // ("don't change the font size"). Line 1: "Your goal is to lose fat".
  // Line 2: "and gain muscle, starting today." Blue stays on the two
  // goal-defining phrases, split across the forced line break with them.
  // BUG FOUND ("still 3 lines, starting today should be the 2nd line"):
  // the <br/> forced "Your goal is to lose fat" / "and gain muscle,
  // starting today." — that second half is too long for this card width
  // at 30px, so it auto-wrapped AGAIN, landing "starting today." on an
  // unplanned 3rd line instead of cleanly owning line 2. Moved the break
  // to right before "starting today." so it's isolated as its own line
  // regardless of how the rest wraps above it.
  // (Ari 2026-12-16) "Your goal is to lose fat and build muscle", set cleanly: a small lead-in, the goal itself big and blue on two balanced lines, and
  // "starting today." as a quiet line under it (it used to wrap into three uneven black lines with the blue split across them)
  if (goal.kind === 'recomp') return `<span style="display:block;text-align:center;"><span style="display:block;font-size:22px;line-height:1.25;font-weight:700;letter-spacing:-0.4px;color:#111114;">Your goal is to</span><span style="display:block;font-size:38px;line-height:1.12;font-weight:800;letter-spacing:-1.2px;color:#2E7DFF;padding-top:4px;">keep your weight<br/>and build muscle</span><span style="display:block;font-size:17px;line-height:1.3;font-weight:600;letter-spacing:-0.2px;color:#8a8a94;padding-top:10px;">starting today.</span></span>`;
  return `<span style="font-size: 38px;">Your goal is to gain <span style="color: #2E7DFF;">${goal.deltaLbs} lbs</span> by ${goal.goalDateLabel}</span>`;
}

/** no real goal number: the goal weight or the weight was not answered */
function planReadyNoNumber(a: Record<string, any>): boolean { return !resolveGoal(a).hasWeight; }   // (2026-12-21) only a missing WEIGHT leaves no real number: a missing goal weight uses the plan's default

function planReadyInject(a: Record<string, any>): string {
  const goal = computeGoalPlan(a);
  const w  = typeof a.weight === 'number' ? Math.round(a.weight) : 0;
  const wStr = w ? `${w} lb` : '';
  const h  = typeof a.height === 'string' ? a.height : '';
  const ag = a.age != null ? String(a.age) : '';
  const ex = typeof a.experience === 'string' ? a.experience : '';
  const days = parseInt(String(a.daysPerWeek ?? '3 days'), 10) || 3;
  // "Your info" shows ONLY what he answered (Ari 2026-11-25): a skipped answer is blank, never the design's sample value (184 lb, 5'11", 27, Beginner, 195 lb) or a made-up default.
  const goalRow = goal.kind === 'recomp' ? (typeof a.mainGoal === 'string' && a.mainGoal ? goal.shortGoal : '') : (typeof a.weight === 'number' ? goal.shortGoal : '');
  // (Ari 2026-11-27) a row with no answer shows "–", not blank
  const dash = (v: string) => v || '–';
  return planInfoTilesJs(a) + `
(function(){
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  var MAP = {
    '195 lb': ${JSON.stringify(dash(goalRow))},
    '184 lb': ${JSON.stringify(dash(wStr))},
    "5'11\\"": ${JSON.stringify(dash(h))},
    '27':     ${JSON.stringify(dash(ag))},
    'Beginner': ${JSON.stringify(dash(ex))}
  };
  var FIELD_OF = { '195 lb': 'goal', '184 lb': 'weight', "5'11\\"": 'height', '27': 'age', 'Beginner': 'experience' };
  var GOAL_VALUE = ${JSON.stringify(goal.shortGoal)};
  var MILESTONE_LINE = ${JSON.stringify('Hit 90% clean form by ' + goal.milestoneDateLabel)};
  var GOAL_DATE_LABEL = ${JSON.stringify(goal.goalDateLabel)};
  var DAYS = ${days};
  var KIND = ${JSON.stringify(goal.kind)};
  function apply(){
    // Header/sub-line are no longer matched or replaced here — the
    // artboard file itself (planisreadynow.html) now has literal
    // {{HEADER}} / {{SUBLINE}} tokens baked into its template, string-
    // replaced on the raw HTML text BEFORE this page ever loads (see
    // DcPagePool's planReadyHtml). That's the one fix the DOM-searching
    // approach kept breaking on across multiple rounds — a pre-load
    // string replace can't mismatch a div the way runtime querying could.
    // The "Dec 1" date div is hidden via inline style in the same file
    // edit, so it's not touched here either.
    var hit=0;

    // Spacing — explicit ask: "the header text is cramped because the
    // graph sits too close to it... spread the whole screen out." The
    // header wrapper's own bottom gap and the card section's top padding +
    // inter-card gap were all tight artboard defaults (44px/0/24px/16px).
    var headerWrap = document.querySelector('#dc-root div[style*="padding: 44px 26px 0"]');
    if (headerWrap) headerWrap.style.setProperty('padding', '50px 26px 20px', 'important');
    var cardsWrap = document.querySelector('#dc-root div[style*="padding: 24px 18px 0"]');
    if (cardsWrap) {
      cardsWrap.style.setProperty('padding-top', '40px', 'important');
      cardsWrap.style.setProperty('gap', '28px', 'important');
    }
    // The "Estimated progress" graph card's own inner padding. An earlier
    // round bumped this UP (20/18/16 -> 26/22/22) for more breathing room
    // around the card overall; explicit ask this round is the opposite —
    // "too much grey space along the border" specifically on the graph —
    // pulled back down, past even the original default, since the bigger
    // recomp graph (36-176 of a 190 viewBox) already fills most of its
    // own space and doesn't need as much surrounding padding as the
    // smaller original line did.
    var graphCard = document.querySelector('#dc-root div[style*="padding: 20px 18px 16px"]');
    if (graphCard) graphCard.style.setProperty('padding', '16px 14px 14px', 'important');

    var all=document.querySelectorAll('#dc-root div,#dc-root span,#dc-root p');
    for(var i=0;i<all.length;i++){
      var el=all[i];
      if(el.children.length) continue;
      var t=(el.textContent||'').trim();
      if(Object.prototype.hasOwnProperty.call(MAP,t) && el.textContent.trim() !== MAP[t]){
        // a skipped answer shows "–": the row keeps its pencil and a tap target where the value would be (data-pr-field lets the pencil find it). The Target card's
        // dash gets no wide box: the card centres it (a 56px box with the dash at its left edge put it off centre, Ari 2026-11-27)
        el.textContent=MAP[t]; el.setAttribute('data-pr-field', FIELD_OF[t]);
        if(MAP[t]==='–' && FIELD_OF[t]!=='goal') { el.style.setProperty('display','inline-block','important'); el.style.setProperty('min-width','56px','important'); el.style.setProperty('min-height','1.2em','important'); }
        hit++;
      }
    }

    // Graph: direction + start/end markers depend on the real goal kind.
    // Muscle gain keeps the artboard's own default shape (line rising,
    // left-to-right) untouched. Fat loss swaps to the falling variant.
    // Recomp replaces the single line with two: fat down, muscle up, from
    // a shared start point — the artboard only ever had one line, so this
    // one is built fresh rather than guessed from the existing paths
    // (which don't share a start point with each other).
    var svg = document.querySelector('#dc-root svg[sc-camel-view-box="0 0 300 190"]') || document.querySelector('#dc-root svg');
    if (svg && !svg.__formpalGraphDone) {
      var paths = svg.querySelectorAll('path');
      var lineEl=null, fillEl=null, badgeTriEl=null;
      for (var p=0;p<paths.length;p++){
        var d=paths[p].getAttribute('d')||'';
        if (d===${JSON.stringify(PR_LINE_D)}) lineEl=paths[p];
        else if (d===${JSON.stringify(PR_FILL_D)}) fillEl=paths[p];
        else if (d.indexOf('L250 56')>=0 || d.indexOf('M250 56')>=0) badgeTriEl=paths[p];
      }
      var circles = svg.querySelectorAll('circle');
      var startDot = circles[0] || null;   // cx=14 cy=152 in the original
      var endDot   = circles[1] || null;   // cx=256 cy=70.6 in the original
      // The TARGET badge is a plain floating div (not inside the SVG) —
      // find it by its own "TARGET" label text.
      var badge = null;
      {
        var cand = svg.parentElement ? svg.parentElement.querySelectorAll('div') : [];
        for (var c=0;c<cand.length;c++){
          if ((cand[c].textContent||'').indexOf('TARGET')>=0 && cand[c].querySelector('div')){ badge = cand[c]; break; }
        }
      }

      // NO TARGET (he skipped the goal): the Target card shows a dash, not an empty box (Ari 2026-11-25)
      var GOAL_BLANK = ${JSON.stringify(goalRow === '')};
      function dashTarget(){
        if (!GOAL_BLANK || !badge) return;
        var ls = badge.querySelectorAll('div,span');
        for (var q=0;q<ls.length;q++){ if (ls[q].children.length) continue; var tt=(ls[q].textContent||'').trim(); if (tt.indexOf('TARGET')>=0) continue; if (tt !== '–') ls[q].textContent = '–'; }
      }
      function placeAlong(path, circleEl, atStart){
        if (!path || !circleEl) return null;
        var len = path.getTotalLength();
        var pt = path.getPointAtLength(atStart ? 0 : len);
        circleEl.setAttribute('cx', pt.x.toFixed(1));
        circleEl.setAttribute('cy', pt.y.toFixed(1));
        return pt;
      }
      // (round 9) THE TARGET MARKER SITS EXACTLY AT THE END OF THE LINE, for any target weight, date and goal kind.
      // Before: (1) the badge was placed with a hand-made scale (svg width / 300) that ignores how the svg really fits its box (a 300 x 190
      // picture drawn in a wider, 190px tall box is centred with empty bands at the sides), so it landed 20 to 40px off; (2) the muscle-gain
      // graph kept the design's own hard-coded dot and triangle at x 256, which is on the line but NOT at its end (the line runs on to x 292).
      // Now the end point is read off the line itself (its very last point), the dot and the little triangle are drawn exactly on it in the
      // svg's own units, and the badge is placed from the svg's real screen transform (getScreenCTM), centred over the point and kept inside the
      // card (the triangle still points at the exact end when the badge has to shift left near the right edge). It runs again whenever the
      // size can change (resize, web font arriving, every apply pass).
      var endPt = null;
      function placeTarget(){
        dashTarget();
        if (KIND === 'recomp' || !endPt) return;
        if (badgeTriEl) {
          var tx = endPt.x, ty = endPt.y;
          // (Ari 2026-11-25) THE ARROW HOVERS just above the dot, it does not touch it: its tip is 4 units above the dot's outer edge (the dot's radius + its stroke)
          var dotR = (endDot ? (parseFloat(endDot.getAttribute('r')) || 6) + (parseFloat(endDot.getAttribute('stroke-width')) || 2.5) / 2 : 8);
          var tipY = ty - dotR - 4, baseY = tipY - 11;
          badgeTriEl.setAttribute('d', 'M'+(tx-6).toFixed(1)+' '+baseY.toFixed(1)+' L'+(tx+6).toFixed(1)+' '+baseY.toFixed(1)+' L'+tx.toFixed(1)+' '+tipY.toFixed(1)+' Z');
          badgeTriEl.style.display = '';
          badgeTriEl.style.transformOrigin = tx.toFixed(1)+'px '+((tipY + baseY) / 2).toFixed(1)+'px';
          endPt.baseY = baseY;
        }
        var host = svg.parentElement;
        if (!badge || !host) return;
        var ctm = svg.getScreenCTM();
        if (!ctm) return;
        var pp = svg.createSVGPoint(); pp.x = endPt.x; pp.y = (endPt.baseY !== undefined ? endPt.baseY : endPt.y - 12.6); // the triangle's base line
        var q = pp.matrixTransform(ctm);
        var hr = host.getBoundingClientRect();
        var hw = host.offsetWidth || hr.width, k = (hr.width / hw) || 1;   // (the page may be scaled to fit the screen)
        var cx = (q.x - hr.left) / k, by = (q.y - hr.top) / k;
        var bw = badge.offsetWidth || 88, bh = badge.offsetHeight || 48;
        // (Ari 2026-11-25) THE ARROW IS ALWAYS IN THE MIDDLE OF THE CARD: the whole card moves so its arrow points at the end of the line (it used to stay inside
        // the chart card and slide the arrow to the side, like a chat bubble). It may now reach past the chart card; only the screen edge stops it.
        var pageMin = (-hr.left) / k + 6, pageMax = (window.innerWidth - hr.left) / k - 6;
        // on a very narrow screen the full-size card would not fit on both sides of the arrow: the card gets a little smaller instead of the arrow sliding
        var avail = Math.min(cx - pageMin, pageMax - cx), fit = Math.min(1, Math.max(0.5, (2 * avail) / bw));
        badge.style.setProperty('scale', fit < 1 ? fit.toFixed(3) : '1');
        badge.style.transformOrigin = '50% 100%';
        badge.style.left = (cx - bw / 2) + 'px';
        badge.style.top  = Math.max(2, by - bh) + 'px';
      }

      if (KIND === 'recomp') {
        // Rebuilt per reference screenshot: two genuinely separate curves
        // crossing in the middle (muscle rising from the bottom, fat
        // falling from the top — NOT sharing a start point, which is what
        // made the old version read as flat/boring), open-circle
        // endpoints, dotted top/bottom guide lines, and labels sitting
        // next to each line's own end instead of pinned to the edge. Muscle
        // is blue (#2E7DFF, this page's one accent color everywhere else);
        // fat is dark — the previous version had these swapped.
        if (lineEl) lineEl.style.display = 'none';
        if (fillEl) fillEl.style.display = 'none';
        if (startDot) startDot.style.display = 'none';
        if (endDot) endDot.style.display = 'none';
        if (badge) badge.style.display = 'none';
        // BUG FOUND ("too much grey along the border, the y-axis is too
        // long"): the recomp rebuild below hides the original line/fill/
        // dots but never touched the artboard's OWN 3 default guide lines
        // (2 dashed at y=56/108, 1 solid baseline at y=160) — those kept
        // rendering underneath the new, bigger custom lines (which use a
        // completely different 36-176 range), showing as extra clutter at
        // mismatched heights. Hiding them here, recomp-only — fat/muscle
        // still use (and need) them, untouched.
        var origGuideLines = svg.querySelectorAll('line');
        for (var gl = 0; gl < origGuideLines.length; gl++) origGuideLines[gl].style.display = 'none';
        if (badgeTriEl) badgeTriEl.style.display = 'none';
        var old = svg.querySelectorAll('.__formpalRecompLine');
        for (var oi = 0; oi < old.length; oi++) old[oi].parentNode.removeChild(old[oi]);

        var NS = 'http://www.w3.org/2000/svg';
        // Bigger per explicit ask ("much better but too small") — same
        // 300x190 viewBox, but the curves now use almost its full height
        // (36-176, was 70-152: +60% vertical span) and width (8-296, was
        // 14-292) instead of sitting in a small band in the middle.
        var TOP_Y = 36, BOT_Y = 176, X0 = 8, X1 = 296, FAT_COLOR = '#15171c', MUSCLE_COLOR = '#2E7DFF';
        var MUSCLE_LINE_D = 'M 8.00 176.00 C 43.22 172.59 66.01 165.76 95.02 148.68 C 130.24 128.20 153.04 76.98 192.40 56.49 C 221.41 41.12 248.35 37.71 296.00 36.00';
        var FAT_LINE_D    = 'M 8.00 36.00 C 43.22 39.41 66.01 46.24 95.02 63.32 C 130.24 83.80 153.04 135.02 192.40 155.51 C 221.41 170.88 248.35 174.29 296.00 176.00';
        var MUSCLE_FILL_D = MUSCLE_LINE_D + ' L 296 184 L 8 184 Z';
        var FAT_FILL_D    = FAT_LINE_D + ' L 296 184 L 8 184 Z';
        function mk(tag, attrs){
          var el = document.createElementNS(NS, tag);
          el.setAttribute('class', '__formpalRecompLine');
          for (var k in attrs) el.setAttribute(k, attrs[k]);
          return el;
        }
        // Dotted guides at the shared top/bottom levels, behind everything.
        svg.appendChild(mk('line', { x1: String(X0), y1: String(TOP_Y), x2: String(X1), y2: String(TOP_Y), stroke: '#c7c9d1', 'stroke-width': '1', 'stroke-dasharray': '2.5 4' }));
        svg.appendChild(mk('line', { x1: String(X0), y1: String(BOT_Y), x2: String(X1), y2: String(BOT_Y), stroke: '#c7c9d1', 'stroke-width': '1', 'stroke-dasharray': '2.5 4' }));
        // Fat: falling — soft fill underneath, drawn first so the muscle
        // fill reads as the dominant accent where they overlap.
        svg.appendChild(mk('path', { d: FAT_FILL_D, fill: FAT_COLOR, opacity: '0.05' }));
        var fatLine = mk('path', { d: FAT_LINE_D, fill: 'none', stroke: FAT_COLOR, 'stroke-width': '2.6', 'stroke-linecap': 'round' });
        svg.appendChild(fatLine);
        // Muscle: rising.
        svg.appendChild(mk('path', { d: MUSCLE_FILL_D, fill: MUSCLE_COLOR, opacity: '0.08' }));
        var muscleLine = mk('path', { d: MUSCLE_LINE_D, fill: 'none', stroke: MUSCLE_COLOR, 'stroke-width': '2.6', 'stroke-linecap': 'round' });
        svg.appendChild(muscleLine);
        // Dots — explicit ask this round: ALL FOUR (both ends of both
        // lines) get the same look — white center, thin black outline,
        // bigger than before (was r=5 start / r=6 end, mixed colored
        // outlines/fills; now r=7 everywhere, stroke is near-black
        // (#111114, this app's standard near-black, not pure #000) and
        // thin (1.5, down from 2.5).
        var DOT_R = '7', DOT_STROKE = '#111114', DOT_STROKE_W = '1.5';
        var muscleStartDot = mk('circle', { cx: String(X0), cy: String(BOT_Y), r: DOT_R, fill: '#ffffff', stroke: DOT_STROKE, 'stroke-width': DOT_STROKE_W });
        var fatStartDot = mk('circle', { cx: String(X0), cy: String(TOP_Y), r: DOT_R, fill: '#ffffff', stroke: DOT_STROKE, 'stroke-width': DOT_STROKE_W });
        svg.appendChild(muscleStartDot);
        svg.appendChild(fatStartDot);
        // End dots: ride the tip of their own line as it draws, arriving
        // at the true end exactly when the draw finishes — explicit ask
        // ("must appear only when the line reaches them," not sit
        // pre-placed at the destination). Same getPointAtLength-per-frame
        // technique RESTART_GRAPH_ANIM_JS's single-line dot already uses,
        // just one per line here instead of one shared dot.
        var muscleEndDot = mk('circle', { cx: String(X0), cy: String(BOT_Y), r: DOT_R, fill: '#ffffff', stroke: DOT_STROKE, 'stroke-width': DOT_STROKE_W });
        var fatEndDot = mk('circle', { cx: String(X0), cy: String(TOP_Y), r: DOT_R, fill: '#ffffff', stroke: DOT_STROKE, 'stroke-width': DOT_STROKE_W });
        svg.appendChild(muscleEndDot);
        svg.appendChild(fatEndDot);

        // Draw-in animation — both lines draw left to right on load,
        // slowed down a lot (explicit ask — was 1400ms, way too fast).
        [fatLine, muscleLine].forEach(function(line){
          var total;
          try { total = line.getTotalLength(); } catch(e) { total = 400; }
          line.style.strokeDasharray = String(total);
          line.style.strokeDashoffset = String(total);
          line.__formpalTotal = total;
        });
        (function(){
          var start = null, DUR = 3200;
          function ease(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2; }
          function frame(ts){
            if (start === null) start = ts;
            var t = Math.min(1, (ts - start) / DUR);
            var e = ease(t);
            fatLine.style.strokeDashoffset = String(fatLine.__formpalTotal - fatLine.__formpalTotal * e);
            muscleLine.style.strokeDashoffset = String(muscleLine.__formpalTotal - muscleLine.__formpalTotal * e);
            try {
              var fp = fatLine.getPointAtLength(fatLine.__formpalTotal * e);
              fatEndDot.setAttribute('cx', String(fp.x)); fatEndDot.setAttribute('cy', String(fp.y));
              var mp = muscleLine.getPointAtLength(muscleLine.__formpalTotal * e);
              muscleEndDot.setAttribute('cx', String(mp.x)); muscleEndDot.setAttribute('cy', String(mp.y));
            } catch(err){}
            if (t < 1) requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        })();
        // Labels right-aligned to just inside the end dot's own x — explicit
        // ask: "match the reference image's whole look: circle sizes and
        // style, label text and placement, spacing." The old left-aligned
        // position (fixed x=230/250) sat at an arbitrary offset unrelated
        // to where the dot actually was; this reads the real end dot's x
        // every time and sits the label just above/below it with real
        // clearance from the card's right edge (X1=296 is close to the
        // 300-wide viewBox's edge, same as the reference's own end dots).
        [['Muscle', MUSCLE_COLOR, X1 - 8, TOP_Y - 16], ['Fat', FAT_COLOR, X1 - 8, BOT_Y + 24]].forEach(function(row){
          var txt = mk('text', { x: String(row[2]), y: String(row[3]), 'text-anchor': 'end', 'font-size': '15', 'font-weight': '800', 'font-family': 'Plus Jakarta Sans, Helvetica, sans-serif', fill: row[1] });
          txt.textContent = row[0];
          svg.appendChild(txt);
        });
        // X-axis labels — explicit ask: "Now" at the start, the real
        // projected goal date (GOAL_DATE_LABEL, same value the header
        // above uses) at the end. The obvious spot (bottom corners) is
        // already taken by the Muscle/Fat end labels above and below —
        // placed instead at the vertical MIDPOINT of the two lines'
        // range, pinned to the far left/right edges, which is clear space
        // on both rows (the lines are near TOP_Y/BOT_Y at the edges, not
        // the center). Can't fully verify the exact pixel fit without
        // seeing it on device — flag if it collides with anything.
        [['Now', X0, 'start'], [GOAL_DATE_LABEL, X1, 'end']].forEach(function(row){
          var txt = mk('text', { x: String(row[1]), y: String((TOP_Y + BOT_Y) / 2 + 4), 'text-anchor': row[2], 'font-size': '12', 'font-weight': '600', 'font-family': 'Plus Jakarta Sans, Helvetica, sans-serif', fill: '#9a9aa3' });
          txt.textContent = row[0];
          svg.appendChild(txt);
        });
        hit++;
      } else {
        // Fat loss swaps the line to the falling shape; muscle gain keeps the design's own rising line. Either way the start and end dots and the
        // target marker are put on the line's real first and last points.
        if (KIND === 'fat' && lineEl && fillEl) {
          lineEl.setAttribute('d', ${JSON.stringify(PR_LINE_D_DOWN)});
          fillEl.setAttribute('d', ${JSON.stringify(PR_FILL_D_DOWN)});
        }
        lineEl = lineEl || svg.querySelector('path[style*="pr-draw"]');
        if (lineEl) {
          placeAlong(lineEl, startDot, true);
          endPt = placeAlong(lineEl, endDot, false);
        }
      }
      window.__formpalPlaceTarget = placeTarget;
      placeTarget();
      svg.__formpalGraphDone = true;
      hit++;
    }

    // the target marker is placed again on every pass (and on resize / when the web font arrives): the badge's width can change after the first pass
    if (window.__formpalPlaceTarget) window.__formpalPlaceTarget();
    if (!window.__formpalTargetWired) {
      window.__formpalTargetWired = 1;
      window.addEventListener('resize', function(){ if (window.__formpalPlaceTarget) window.__formpalPlaceTarget(); });
      try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(function(){ if (window.__formpalPlaceTarget) window.__formpalPlaceTarget(); }); } catch (e) {}
    }

    // The "GOAL" info tile (5th tile added to the grid) is removed again —
    // explicit ask. If an earlier apply() pass already added it (a fast
    // re-render before this code updated), tear it back out.
    var oldGoalTile = document.getElementById('__formpalGoalTile');
    if(oldGoalTile && oldGoalTile.parentElement){ oldGoalTile.parentElement.removeChild(oldGoalTile); }

    // "How to reach your goal(s)" + "Why FormPal?" copy — literal-text
    // swaps against the artboard's own defaults, same technique as above.
    var swap = {
      'How to reach your goals:': 'How to reach your goal:',
      'Film your sets with the camera': 'Film every set so each rep counts',
      'Follow your weekly workout plan': MILESTONE_LINE,
      'Fix the weak points we flag': 'Follow your ' + DAYS + '-day plan',
      'Stay consistent week after week': 'Weigh in once a week',
      'Fix weak points and climb the ranks': 'See progress every week, even before the mirror does'
    };
    var leafAll=document.querySelectorAll('#dc-root div,#dc-root span,#dc-root p');
    for(var s=0;s<leafAll.length;s++){
      var le=leafAll[s]; if(le.children.length) continue;
      var lt=(le.textContent||'').trim();
      if(swap[lt] != null && lt !== swap[lt]){ le.textContent=swap[lt]; hit++; }
    }

    return hit>=3;
  }
  if(!apply()) [200,500,1000,2000,3500,5000].forEach(function(d){ setTimeout(apply,d); });
  else [1000,2500].forEach(function(d){ setTimeout(apply,d); });
})();
`;
}

// (Ari 2026-11-28, changed 2026-12-16) "Your info" on the plan page shows what he ACTUALLY answered: goal, where he trains, days per week and experience (onboarding
// never asks height or age; the session length tile is gone). The design's four tiles (weight, height, age, experience) become those four. A skipped answer
// shows "-". EVERY pencil opens the app's picker for that answer (editinfo:mainGoal / trainingLocation / daysPerWeek / experience).
// window.__prInfo(values) refreshes the values after an edit.
function planInfoValues(a: Record<string, any>): { goal: string; experience: string; where: string; days: string } {
  const mg = typeof a.mainGoal === 'string' ? a.mainGoal : '';
  const rc = mg.startsWith('Lose fat & build') || mg.startsWith('Tone up');
  const goal = mg.startsWith('Build muscle') ? 'Build muscle' : rc ? 'Lose fat & build muscle' : mg.startsWith('Lose fat') ? 'Lose fat' : '';
  const str = (v: any) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const d = (v: string) => v || '\u2013';
  return { goal: d(goal), experience: d(str(a.experience)), where: d(str(a.trainingLocation)), days: d(str(a.daysPerWeek)) };
}
function planInfoTilesJs(a: Record<string, any>): string {
  return `
(function(){
  var V = ${JSON.stringify(planInfoValues(a))};
  var ICONS = {
    goal: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"/><path d="M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z"/><circle cx="12" cy="12" r="1" fill="#111114"/>',
    where: '<path d="M3.5 10.5 12 4l8.5 6.5"/><path d="M5.5 9v10.5h13V9"/><path d="M10 19.5v-5h4v5"/>',
    days: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>'
  };
  var MAPL = { WEIGHT: ['GOAL', 'goal', 'mainGoal'], HEIGHT: ['TRAINS AT', 'where', 'trainingLocation'], AGE: ['DAYS / WEEK', 'days', 'daysPerWeek'], EXPERIENCE: ['EXPERIENCE', 'experience', 'experience'] };
  function icon(k){ return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#111114" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.85;display:block">' + ICONS[k] + '</svg>'; }
  function tiles(){
    var labs = document.querySelectorAll('#dc-root div'), found = 0;
    for (var i = 0; i < labs.length; i++) {
      var lb = labs[i]; if (lb.children.length) continue;
      var key = lb.getAttribute('data-pr-label') || (lb.textContent || '').trim();
      var m = MAPL[key]; if (!m) continue;
      var tile = lb.parentElement, val = lb.nextElementSibling; if (!tile || !val) continue;
      found++;
      if (!lb.getAttribute('data-pr-label')) {
        lb.setAttribute('data-pr-label', key); lb.textContent = m[0];
        var top = tile.firstElementChild, img = top && top.querySelector('img'), pen = top && top.querySelector('svg');
        if (img && m[1] !== 'experience') { var sp = document.createElement('span'); sp.innerHTML = icon(m[1]); img.parentNode.replaceChild(sp.firstChild, img); }
        if (pen) {
          pen.__wired = 1; // the page's own pencil wiring (typing in place) skips it
          // EVERY pencil opens the app's picker for that answer (a clean list to choose from): goal, where he trains, days a week, experience
          pen.setAttribute('data-f', m[2]);
          pen.style.setProperty('padding', '12px', 'important'); pen.style.setProperty('margin', '-12px', 'important'); pen.style.setProperty('box-sizing', 'content-box', 'important');
          pen.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); try { window.ReactNativeWebView.postMessage('__tap'); window.ReactNativeWebView.postMessage('editinfo:' + this.getAttribute('data-f')); } catch (e) {} }, true);
        }
      }
      val.setAttribute('data-pr-field', 'info-' + m[1]);
      if (val.textContent !== V[m[1]]) val.textContent = V[m[1]];
    }
    return found === 4;
  }
  // a tap on a pencil shows no black border: no outline, no tap highlight (the page's svg buttons showed the system focus ring)
  try { var st = document.createElement('style'); st.textContent = '#dc-root svg,#dc-root svg *{outline:none!important;-webkit-tap-highlight-color:transparent!important;-webkit-user-select:none!important;user-select:none!important;} #dc-root svg:focus,#dc-root svg:active,#dc-root *:focus{outline:none!important;box-shadow:none!important;}'; (document.head || document.documentElement).appendChild(st); } catch (e) {}
  window.__prInfo = function(v){ V = v; tiles(); };
  if (!tiles()) { var n = 0, iv = setInterval(function(){ if (tiles() || ++n > 60) clearInterval(iv); }, 50); }
  try { new MutationObserver(function(){ tiles(); }).observe(document.getElementById('dc-root') || document.body, { childList: true, subtree: true }); } catch (e) {}
})();
`;
}

const DURATION_YEARS: Record<string, number> = {
  '1-2 months': 1, '2-6 months': 1, '6-12 months': 1,
  '1-2 years': 2, '2-5 years': 3, '5-10 years': 7, '10+ years': 12,
};

// These real-design webview screens each ship their own CSS @keyframes
// entrance animation (rt-rise, fc-rise, gp-rise, al-rise/al-hero...), on
// top of the native fade every DC page already gets — explicit complaint:
// they should look like every other question screen's transition
// (everything together, no staggered per-element reveal), not play a
// second, staggered bespoke intro animation over it. Prepended to each of
// their inject functions below, via extraJsBeforeLoad.
//
// BUG FOUND (still reported, several rounds running): still staggering in
// on the 4 newest screens (notAlone/goodhandsv2/readytobuild/
// startingPoint). The single synchronous append below is correctly wired
// for all of them (confirmed by re-reading every call site), so the one
// remaining explanation is injectedJavaScriptBeforeContentLoaded's own
// known inconsistency — on some platform/webview versions it can run
// against a transient pre-navigation document rather than the one that
// ends up actually loading, in which case the appended <style> tag never
// makes it into the real page at all. Hedge: ALSO re-append on
// DOMContentLoaded, which still fires well before these elements' own
// animations (which start on load/paint, not on DOMContentLoaded) — this
// is NOT the same mistake as suppressing via plain injectedJavaScript
// (which runs after the FULL load event, by which point the animations
// have already started and visibly snap when frozen mid-flight).
const SUPPRESS_DC_ANIM_JS = `(function(){
  function suppress(){
    var s=document.createElement('style');
    s.textContent='#dc-root *{animation:none!important;-webkit-animation:none!important;}';
    (document.head||document.documentElement).appendChild(s);
  }
  suppress();
  document.addEventListener('DOMContentLoaded', suppress);
})();`;

// formconfidence.html — real design for the former native GuessSlider
// step. Fully self-contained (its own pointer drag logic, snaps to 3
// discrete states: 0/50/100) — no value is captured outside the WebView
// unless we read it back out. The rendered LABEL div's text is one of
// exactly 3 known strings (LABELS in the dc-script) that map 1:1 to the
// 0/50/100 value, so reading that text — watched live via
// MutationObserver, same as every value that can change without a full
// reload — and posting it through the SAME 'editvalue:field:value'
// channel planReady's pencil-edit already uses (see OnboardingWebScreen's
// onEditValue) keeps answers.formConfidence live with no new plumbing.
function formConfidenceInject(a: Record<string, any>): string {
  // Animation suppression is now applied via extraJsBeforeLoad at the
  // call site, before the page's own script ever runs.
  return `
(function(){
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  var VALS = { 'Not confident': 0, 'Somewhat confident': 50, 'Very confident': 100 };
  var last = null;
  var titleFixed = false;
  function fixTitle(){
    if (titleFixed) return;
    // BUG FOUND (device re-test, round 2): the whole #dc-root canvas gets
    // transform:scale(S) applied by the shared fit() function elsewhere in
    // this page's injected JS (S = min(1, vw/390, vh/844) for fitBothKeys
    // screens like this one — almost always <1 on a real device, since the
    // fixed 844pt artboard height is usually taller than the actual space
    // left for the WebView under the native progress-bar header). That
    // scale applies to EVERYTHING inside #dc-root, including any font-size
    // this function sets — so the previous round's "font-size: 32px" was
    // correct in the DOM but rendered smaller than 32 true px on screen,
    // which is exactly "still too small" even though the fix "worked."
    // Fix: read the REAL applied scale off #dc-root's own transform style
    // and divide the target sizes by it, so the POST-scale rendered size
    // matches the native question header's actual 32px/38px/6px exactly,
    // on any device/scale factor.
    var root = document.getElementById('dc-root');
    var scale = 1;
    if (root) {
      var m = /scale\(([^)]+)\)/.exec(root.style.transform || '');
      if (m) { var sv = parseFloat(m[1]); if (sv > 0) scale = sv; }
    }
    // This artboard has its OWN fake progress bar baked in above the
    // title (a thin rounded track, separate from FormPal's real native
    // one drawn in the header on top of this WebView) — that extra bar's
    // height was pushing the question down, reported as "doesn't sit
    // directly under the progress bar like the other questions." Hide
    // just the track itself, not its parent row (the parent row also
    // holds this artboard's own back-chevron icon as a sibling — hiding
    // the whole row would take that with it too).
    var fakeBar = document.querySelector('#dc-root div[style*="border-radius: 999px"][style*="background: #ececf0"]');
    if (fakeBar) fakeBar.style.setProperty('display', 'none', 'important');
    // Title: match the native question header exactly — fontSize 32,
    // lineHeight 38, same -0.8 letter-spacing, same tight 6px top gap
    // under the (real) progress bar (s.qq / s.qBlock in the native
    // question screens) — this artboard's own title was smaller (30px)
    // and sat lower (22px top padding), BEFORE accounting for the scale
    // compensation above.
    var all = document.querySelectorAll('#dc-root div');
    for (var i=0;i<all.length;i++){
      var el = all[i];
      if (el.children.length) continue;
      var t = (el.textContent||'').trim();
      if (t === 'How confident are you in your form?') {
        // Size confirmed good at 36px now — don't touch it, explicit ask.
        // Position still needs to move UP (14px top padding overshot from
        // the previous "move it down more" round) — pulled back to 4px,
        // tighter than even the original native-match 6px, to sit right
        // under the progress bar like the other questions.
        el.style.setProperty('font-size', (36 / scale) + 'px', 'important');
        el.style.setProperty('line-height', (42 / scale) + 'px', 'important');
        el.style.setProperty('letter-spacing', (-0.8 / scale) + 'px', 'important');
        var wrap = el.parentElement;
        if (wrap) wrap.style.setProperty('padding', (4 / scale) + 'px ' + (24 / scale) + 'px 0', 'important');
        titleFixed = true;
        break;
      }
    }
  }
  function apply(){
    fixTitle();
    var all=document.querySelectorAll('#dc-root div');
    for(var i=0;i<all.length;i++){
      var el=all[i]; if(el.children.length) continue;
      var t=(el.textContent||'').trim();
      if(VALS[t]!=null){
        if(VALS[t]!==last){ last=VALS[t]; post('editvalue:formConfidence:'+encodeURIComponent(String(last))); }
        return true;
      }
    }
    return false;
  }
  if(!apply()) [200,500,1000,2000,3500,5000].forEach(function(d){ setTimeout(apply,d); });
  var root = document.getElementById('dc-root') || document.body;
  var mo = new MutationObserver(function(){ apply(); });
  mo.observe(root, { childList: true, subtree: true, characterData: true });
})();
`;
}

// goalpace.html — real design for the new 'goalPace' step. Fully
// self-contained (its own drag logic + animated gait icons for 3 presets:
// relaxed/balanced/aggressive, continuous 0.25-1.5x multiplier). The
// rendered rate number (e.g. "1.0", "0.85") is the ONLY plain decimal
// div on the whole screen, matched by shape rather than exact string
// since it's continuous, not a fixed set of defaults — watched live and
// posted as answers.pace through the same editvalue: channel.
function goalPaceInject(a: Record<string, any>): string {
  // Animation suppression is now applied via extraJsBeforeLoad at the
  // call site, before the page's own script ever runs.
  return `
(function(){
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  var last = null;
  function apply(){
    var all=document.querySelectorAll('#dc-root div');
    for(var i=0;i<all.length;i++){
      var el=all[i]; if(el.children.length) continue;
      var t=(el.textContent||'').trim();
      if(/^\\d\\.\\d{1,2}$/.test(t)){
        if(t!==last){ last=t; post('editvalue:pace:'+encodeURIComponent(t)); }
        return true;
      }
    }
    return false;
  }
  if(!apply()) [200,500,1000,2000,3500,5000].forEach(function(d){ setTimeout(apply,d); });
  var root = document.getElementById('dc-root') || document.body;
  var mo = new MutationObserver(function(){ apply(); });
  mo.observe(root, { childList: true, subtree: true, characterData: true });
})();
`;
}

// goodhands.html (the thankYou appState screen) — new subtext per explicit
// copy change, replacing its real default privacy line.
// allowcamera.html's own "OK"/"Don't Allow" buttons are a COSMETIC fake iOS
// dialog (its allow() handler just does window.location.href to a
// nonexistent local prototyping page — never a real permission request).
// Explicit ask: "Allow camera must trigger the real iOS camera permission."
// Intercepts both taps before the artboard's own handler/href-navigation
// fires, and tells RN to show the REAL system dialog instead — see
// ALLOW_CAMERA_EXTRA_JS's onMessage branch below for the expo-camera call.
const ALLOW_CAMERA_EXTRA_JS = `
(function(){
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  document.addEventListener('click', function(ev){
    var t = (ev.target && ev.target.textContent || '').trim();
    if (t === 'OK' || t === "Don't Allow") {
      ev.preventDefault();
      ev.stopPropagation();
      post('requestCameraPermission');
    }
  }, true);
})();
`;

function readyToTrainInject(workoutName: string | null, workoutMeta: string | null): string {
  const MAP: Record<string, string> = {};
  if (workoutName) MAP['Full body'] = workoutName;
  if (workoutMeta) MAP['38 min · 4 exercises'] = workoutMeta;
  return `
(function(){
  var MAP = ${JSON.stringify(MAP)};
  function apply(){
    var hit=0;
    var all=document.querySelectorAll('#dc-root div,#dc-root span');
    for(var i=0;i<all.length;i++){
      var el=all[i]; if(el.children.length) continue;
      var t=(el.textContent||'').trim();
      if(Object.prototype.hasOwnProperty.call(MAP,t)){ el.textContent = MAP[t]; hit++; }
    }
    return hit;
  }
  if(!apply()){ [100,300,700].forEach(function(d){ setTimeout(apply,d); }); }
})();
`;
}

function thankYouInject(): string {
  const MAP: Record<string, string> = {
    'Your privacy matters to us. Your workout videos are only used to check your form, and we never sell or share your data.':
      // (Ari 2026-11-28) it comes right before Apple Health: say so
      'Connect Apple Health so FormPal can track your weight and workouts.',
  };
  // Animation suppression is now applied via extraJsBeforeLoad at the
  // call site, before the page's own script ever runs.
  return `
(function(){
  var MAP = ${JSON.stringify(MAP)};
  function apply(){
    var hit=0;
    var all=document.querySelectorAll('#dc-root div,#dc-root span');
    for(var i=0;i<all.length;i++){
      var el=all[i]; if(el.children.length) continue;
      var t=(el.textContent||'').trim();
      if(MAP[t]!=null && t!==MAP[t]){ el.textContent=MAP[t]; hit++; }
    }
    return hit>=1;
  }
  if(!apply()) [200,500,1000,2000,3500,5000].forEach(function(d){ setTimeout(apply,d); });
  var root = document.getElementById('dc-root') || document.body;
  var mo = new MutationObserver(function(){ apply(); });
  mo.observe(root, { childList: true, subtree: true, characterData: true });
})();
`;
}

// The 4 pre-paywall pages are Claude-Design artboards — FIXED 390-wide
// canvases. Scale #dc-root to the WebView width (never up past 1×), pin it
// to the top, and let the browser scroll whatever overflows the viewport —
// so a design a bit taller than the screen just scrolls a little rather
// than being clipped or fighting the user. Also posts 'rendered' once the
// artboard has actually painted, so the fade-in doesn't happen over a
// still-unpacking page (the "jitter").
const DC_PAGE_KEYS: (keyof typeof ONB_HTML)[] = [
  'generatePlan', 'planReady', 'trialTimeline', 'paywall',
  // The redesigned rank + graph pages are the same 390-wide #dc-root format.
  'strengthAssessment', 'rankReveal',
  // Real-design replacements for former native placeholder/component
  // screens — same 390×844 #dc-root format as everything else here.
  'giveVsWithout', 'giveRealisticTarget', 'formConfidence', 'thankYou', 'goalPace',
  'giveGoodHands', 'notAlone', 'readyToBuild', 'startingPoint', 'meetCue', 'giftOffer',
  'welcomeToFormPal', 'howFormPalWorks', 'allowCamera', 'readyToTrain',
];
// NOTE: no bare "Next" — strengthassesment's in-card "Next exercise" button
// must NOT advance the whole flow.
// FOUND THE ACTUAL "Continue does nothing" bug on the rank-reveal-wheel:
// "See my route" is rankReveal.html's own default CTA label — real text,
// keep it even though Recovery Route (the screen that originally also
// used that phrase) is now removed from the flow entirely.
// "Generate plan" added for readytobuild.html — confirmed by direct file
// extraction that's its real CTA label, not covered by any existing
// pattern above (would have silently been a dead "Continue does nothing"
// button otherwise, same bug class as the rankReveal one noted above).
const DC_CTA_RE = "^(Continue|See my plan|See plan|See my potential|See my route|Get my rank|Unlock my full plan|Unlock my plan|Unlock|Start my 3-day|Start my 3\\u2011day|Start my free trial|Start free trial|Start free|Done|Get started|Let.s do it|Let.s go|Let.s get started|I.m in|Generate plan|Claim my gift)\\b";
const DC_PAGE_INJECT = `
(function () {
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  // Belt-and-suspenders viewport (also set pre-load) — see VIEWPORT_JS.
  try{
    var _mv=document.querySelector('meta[name=viewport]');
    if(!_mv){ _mv=document.createElement('meta'); _mv.name='viewport'; (document.head||document.documentElement).appendChild(_mv); }
    _mv.setAttribute('content','width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
  }catch(e){}
  var RE = new RegExp(${JSON.stringify(DC_CTA_RE)}, 'i');
  function hasDcClick(el){
    if(!el.attributes) return false;
    for(var k=0;k<el.attributes.length;k++){
      var nm=el.attributes[k].name;
      if(nm==='onclick' || nm.indexOf('on-click')>=0 || nm.indexOf('onClick')>=0) return true;
    }
    return false;
  }
  function clickable(el){
    for(var i=0; el && i<8; i++, el=el.parentElement){
      var r = el.getAttribute && el.getAttribute('role');
      // DC artboards bind their CTA as a <div sc-camel-on-click="{{ ... }}">
      // — no BUTTON/A, no cursor:pointer inline. Without matching that
      // attribute, tapping "Continue" on the rank reveal did nothing and
      // the user was stuck.
      if(el.tagName==='BUTTON' || el.tagName==='A' || r==='button' || hasDcClick(el) || (el.style && el.style.cursor==='pointer')) return el;
    }
    return null;
  }
  // A CTA counts only if it's actually on screen and tappable RIGHT NOW —
  // generatePlan keeps its "See my plan" button in the DOM the whole time,
  // hidden/disabled until the progress finishes; tapping the empty space
  // near it was firing 'advance' early.
  function live(el){
    for(var i=0; el && i<5; i++, el=el.parentElement){
      var cs=getComputedStyle(el);
      if(cs.display==='none' || cs.visibility==='hidden') return false;
      if(cs.pointerEvents==='none') return false;
      if(parseFloat(cs.opacity||'1') < 0.35) return false;
    }
    return true;
  }
  document.addEventListener('click', function(e){
    var c = clickable(e.target);
    if(!c) return;
    var r=c.getBoundingClientRect();
    if(r.width<24 || r.height<16 || !live(c)) return;
    var t=(c.textContent||'').replace(/\\s+/g,' ').trim();
    if (RE.test(t)) { post('__tap'); post('advance'); }
  }, true);

  // Plan-ready: the little pencil icons are cursor:pointer svgs with no
  // handler. Tapping one makes that row's value editable IN PLACE (the same
  // little box, cursor in it, type a new value) — no separate screen.
  // 'experience' has fixed options so it still opens the option picker.
  function commitEdit(sp, field){
    if(!sp.__editing) return;
    sp.__editing=false;
    sp.contentEditable='false';
    sp.style.removeProperty('outline');
    sp.style.removeProperty('background');
    sp.style.removeProperty('border-radius');
    sp.style.removeProperty('padding');
    var raw=(sp.textContent||'').trim();
    if(raw==='–') raw='';   // nothing typed over the dash
    if(field==='weight'){
      var num=(raw.match(/[0-9.]+/)||[''])[0];
      sp.textContent=num ? Math.round(parseFloat(num))+' lb' : '–';
      post('editvalue:weight:'+encodeURIComponent(num));
    } else if(field==='age'){
      var a=(raw.match(/[0-9]+/)||[''])[0];
      sp.textContent=a || '–';
      post('editvalue:age:'+encodeURIComponent(a));
    } else {
      sp.textContent=raw || '–';
      post('editvalue:height:'+encodeURIComponent(raw));
    }
  }
  function startEdit(sp, field){
    if(sp.__editing) return;
    sp.__editing=true;
    sp.contentEditable='true';
    sp.setAttribute('inputmode', field==='height' ? 'text' : 'numeric');
    sp.style.setProperty('outline','2px solid #2E7DFF','important');
    sp.style.setProperty('background','#eef4ff','important');
    sp.style.setProperty('border-radius','6px','important');
    sp.style.setProperty('padding','1px 5px','important');
    sp.focus();
    try{ var r=document.createRange(); r.selectNodeContents(sp); var se=window.getSelection(); se.removeAllRanges(); se.addRange(r); }catch(e){}
    if(!sp.__editWired){
      sp.__editWired=1;
      sp.addEventListener('blur', function(){ commitEdit(sp, field); });
      sp.addEventListener('keydown', function(ev){ if(ev.key==='Enter'){ ev.preventDefault(); sp.blur(); } });
    }
  }
  function wireEdits(){
    var svgs=document.querySelectorAll('svg[style*="cursor: pointer"],svg[style*="cursor:pointer"]');
    var n=0;
    for(var i=0;i<svgs.length;i++){
      var sv=svgs[i];
      if(sv.__wired){ n++; continue; }
      sv.__wired=1;
      // Find this row's value element. Old planReady used span.sc-interp;
      // the new one (planisreadynow) renders values as plain text, so also
      // accept the nearest leaf whose text has a value shape.
      function valueShape(t){
        return /^[0-9]{1,3}\\s?(lb|kg)$/i.test(t) || (t.indexOf('"')>=0 && t.indexOf("'")>=0)
            || /^[0-9]{1,3}$/.test(t) || /^(Beginner|Some experience|Intermediate|Advanced)$/.test(t);
      }
      function isField(e){ return !!(e.getAttribute && e.getAttribute('data-pr-field') && e.getAttribute('data-pr-field') !== 'goal'); }
      var host=sv.parentElement, sp=null;
      for(var p=0;p<6 && host && !sp;p++,host=host.parentElement){
        var c=host.querySelector && host.querySelector('span.sc-interp');
        if(c){ sp=c; break; }
        var leaves=host.querySelectorAll ? host.querySelectorAll('div,span,p') : [];
        for(var q=0;q<leaves.length;q++){
          if(leaves[q].children.length) continue;
          if(valueShape((leaves[q].textContent||'').trim()) || isField(leaves[q])){ sp=leaves[q]; break; }
        }
      }
      if(!sp){ continue; }
      var v=(sp.textContent||'').trim();
      var field = isField(sp) ? sp.getAttribute('data-pr-field') : /lb|kg/i.test(v) ? 'weight' : (v.indexOf('"')>=0 ? 'height' : (/^[0-9]{1,3}$/.test(v) ? 'age' : 'experience'));
      sv.style.setProperty('padding','12px','important');
      sv.style.setProperty('margin','-12px','important');
      sv.style.setProperty('box-sizing','content-box','important');
      (function(f, span){
        sv.addEventListener('click', function(ev){
          ev.preventDefault(); ev.stopPropagation(); post('__tap');
          if(f==='experience'){ post('editinfo:experience'); return; }
          startEdit(span, f);
        }, true);
      })(field, sp);
      n++;
    }
    return n>=3;
  }

  var W=390;
  var s=document.createElement('style');
  s.textContent='html{background:#ffffff!important;}'
    + 'body{margin:0!important;padding:0!important;background:#ffffff!important;display:block!important;overflow-x:hidden!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch!important;}'
    // Start hidden — revealed only after fit() has settled a stable scale,
    // so the user never sees the artboard paint at 1:1 and then visibly
    // shrink ("quickly zooms out for a sec").
    + '#dc-root{position:relative!important;margin:0 auto!important;width:'+W+'px!important;transform-origin:top center!important;opacity:0!important;}'
    + '#dc-root.__dcshow{opacity:1!important;}'
    // Perf: backdrop-filter + mask-image are the two big WebView repaint
    // killers on these artboards (frosted pills, faded scroll edges). Drop
    // them — the pills already carry a solid-ish rgba fill, so they stay
    // readable, and the scroll wheel / tap animations stop stuttering.
    // (NOT on the pages that are drawn with them: window.__dcKeepFx, set before load for the trial reminder, the paywall and the gift offer)
    + (window.__dcKeepFx ? '' : '*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}')
    + (window.__dcKeepFx ? '' : '[style*="mask-image"],[style*="mask:"]{-webkit-mask-image:none!important;mask-image:none!important;-webkit-mask:none!important;mask:none!important;}')
    // Momentum scrolling on any inner scroller (the rank rows / assessment
    // wheel), and no big blurred shadows repainting on the moving pieces.
    + '[style*="overflow-x"],[style*="overflow-y"],[style*="overflow:"],[style*="overflow-scrolling"]{-webkit-overflow-scrolling:touch!important;}'
    + '#dc-root [style*="filter: blur"],#dc-root [style*="filter:blur"]{filter:none!important;}'
    // Keep the CTA label on one line — but DON'T touch its box. (An earlier
    // blanket rule on every border-radius:999px element blew the CTA pills
    // up and turned the "SAVE 55%" badge into a giant circle.)
    + '#dc-root [style*="height: 58px"][style*="999px"],#dc-root [style*="height: 54px"][style*="999px"]{white-space:nowrap!important;}'
    // The generating-plan progress bar renders 12px thick — trim it a bit.
    + '#dc-root [style*="height: 12px"][style*="999px"]{height:18px!important;}'
    + '#dc-root [style*="height: 12px"][style*="999px"]>*{height:18px!important;}'
    // generatePlan step rows: keep every label on ONE line so a longer one
    // ("Building your workout plan") can't wrap and shove the layout.
    + '#dc-root div[style*="font-size: 15.5px"][style*="flex: 1"]{white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;font-size:13.5px!important;}';
  (document.head||document.documentElement).appendChild(s);

  // Freeze looping decorative animations (drifting blobs, spinning rays,
  // breathing glows). They force continuous compositing the whole time the
  // user is trying to scroll. Static, they still look fine. One-shot
  // transitions (CTA slide-in, rank reveal, row rise-in) are left alone.
  // Runs ONCE, ~1.2s in — after the artboard's entrance animations finish,
  // so it isn't doing a getComputedStyle walk while they're playing.
  // Page-specific tidy-ups that are easier to do by matching rendered text
  // than by prop: hide the paywall's own "✕" close chip (we use the native
  // Restore control), relabel the plan-ready CTA, hide the fake "9:41"
  // status bar every one of these exports bakes in (duplicates/overlaps
  // the real device status bar), and hide the fake back-circle+progress-
  // track header row the 5 real-design webview steps (plan comparison,
  // realistic target, form confidence, goal pace, thank-you/privacy) draw
  // INSIDE their own canvas — redundant with the native progress header
  // (STEPS screens) and/or the native floating back button
  // (OnboardingWebScreen renders one on every DC page regardless).
  function polish(){
    var all=document.querySelectorAll('#dc-root div,#dc-root span,#dc-root button');
    for(var i=0;i<all.length;i++){
      var el=all[i]; if(el.children.length) continue;
      var t=(el.textContent||'').trim();
      if(t==='\\u2715' || t==='\\u2716' || t==='\\u00d7'){ el.style.setProperty('display','none','important'); }
      else if(t==='Unlock my full plan' || t==='Unlock my plan'){ el.textContent='Continue'; }
      // (Ari 2026-11-28) the rank reveal's button: "See my plan", not "See my route"
      else if(t==='See my route'){ el.textContent='See my plan'; }
      // visibility:hidden, NOT display:none — these fake rows occupy space
      // the artboard's OWN layout was designed around (the status bar row
      // reserves the real notch area; the fake header row is what pushes
      // the real content down below where the native progress header
      // sits). Collapsing them with display:none pulled everything up
      // into/behind the native status bar and header — that was the
      // actual cause of "everything is too high, text overlaps the
      // header" on these screens. visibility:hidden keeps the same empty
      // space, just invisible.
      else if(t==='9:41'){ if(el.parentElement) el.parentElement.style.setProperty('visibility','hidden','important'); }
    }
    // BUG FOUND: goalpace.html and formconfidence.html's back chevron is
    // a DIFFERENT SVG path ("M13 8H3M7 3.6 2.8 8 7 12.4") than the one
    // used everywhere else in this app ("M10 3 5 8l5 5") — confirmed by
    // direct extraction. The old single-path selector never matched
    // these two at all, so their fake header was never hidden — that's
    // the actual cause of the duplicate-header bug persisting on exactly
    // those two screens (plan comparison, realistic target and thank-you
    // all use the OTHER path and were already fixed by the same code).
    var CHEVRON_PATHS = ['M10 3 5 8l5 5', 'M13 8H3M7 3.6 2.8 8 7 12.4'];
    var chevron = null;
    for(var cp=0; cp<CHEVRON_PATHS.length && !chevron; cp++){
      chevron = document.querySelector('#dc-root svg path[d="'+CHEVRON_PATHS[cp]+'"]');
    }
    if(chevron){
      // closest('div') lands on the 38-40px back-CIRCLE itself; its own
      // parent is the row that also holds the progress-track sibling —
      // confirmed via a sibling matching the track's own style (thin,
      // pill-radius bar), not a fragile offsetTop/offsetHeight guess.
      var circle=chevron.closest('div');
      var row=circle && circle.parentElement;
      if(row){
        var hasTrack=false;
        for(var ci=0; ci<row.children.length; ci++){
          var cstyle=(row.children[ci].getAttribute('style')||'');
          if(/height:\\s*[234]px/.test(cstyle) && /border-radius:\\s*999px/.test(cstyle)){ hasTrack=true; break; }
        }
        if(hasTrack) row.style.setProperty('visibility','hidden','important');
      }
    }
  }

  var calmDone=false;
  function calmAnims(){
    if(calmDone) return 0;
    calmDone=true;
    var all=document.querySelectorAll('#dc-root *'), k=0;
    for(var i=0;i<all.length;i++){
      try{
        var cs=getComputedStyle(all[i]);
        if(cs.animationIterationCount && cs.animationIterationCount.indexOf('infinite')>=0){
          // Keep long marquees (the paywall image carousel is a 46s linear
          // loop). Only freeze the short decorative pulses/drifts/spins.
          var dur=parseFloat(cs.animationDuration||'0');
          if(dur>=18) continue;
          // the Cue orb breathes, glows and drifts everywhere else in the app: do not freeze it (Ari 2026-11-25: the paywall's orb looked like the old, still one)
          if(all[i].closest && all[i].closest('[style*="hm-orb"]')) continue;
          all[i].style.setProperty('animation','none','important'); k++;
        }
      }catch(e){}
    }
    return k;
  }
  var lastS=-1, H=844;
  function fit(){
    var root=document.getElementById('dc-root'); if(!root) return;
    var vw=window.innerWidth||W, vh=window.innerHeight||H;
    var rh=Math.max(root.scrollHeight||0, H);
    // (2026-12-16) __dcFillHeight (Meet Cue): do NOT zoom the page out. The 844 px artboard is made exactly as tall as the screen instead, so the title, the text and
    // Continue stay full size and only the phone picture (the flexible part of the page) gives up the height
    if(window.__dcFillHeight){
      var art=window.__dcArtEl && window.__dcArtEl.isConnected ? window.__dcArtEl : null, kids=art ? [] : root.querySelectorAll('div');
      for(var q=0;q<kids.length && q<12;q++){ var st=kids[q].getAttribute('style')||''; if(/width:\\s*390px/.test(st) && /height:\\s*844px/.test(st)){ art=kids[q]; break; } }
      if(art){
        window.__dcArtEl=art;
        var th=Math.max(560, vh-(window.__dcFitReserve||0)); art.style.setProperty('height', th+'px', 'important'); rh=th;
        // the phone picture (a fixed 540 x 316 box) is what shrinks: by exactly the height the screen is short of the 844 artboard (CSS zoom: its layout shrinks too)
        var ph=null, ds=art.querySelectorAll('div');
        for(var w=0;w<ds.length;w++){ var ps=ds[w].getAttribute('style')||''; if(/height:\\s*540px/.test(ps) && /width:\\s*316px/.test(ps)){ ph=ds[w]; break; } }
        if(ph){ var k=Math.max(0.55, Math.min(1, (540-(844-th))/540)); if(ph.__zk!==k){ ph.__zk=k; ph.style.setProperty('zoom', String(k), 'important'); } }
      }
    }
    // Default: fit to WIDTH, full readable size, scroll the overflow.
    // window.__dcFitBoth (set by the per-page inject for the one-screen
    // pages) instead shrinks to fit the height too, so everything — the
    // grey line under the CTA included — is visible with no scrolling.
    // (2026-11-28) __dcFitMax caps the size (Meet Cue: zoomed out so its big phone picture and Continue both fit), __dcFitReserve keeps that much free at the bottom
    var S = window.__dcFitBoth ? Math.min(window.__dcFitMax || 1, vw/W, (vh - (window.__dcFitReserve || 0))/rh) : Math.min(1, vw/W);
    if(Math.abs(S-lastS)>=0.002){ lastS=S; root.style.setProperty('transform','scale('+S+')','important'); }
    // +28 tail padding so the grey footnote under the CTA is never clipped
    // by a too-tight body height.
    // (2026-11-27) not on the paywall (window.__dcNoTail): there the page must never be taller than the screen, so it can never scroll or move
    document.body.style.setProperty('height', Math.ceil(rh*S + (window.__dcNoTail ? 0 : 28))+'px','important');
  }
  function painted(){
    var r=document.getElementById('dc-root');
    return !!(r && r.children && r.children.length) && !document.documentElement.classList.contains('sc-dc-streaming');
  }
  var n=0, done=false, drawing=false;
  // (Ari 2026-11-28: "never show a page until it's fully drawn") the page is reported drawn only when it is laid out at its final size, tidied (polish),
  // its fonts are in and every picture on it is decoded, and two frames have been painted. The pages are loaded ahead of time, hidden, so this wait is
  // never seen; it only makes sure that what appears is the finished page (no late icons, no text changing, no zoom).
  function whenDrawn(go){
    if(drawing) return; drawing=true;
    try{ fit(); polish(); }catch(e){}
    var imgs=[].slice.call(document.querySelectorAll('#dc-root img'));
    var waits=imgs.map(function(im){ return (im.decode ? im.decode() : Promise.resolve()).catch(function(){}); });
    if(document.fonts && document.fonts.ready) waits.push(document.fonts.ready.catch(function(){}));
    var fired=false, fire=function(){ if(fired) return; fired=true; try{ fit(); polish(); }catch(e){} requestAnimationFrame(function(){ requestAnimationFrame(go); }); };
    Promise.all(waits).then(fire, fire);
    setTimeout(fire, 1500); // a picture that never decodes cannot hold the page forever
  }
  function reveal(){
    if(done) return;
    done=true;
    var r=document.getElementById('dc-root');
    if(r) r.classList.add('__dcshow');
    post('rendered');
    // Do the DOM tidy-ups AFTER the reveal is posted so they don't delay the
    // fade start.
    setTimeout(polish, 0);
    setTimeout(function(){ fit(); wireEdits(); calmAnims(); polish(); }, 900);
    setTimeout(polish, 2000);
    // Belt-and-suspenders: a MutationObserver re-runs polish() on every
    // DOM change too, same robust pattern used elsewhere in this file —
    // the fixed 0/900/2000ms schedule alone has looked sufficient in
    // testing but costs nothing extra to also cover here.
    var polishRoot = document.getElementById('dc-root') || document.body;
    var polishMo = new MutationObserver(function(){ polish(); });
    polishMo.observe(polishRoot, { childList: true, subtree: true });
  }
  // Polling tighter (80ms, was 150ms) — the white-before-content gap is
  // real WebView HTML/font/asset load time, not eliminable outright, but
  // catching painted() sooner shrinks it directly. Same total time
  // budget otherwise (n>10 bump doubled to match the faster interval).
  (function wait(){
    fit();
    if(painted() || n>20){ whenDrawn(reveal); return; }
    if(n++<80) setTimeout(wait, 80);
  })();
  // Backstop: never stuck hidden (the pages load ahead of time, so this is not seen)
  setTimeout(reveal, 3000);
  window.addEventListener('resize', fit);
  true;
})();
`;

// NONE of the Claude-Design artboards ship a <meta name="viewport">. Without
// one, iOS WKWebView lays the page out in a 980px world and then shrink-to-
// fits it — so a 390px artboard renders at ~40% size ("not zoomed in", huge
// margins) AND every blur/shadow is composited at a fractional scale (the
// low FPS). Forcing width=device-width makes it lay out 1:1 at native scale.
const VIEWPORT_JS = `(function(){try{
  var m=document.querySelector('meta[name=viewport]');
  if(!m){ m=document.createElement('meta'); m.name='viewport'; (document.head||document.documentElement).appendChild(m); }
  m.setAttribute('content','width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
}catch(e){}})(); true;`;

// One-screen pages: fit to the screen height too so nothing needs scrolling.
const FIT_BOTH_INJECT = `window.__dcFitBoth=1;`;
// (Ari 2026-11-28) Meet Cue: its phone picture was too big and Continue was cut off. Fit to the screen, a little smaller still (at most 88%), and keep 20px free
// at the bottom. Set before the page loads, so the very first layout is already the final size.
const MEET_CUE_FIT_JS = 'window.__dcFillHeight=1;window.__dcFitReserve=0;window.__dcNoTail=1;';

// Pages that are DRAWN with backdrop blur / masks (see DC_PAGE_INJECT): they keep them. Set BEFORE the page loads.
const KEEP_FX_KEYS: string[] = ['trialTimeline', 'paywall', 'giftOffer'];
const KEEP_FX_JS = 'window.__dcKeepFx=1;';

// Paywall and gift offer (Ari 2026-11-22): (1) the design's own round X chip is hidden (it stayed on screen under the native X: two X buttons), the native
// glass BACK button replaces it; (2) the page colour continues behind the artboard, so there is no pale strip down both sides when the artboard is scaled
// to fit a shorter phone. (The feature list scrolling under the faded footer is the design itself, left as it is.)
// Paywall and gift offer (Ari 2026-11-22 / 25): the design's own X chip is hidden (the standard glass back button replaces it), the page colour continues behind the
// artboard (no pale strips), and on the PAYWALL: the Cue orb is the shared one (lib/cueOrb.ts), and the feature list does not show everything at once any more.
// The list is the design's scroll list under a faded footer. It now starts at "as well as" (the rows after it are hidden), and about 5 s after the paywall appears
// (the app calls window.__pwAutoScroll) the rest fades in while the list scrolls down smoothly by itself. A touch on the list cancels the wait and shows it all.
// Paywall and gift offer: the design's own X chip is hidden (the standard glass back button replaces it), the page colour continues behind the artboard (no pale
// strips), and on the PAYWALL: the Cue orb is the shared one (the SAME style rules the Home tab uses, lib/cueOrb.ts, re-applied here after the page has loaded and no
// longer frozen), and the feature list does not show everything at once: it starts at "as well as" (the rows after it are hidden by PAYWALL_EARLY_JS), and about 5 s
// after the paywall appears (the app calls window.__pwAutoScroll) the rest fades in while the list scrolls down SLOWLY and smoothly by itself (6 s). A touch on the
// list cancels the wait and shows it all.
const PAYWALL_TIDY_JS = `(function(){
  var st=document.createElement('style');
  st.textContent='#dc-root a[aria-label="Close"]{visibility:hidden!important;pointer-events:none!important;}' + ${JSON.stringify(CUE_ORB_CSS)};
  (document.head||document.documentElement).appendChild(st);
  // the page's own background also lives on a fixed layer far bigger than the screen, so whatever is drawn beyond the page (an overscroll, the sides on a wide phone) is the
  // page's colour, never white
  (function backdrop(){
    var n=0;
    (function mk(){
      var r=document.getElementById('dc-root'); var d=r&&r.querySelector('div[style*="width: 390px"]'); var b=d&&d.style&&d.style.background;
      if(!b){ if(n++<40) setTimeout(mk,100); return; }
      if(document.getElementById('__pw_bg')) return;
      var e=document.createElement('div'); e.id='__pw_bg'; e.style.cssText='position:fixed;left:-600px;right:-600px;top:-600px;bottom:-600px;z-index:-1;pointer-events:none;background:'+(window.__pwWhite ? '#ffffff' : b)+';background-size:100% 100%;background-repeat:no-repeat;';
      document.body.appendChild(e);
    })();
  })();
  st.textContent += 'html,body{overscroll-behavior:none!important;}';
  // (Ari 2026-11-27) THE PAYWALL: (1) ONE background, edge to edge: the design's page had a faint blue / green glow and a grey-blue footer, and the sides of a wide
  // phone showed that glow stretched, which did not match: now the page, its footer fade and everything around it are the same plain white. (2) The whole page
  // never scrolls or moves: only the list inside it does (the app also turns the web view's own scrolling off for the paywall).
  var PW_WHITE = '#ffffff', tries2 = 0;
  (function white(){
    var r=document.getElementById('dc-root'); var d=r&&r.querySelector('div[style*="width: 390px"]');
    if(!d){ if(tries2++<40) setTimeout(white,100); return; }
    if(!r.querySelector('[data-scroll]')) return;   // only the paywall (the gift offer keeps its own page colour)
    window.__pwWhite = 1;
    st.textContent += '#dc-root div[style*="width: 390px"][style*="height: 844px"]{background:'+PW_WHITE+'!important;}'
      + '#dc-root div[style*="rgba(246,247,250,0)"],#dc-root div[style*="rgba(246, 247, 250, 0)"]{background:linear-gradient(180deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0.97) 22%,#ffffff 100%)!important;}'
      + 'html,body{overflow:hidden!important;height:100%!important;}';
    var h=document.documentElement.style; h.setProperty('background',PW_WHITE,'important'); document.body.style.setProperty('background','transparent','important');
    var e=document.getElementById('__pw_bg'); if(e) e.style.background=PW_WHITE;
    window.scrollTo(0,0);
  })();
  var tries=0;
  (function bg(){
    var r=document.getElementById('dc-root'); var d=r&&r.querySelector('div[style*="width: 390px"]');
    var b=d&&d.style&&d.style.background;
    if(window.__pwWhite) return;
    if(b){ var h=document.documentElement.style; h.setProperty('background',b,'important'); h.setProperty('background-repeat','no-repeat','important'); h.setProperty('background-size','100% 100%','important'); h.setProperty('background-attachment','fixed','important'); document.body.style.setProperty('background','transparent','important'); return; }
    if(tries++<40) setTimeout(bg,100);
  })();
  var late=[], scr=null, timer=null, raf=0;
  function findList(){
    scr=document.querySelector('#dc-root [data-scroll]'); if(!scr) return false;
    var lab=Array.prototype.find.call(scr.querySelectorAll('div,span'),function(e){ return !e.children.length && (e.textContent||'').trim()==='as well as'; });
    if(!lab) return false;
    var row=lab; while(row.parentElement && row.parentElement!==scr) row=row.parentElement;
    if(!row.parentElement) return false;
    var sib=row.nextElementSibling; late=[]; while(sib){ late.push(sib); sib=sib.nextElementSibling; }
    late.forEach(function(e){ e.setAttribute('data-pw-late','1'); });
    ['touchstart','wheel','mousedown'].forEach(function(ev){ scr.addEventListener(ev,function(){ if(timer){clearTimeout(timer);timer=null;} if(raf){cancelAnimationFrame(raf);raf=0;} cancelled=true; stopGlide(); showLate(); },{passive:true}); });
    return late.length>0;
  }
  function showLate(){ if(scr) scr.setAttribute('data-pw-shown','1'); }
  function hideLate(){ if(scr) scr.removeAttribute('data-pw-shown'); }
  var lt=0; (function wait(){ if(!findList() && lt++<60) setTimeout(wait,100); })();
  function ease(t){ return -(Math.cos(Math.PI*t)-1)/2; }
  // SMOOTH (Ari 2026-11-27: "works, but feels choppy"). Stepping scrollTop from a timer moved the list in whole pixels at times that do not line up with the
  // screen's frames: at the slow start and end of the ease it stood still for a frame, then jumped a pixel. Now the list's rows GLIDE with one CSS transform
  // transition (the same eased curve), which the WebView runs on its compositor at the screen's own frame rate (60 or 120 fps) with sub-pixel steps and no
  // JavaScript per frame; at the end the real scroll position is set to the same place and the transform removed, so nothing visibly moves. A touch stops it
  // exactly where it is.
  var GLIDE_CURVE='cubic-bezier(0.37,0,0.63,1)';   // the CSS twin of ease() (ease-in-out sine)
  var glide=null;
  function rows(){ return scr ? Array.prototype.slice.call(scr.children) : []; }
  function setRows(tr, tf){ rows().forEach(function(k){ k.style.setProperty('transition', tf, 'important'); k.style.setProperty('transform', tr, 'important'); k.style.setProperty('will-change', tr==='none' ? 'auto' : 'transform', 'important'); }); }
  function offsetNow(){ var k=rows()[0]; if(!k) return 0; try{ var m=new DOMMatrixReadOnly(getComputedStyle(k).transform); return -m.m42; }catch(e){ return 0; } }
  function stopGlide(){
    if(!glide) return; var g=glide; glide=null; clearTimeout(g.end);
    var off=offsetNow();
    setRows('none', 'opacity 1200ms ease');
    scr.scrollTop=g.from+off;
    running=false;
  }
  // THE AUTO-SCROLL (Ari 2026-11-25: it was not happening on his phone). More robust now: it can be asked for any number of times (a second call while it is waiting or
  // running changes nothing), it finds the list itself if the page was not ready yet, it steps with a plain timer on the clock (requestAnimationFrame can be paused while
  // the page is hidden in the pool), and it tells the app what it does (pwscroll:...) so the log shows it.
  function say(m){ try{ window.ReactNativeWebView.postMessage('pwscroll:'+m); }catch(e){} }
  var startedAt=0, running=false, cancelled=false;
  window.__pwAutoScroll=function(){
    var now=Date.now();
    if(startedAt && now-startedAt<14000){ say('asked again, ignored (already '+(running?'scrolling':'waiting')+')'); return; }
    startedAt=now; running=false; cancelled=false;
    if(timer){ clearTimeout(timer); timer=null; } if(raf){ cancelAnimationFrame(raf); raf=0; }
    if(!scr) findList();
    if(scr){ scr.scrollTop=0; }
    hideLate();
    say('asked: the list '+(scr?'was found (scrolls '+Math.round(scr.scrollHeight-scr.clientHeight)+' px)':'is NOT found yet')+', waiting 5 s');
    timer=setTimeout(function begin(){
      timer=null;
      if(!scr) findList();
      if(!scr){ say('no list to scroll'); return; }
      showLate();
      var from=scr.scrollTop, to=Math.max(0,scr.scrollHeight-scr.clientHeight), t0=Date.now(), dur=6000;
      if(to<=2){ say('nothing to scroll (the list fits)'); return; }
      running=true; say('scrolling '+Math.round(to-from)+' px over 6 s (one compositor transition, eased)');
      var dist=to-from;
      setRows('translate3d(0,0,0)', 'opacity 1200ms ease');
      void scr.offsetHeight;   // the start position is drawn first, so the transition has a start
      setRows('translate3d(0,'+(-dist)+'px,0)', 'transform '+dur+'ms '+GLIDE_CURVE+', opacity 1200ms ease');
      glide={ from: from, to: to, end: setTimeout(function(){
        if(!glide) return; glide=null;
        setRows('none', 'opacity 1200ms ease');
        scr.scrollTop=to;
        running=false; say('done');
      }, dur+40) };
    },5000);
  };
  true;
})();`;

// Runs BEFORE the paywall page loads: the rows after "as well as" are hidden from the very first paint (they used to show until the page's own script found them and poked
// out under the plan cards). PAYWALL_TIDY_JS reveals them (data-pw-shown) when the list starts to scroll.
const PAYWALL_EARLY_JS = `(function(){
  if (window.__pwEarly) return; window.__pwEarly = 1;
  window.__dcNoTail = 1;   // (2026-11-27) the paywall page is exactly the screen's height: nothing to scroll
  var CSS = '#dc-root [data-scroll]:not([data-pw-shown]) > div:last-child{opacity:0!important;}#dc-root [data-scroll] > div:last-child{transition:opacity 1200ms ease!important;}';
  function add(){ if (document.getElementById('__pw_early')) return; var h = document.head || document.documentElement; if (!h) return; var s = document.createElement('style'); s.id = '__pw_early'; s.textContent = CSS; h.appendChild(s); }
  add(); try { new MutationObserver(add).observe(document, { childList: true, subtree: true }); } catch (e) {}
})(); true;`;

// Trial reminder (Ari 2026-11-25): the title is just "We'll remind you before your trial ends." (the first line, "You're ready to start training!", is hidden), and the
// choice is REPORTED to the app ("remindpick:2" / "remindpick:1") so the real notification can be scheduled (lib/trialReminder.ts).
const TRIAL_TIDY_JS = `(function(){
  var t=0;
  (function tidy(){
    var r=document.getElementById('dc-root'); var done=false;
    if(r){ var all=r.querySelectorAll('div'); for(var i=0;i<all.length;i++){ var e=all[i]; if(!e.children.length && (e.textContent||'').trim()==='You\\'re ready to start training!'){ e.style.setProperty('display','none','important'); done=true; } } }
    if(!done && t++<80) setTimeout(tidy,100);
  })();
  document.addEventListener('click',function(ev){
    var el=ev.target;
    for(var i=0;el && i<8;i++,el=el.parentElement){
      var m=/^Remind me (\\d) days? before$/.exec((el.textContent||'').trim());
      if(m){ try{ window.ReactNativeWebView.postMessage('remindpick:'+m[1]); }catch(e){} return; }
    }
  },true);
  true;
})();`;

// generatePlan is a timed "generating…" beat. It shows its own "See my
// plan" CTA when the progress finishes — the user taps that. NO auto-
// advance (the screen was skipping itself).
// generateplan.html's loading heading cycles through its own internal
// STEPS array (baked into its dc-script, not prop-driven), so "Calculating
// your rank..." only appears briefly near 100% and keeps getting
// overwritten by the component's own re-renders — a one-shot text replace
// loses that race. Watch it with a MutationObserver instead, same fix as
// the goal-route screen used for its own "text flashes, then changes"
// bug earlier this session. The checklist label ("Rank projection") is static
// (set once, doesn't re-render), so a plain retry-schedule replace is fine
// for that one.
const GENERATE_PLAN_INJECT = `
window.__dcFitBoth=1;
(function(){
  function swapHeading(root){
    var els = (root || document).querySelectorAll('#dc-root div,#dc-root span,#dc-root p');
    for (var i=0;i<els.length;i++){
      var el=els[i]; if (el.children.length) continue;
      var t=(el.textContent||'').trim();
      if (t === 'Calculating your rank...') { el.textContent = 'Mapping your goal date...'; }
      else if (t === 'Rank projection') { el.textContent = 'Goal timeline'; }
    }
  }
  swapHeading();
  var root = document.getElementById('dc-root') || document.body;
  var mo = new MutationObserver(function(){ swapHeading(root); });
  mo.observe(root, { childList: true, subtree: true, characterData: true });
  [200,500,1000,2000,3500,5000,7000,8500].forEach(function(d){ setTimeout(function(){ swapHeading(); }, d); });
})();
`;

// (round 9) THE TOP BAR IS PART OF THE PAGE. Drawing it natively above the page and moving it from the page's scroll messages could never be exact (a message
// per frame always trails the page, so it jittered and drifted over the text on a fast flick). Now the back button and the progress bar are built INSIDE the page
// (an absolutely placed element at the top of the document), so they scroll as part of it, on the same frame, with nothing to lag or drift. Tapping back posts
// 'onbback'. The page fills the bar from __onbSetProgress. (The trial reminder, the paywall and the gift offer keep their native header: another window owns them.)
const ONB_INPAGE_HEADER_EXCLUDE: string[] = ['trialTimeline', 'paywall', 'giftOffer'];
// (Ari 2026-11-25) NO BACK BUTTON AND NO PROGRESS BAR from "we're building your plan" onward: no going back once the plan is being built.
// (Save your progress and Try for free are native screens: see their own files. The paywall and the gift offer keep their own header: it is how you leave them.)
const ONB_NO_HEADER_KEYS: string[] = ['generatePlan', 'planReady', 'trialTimeline'];
function onbHeaderJs(progress: number | null, dark: boolean): string {
  return `(function(){
  var DARK = ${dark ? 'true' : 'false'}, P0 = ${progress == null ? 'null' : progress};
  function build(){
    if (!document.body) return null;
    var h = document.getElementById('__onb_hdr');
    if (h) return h;
    h = document.createElement('div'); h.id = '__onb_hdr';
    // top: 12px = where the native bar sat (the web view already starts below the status bar). (Ari 2026-11-27) FIXED: the bar and the back button stay put when
    // the page scrolls (no moving, no fading)
    h.style.cssText = 'position:fixed;top:12px;left:0;right:0;height:34px;z-index:2147483000;display:flex;align-items:center;padding:0 20px;box-sizing:border-box;pointer-events:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;';
    // (Ari 2026-11-25) the BACK BUTTON is real Liquid Glass again, drawn natively over the page (a web page cannot draw glass); only the progress bar is part of the page.
    // This spacer is the back button's box, so the bar starts where it always did.
    var b = document.createElement('div'); b.style.cssText = 'flex:none;width:34px;height:34px;pointer-events:none;';
    h.appendChild(b);
    var w = document.createElement('div'); w.id = '__onb_prog_wrap'; w.style.cssText = 'flex:1;padding:0 12px;display:' + (P0 == null ? 'none' : 'block') + ';';
    var t = document.createElement('div'); t.style.cssText = 'height:4px;background:rgba(17,24,39,0.08);border-radius:2px;overflow:hidden;';
    var f = document.createElement('div'); f.id = '__onb_prog'; f.style.cssText = 'height:4px;background:#111114;border-radius:2px;width:' + ((P0 || 0) * 100) + '%;';
    t.appendChild(f); w.appendChild(t); h.appendChild(w);
    document.body.appendChild(h);
    return h;
  }
  window.__onbSetProgress = function(p){ var f = document.getElementById('__onb_prog'), w = document.getElementById('__onb_prog_wrap'); if (!f || !w) return; if (p == null) { w.style.display = 'none'; return; } w.style.display = 'block'; f.style.width = (p * 100) + '%'; };
  build();
  // the page's own script may rebuild the body: put the bar back if it went
  if (!window.__onbHdrWatch) { window.__onbHdrWatch = setInterval(build, 400); try { new MutationObserver(function(){ if (!document.getElementById('__onb_hdr')) build(); }).observe(document.documentElement, { childList: true, subtree: false }); } catch (e) {} }
})(); true;`;
}

// (2026-11-27) A page that is mounted but NOT on screen (the pool keeps the next pages loaded) pauses all its CSS animations, so it does not spend the phone's
// time animating things nobody sees while the visible page (building your plan, the goal graph) animates. It resumes when it comes on screen.
const ONB_PAUSE_JS = `(function(){
  window.__onbPause = function(p){
    try { if (window.__onbClock) window.__onbClock(!!p); } catch (e) {}
    try { if (!p) { window.__onbHold = false; if (window.__onbGo) window.__onbGo(); } } catch (e) {}
    try {
      var s = document.getElementById('__onb_pause');
      if (p) { if (!s) { s = document.createElement('style'); s.id = '__onb_pause'; s.textContent = '*,*::before,*::after{animation-play-state:paused!important;}'; (document.head || document.documentElement).appendChild(s); } }
      else if (s) { s.parentNode.removeChild(s); }
    } catch (e) {}
  };
})(); true;`;

// (Ari 2026-11-28: "every page must appear instantly") Every design page is now loaded AHEAD of time, hidden (OnbWebDeck). A page loaded hidden must not
// play its entrance or run its own timeline while nobody sees it (the "building your plan" bar is a 9 s requestAnimationFrame timeline; the rank reveal reel
// spins on one): this runs BEFORE the page's own scripts and
//   - freezes the page's clock: performance.now() and the time requestAnimationFrame hands its callbacks stand still while the page is hidden, and carry on
//     from where they were when it is shown (so a timeline that started while hidden starts at 0 when it is shown)
//   - pauses every CSS animation from the very start (the same rule ONB_PAUSE_JS uses, put in before any element exists)
// window.__onbPause(false) (ONB_PAUSE_JS) undoes both the moment the page is shown.
function onbEarlyPauseJs(startPaused: boolean): string {
  return `(function(){
  if (window.__onbClock) return;
  var realNow = performance.now.bind(performance), realRaf = window.requestAnimationFrame.bind(window);
  var paused = ${startPaused ? 'true' : 'false'}, pausedAt = realNow(), lost = 0;
  function now(){ return (paused ? pausedAt : realNow()) - lost; }
  try { performance.now = now; } catch (e) {}
  window.requestAnimationFrame = function(cb){ return realRaf(function(){ cb(now()); }); };
  window.__onbClock = function(p){ if (p === paused) return; if (p) pausedAt = realNow(); else lost += realNow() - pausedAt; paused = p; };
  // a page driven by its own timers (Meet Cue's typing demo) cannot be frozen: it waits for window.__onbGo() (the design file starts itself from it when this flag is set)
  window.__onbHold = paused;
  if (paused) {
    var put = function(){ try { if (document.getElementById('__onb_pause')) return; var s = document.createElement('style'); s.id = '__onb_pause'; s.textContent = '*,*::before,*::after{animation-play-state:paused!important;}'; (document.head || document.documentElement).appendChild(s); } catch (e) {} };
    put(); document.addEventListener('DOMContentLoaded', function(){ if (paused) put(); });
  }
})(); true;`;
}

// (round 8, NOT USED since 2026-11-27: the back button stays fixed) Reported how far the page had scrolled.
const ONB_SCROLL_REPORT_JS = `(function(){
  if (window.__onbScroll) return; window.__onbScroll = 1;
  var last = 0, raf = 0, val = 0;
  document.addEventListener('scroll', function(e){
    var t = e.target, v;
    if (t === document || t === document.documentElement || t === document.body) v = window.scrollY || (document.scrollingElement && document.scrollingElement.scrollTop) || 0;
    else { if (!t || (t.clientHeight || 0) < window.innerHeight * 0.5) return; v = t.scrollTop || 0; }
    val = Math.round(v);
    if (raf) return;
    raf = requestAnimationFrame(function(){ raf = 0; if (val !== last) { last = val; try { window.ReactNativeWebView.postMessage('onbscroll:' + val); } catch (err) {} } });
  }, true);
})(); true;`;

function OnboardingWebScreen({ htmlKey, onAdvance, onBack, onEditInfo, onEditValue, onStrengthVals, onCustomMessage, topInset, progress, extraJs: extraJsProp, extraJsBeforeLoad, poolActive, htmlOverride, onDrawn, enterAnim, liveJs, interactive: interactiveProp }: {
  htmlKey: keyof typeof ONB_HTML;
  onAdvance: () => void;
  onBack: () => void;
  onEditInfo?: (field: string) => void;
  onEditValue?: (field: string, value: string) => void;
  // Escape hatch for the rare screen whose postMessage isn't one of the
  // generic ones below — currently just allowCamera's 'requestCameraPermission'.
  onCustomMessage?: (msg: string) => void;
  // strengthAssessment only — see STRENGTH_CAPTURE_JS. Fires with the
  // running { pushup:{reps}, pullup:{reps}, squat:{reps}, deadlift:{weight,reps} }
  // map every time it changes.
  onStrengthVals?: (vals: Record<string, any>) => void;
  topInset: number;
  // 0-1 fraction through the WHOLE onboarding flow (not just the question
  // steps) — same track/fill the native question header uses, so every
  // screen in the flow (questions, rank run, post-rank, pre-paywall) shows
  // the exact same progress bar in the exact same position. Omit only for
  // screens truly outside the normal flow.
  progress?: number;
  extraJs?: string;
  // Runs via injectedJavaScriptBeforeContentLoaded (before the page's own
  // scripts execute), unlike extraJs above (which runs after load). Only
  // for stashing a window global the artboard's own script reads on mount —
  // see rankRevealPreloadJs for the one user of this so far.
  extraJsBeforeLoad?: string;
  // Pool mode: when defined, this screen is one of several kept mounted at
  // once (DcPagePool). It absolute-fills, only the active one is visible /
  // interactive, and only the active one shows its back button.
  poolActive?: boolean;
  // planReady only — pre-loaded, token-replaced HTML text (see DcPagePool)
  // used as the WebView's source instead of the static require()'d asset,
  // so per-user text ({{HEADER}}/{{SUBLINE}}) is baked in before the page
  // ever renders rather than searched-and-replaced in the DOM after.
  htmlOverride?: string;
  // (2026-11-28, OnbWebDeck) told once the page is fully drawn (its 'rendered', or a fallback reveal)
  onDrawn?: () => void;
  // the same fade + slide the question screens use (animTrans), for a page that IS a question step; the back button is not inside it (real glass)
  enterAnim?: { opacity: Animated.Value; translateX: Animated.Value };
  // injected again every time it changes after the page has loaded (planReady's "Your info" after an edit)
  liveJs?: string;
  // a page can be on screen but not take part (it is held on screen while the next page finishes drawing): it then ignores its buttons
  interactive?: boolean;
}) {
  const inPool = poolActive !== undefined;
  const interactive = interactiveProp ?? (inPool ? !!poolActive : true);
  const interactiveRef = useRef(interactive); interactiveRef.current = interactive;
  const startedHidden = useRef(inPool && !poolActive).current;
  const [drawn, setDrawn] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const [headerOn, setHeaderOn] = useState(false);   // the header (back button, Restore) shows from 450 ms on: a plain switch, never an animated opacity (real glass)
  useEffect(() => { if (inPageHeaderRef.current) webRef.current?.injectJavaScript('window.__onbSetProgress && window.__onbSetProgress(' + (progress == null ? 'null' : progress) + '); true;'); }, [progress]); // eslint-disable-line react-hooks/exhaustive-deps
  const inPageHeaderRef = useRef(!ONB_INPAGE_HEADER_EXCLUDE.includes(htmlKey) && !ONB_NO_HEADER_KEYS.includes(htmlKey));
  // (Ari 2026-11-27) the back button stays FIXED in place like the progress bar: no fading or moving when the page scrolls (the scroll reporting is gone too:
  // it sent a message across to the app on every scrolled frame)
  const webRef = useRef<WebView>(null);
  // the paywall list scrolls by itself about 5 s after the paywall APPEARS (the page was loaded earlier, hidden, in the pool)
  useEffect(() => {
    if (htmlKey !== 'paywall') return;
    if (inPool && !poolActive) return;
    // asked 3 times (0.35 s, 1.8 s, 3.5 s after the paywall appears): the page may still be loading; the page ignores a second ask while it is already waiting or scrolling
    const ask = () => webRef.current?.injectJavaScript('(function(){ if (window.__pwAutoScroll) { window.__pwAutoScroll(); } else { try { window.ReactNativeWebView.postMessage("pwscroll:the page function is not there yet"); } catch (e) {} } })(); true;');
    console.log('[PAYWALL] the paywall appeared: asking the page to start the 5 s auto-scroll');
    const ts = [setTimeout(ask, 350), setTimeout(ask, 1800), setTimeout(ask, 3500)];
    return () => ts.forEach(clearTimeout);
  }, [htmlKey, inPool, poolActive]);
  // BUG FOUND (explicit ask: "tell me what's actually causing the white
  // screen"): for standalone (non-pooled) screens, this container used to
  // start at full opacity (1) IMMEDIATELY on mount — painting its own
  // solid white/`#f4f4f2` background instantly — while the WebView content
  // itself stayed invisible (the separate `fade` value below, 0 until the
  // page loads and the injected JS successfully finds/replaces its real
  // data) until `reveal()` fires. THAT gap — blank white container up
  // front, real content popping in some number of hundred ms later — IS
  // the white screen. An earlier round deliberately split these into two
  // values because animating them as a SECOND fade on top of the content's
  // own fade read as a glitch (a visible two-step reveal). Fix: reuse the
  // SAME Animated.Value for both — one single opacity transition, so the
  // container and its content become visible at the literal same instant
  // (also directly satisfies "every element must appear at the same
  // moment" — there's only one fade left to desync from anything).
  const poolContainerFade = useRef(new Animated.Value(poolActive ? 1 : 0)).current;
  const containerFade = inPool ? poolContainerFade : fade;
  const shown = useRef(false);
  const [webReady, setWebReady] = useState(false);

  // a pool page that is not on screen pauses its animations; on screen they run (and again once the page has loaded: the bundle may rebuild the head)
  useEffect(() => {
    if (!inPool) return;
    webRef.current?.injectJavaScript('window.__onbPause && window.__onbPause(' + (poolActive ? 'false' : 'true') + '); true;');
  }, [poolActive, webReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!webReady || !liveJs) return;
    webRef.current?.injectJavaScript(liveJs + '\ntrue;');
  }, [liveJs, webReady]);
  // (2026-11-28) a page in the pool is on screen the INSTANT it is active and drawn: no fade of its own (a question step gets the question transition via
  // enterAnim), and never before it is drawn (that was the white screen: the page's white box shown while its content was still loading)
  useEffect(() => {
    if (inPool) containerFade.setValue(poolActive && drawn ? 1 : 0);
  }, [poolActive, drawn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // planReady's goal-graph line/badge draw in via a CSS animation that
    // fires once on load — which happens during generatePlan's prewarm,
    // while this page is invisible in the pool. By the time the user
    // actually sees it (poolActive flips true), the animation already
    // finished and the graph reads as static. Restart it right when the
    // page becomes visible instead of relying on the one-shot load fire.
    if (inPool && poolActive && htmlKey === 'planReady') {
      webRef.current?.injectJavaScript(RESTART_GRAPH_ANIM_JS);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); // the plan is ready
    }
  }, [poolActive]); // eslint-disable-line react-hooks/exhaustive-deps

  const reveal = () => {
    if (shown.current) return;
    shown.current = true;
    if (inPool) fade.setValue(1);
    else Animated.timing(fade, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    setDrawn(true);
    onDrawn?.();
  };
  // The back button is its own thing now — it fades in on a fixed timer from
  // mount, on EVERY web screen (rank run, the 4 pre-paywall pages, the
  // paywall), whether or not the page ever posts 'rendered'. The user should
  // never be stuck without a way back.
  useEffect(() => {
    const b = setTimeout(() => {
      setHeaderOn(true);
    }, 450);
    return () => clearTimeout(b);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Fallback page reveals — 'rendered' is the fast path, but never leave the
  // page hidden if it doesn't arrive.
  useEffect(() => {
    if (!webReady) return;
    // Tightened again — still reported as a visible white flash before
    // every new (non-pooled) webview screen. This reduces the WORST-CASE
    // wait once the page has already fired its load event, but can't
    // eliminate the gap entirely: a cold WebView mount is still genuinely
    // blank for some amount of time before its own content paints, no
    // matter how fast this fallback fires. The pool (DcPagePool, the last
    // 3 pre-paywall pages) has ZERO flash because those pages are already
    // mounted and painted ahead of time — true "enters exactly like a
    // native screen" parity for the REST of the webview screens needs that
    // same prewarm treatment, not just a shorter timer here.
    const t = setTimeout(reveal, DC_PAGE_KEYS.includes(htmlKey) ? 400 : 200);
    return () => clearTimeout(t);
  }, [webReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const hard = setTimeout(reveal, 2200); // absolute backstop from mount
    return () => clearTimeout(hard);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const isDcPage = DC_PAGE_KEYS.includes(htmlKey);
  const noHeader = ONB_NO_HEADER_KEYS.includes(htmlKey);
  const inPageHeader = !ONB_INPAGE_HEADER_EXCLUDE.includes(htmlKey) && !noHeader;   // (round 9) the back button + progress bar live inside the page
  // the strip above the page (under the status bar) is the page's own top colour, not white: the page fills to the top of the screen (Ari 2026-11-25)
  // (Ari 2026-11-27) the paywall is one plain white background edge to edge (its page is made white too, PAYWALL_TIDY_JS)
  const pageBg = htmlKey === 'giftOffer' ? '#f4f4f7' : '#ffffff';
  const baseInject = isDcPage ? DC_PAGE_INJECT : ONBOARDING_WEB_INJECT;
  // planReady stays width-fit (its info rows scroll). Everything else fits
  // to height too so the whole artboard — CTA + "Replay" / footnote under
  // it — is on screen with no scrolling.
  const fitBothKeys = [
    'trialTimeline', 'paywall', 'strengthAssessment', 'rankReveal',
    'giveVsWithout', 'giveRealisticTarget', 'formConfidence', 'thankYou', 'goalPace',
    'giveGoodHands', 'notAlone', 'readyToBuild', 'startingPoint',
    // (Ari 2026-11-28) Meet Cue: zoomed out so the phone picture is smaller and Continue is fully on screen, no scrolling
    'meetCue',
  ];
  const dcExtra =
    htmlKey === 'generatePlan' ? GENERATE_PLAN_INJECT :
    htmlKey === 'paywall' || htmlKey === 'giftOffer' ? ((fitBothKeys.includes(htmlKey) ? FIT_BOTH_INJECT : '') + '\n' + PAYWALL_TIDY_JS + (htmlKey === 'paywall' ? '\n' + paywallExtrasJs() : '')) :
    htmlKey === 'trialTimeline' ? (FIT_BOTH_INJECT + '\n' + TRIAL_TIDY_JS) :
    fitBothKeys.includes(htmlKey) ? FIT_BOTH_INJECT :
    undefined;
  const strengthExtra = htmlKey === 'strengthAssessment' ? STRENGTH_CAPTURE_JS : undefined;
  const extraJs = [extraJsProp, dcExtra, strengthExtra].filter(Boolean).join('\n') || undefined;
  // REAL GLASS CANNOT LIVE INSIDE A VIEW WHOSE OPACITY IS ANIMATED (Ari 2026-11-25: the back button was still not liquid glass: it sat inside the page's fading container and
  // inside its own fade-in, both animated opacity, so the system drew a flat disc). The page fades; the header is a sibling of it and has no animated opacity at all.
  return (
    <View pointerEvents={inPool && !poolActive ? 'none' : 'auto'} style={inPool ? StyleSheet.absoluteFillObject : { flex: 1 }}>
    <Animated.View
      pointerEvents={inPool && !poolActive ? 'none' : 'auto'}
      style={{ ...StyleSheet.absoluteFillObject, backgroundColor: isDcPage ? pageBg : '#f4f4f2', opacity: containerFade }}
    >
      {!isDcPage && <AppBackground />}
      <Animated.View style={[{ flex: 1, marginTop: topInset, opacity: enterAnim ? Animated.multiply(fade, enterAnim.opacity) : fade }, enterAnim ? { transform: [{ translateX: enterAnim.translateX }] } : null]}>
        <WebView
          ref={webRef}
          source={htmlOverride != null ? { html: htmlOverride } : (ONB_HTML[htmlKey] as any)}
          originWhitelist={['*']}
          injectedJavaScriptBeforeContentLoaded={isDcPage ? (inPool ? onbEarlyPauseJs(startedHidden) + '\n' : '') + VIEWPORT_JS + '\n' + CUE_ORB_JS + '\n' + (KEEP_FX_KEYS.includes(htmlKey) ? KEEP_FX_JS + '\n' : '') + (htmlKey === 'paywall' ? PAYWALL_EARLY_JS + '\n' : '') + (htmlKey === 'meetCue' ? MEET_CUE_FIT_JS + '\n' : '') + (extraJsBeforeLoad ?? '') : undefined}
          injectedJavaScript={(extraJs ? baseInject + '\n' + extraJs : baseInject) + '\n' + (inPageHeader ? onbHeaderJs(progress ?? null, !isDcPage) + '\n' : '') + (inPool ? ONB_PAUSE_JS : '')}
          onLoadEnd={() => setWebReady(true)}
          onMessage={(e) => {
            const m = e.nativeEvent.data;
            if (m === 'rendered') { reveal(); return; }
            // a page that is loaded ahead of time (hidden) or held on screen for a moment never moves the flow: only the page he is on does
            if (!interactiveRef.current && (m === 'onbback' || m === 'advance' || m === 'skip' || m === 'requestCameraPermission' || m.indexOf('editinfo') === 0)) return;
            if (m === 'onbback') { Haptics.selectionAsync(); onBack(); return; }
            if (m === '__tap' || m === '__tick') { Haptics.selectionAsync(); return; }
            if (m === 'rendered') { reveal(); return; }
            if (m === 'cameralist') { Haptics.selectionAsync(); appRouter.push('/camera-exercises' as any); return; }
            if (m.indexOf('openurl:') === 0) { Haptics.selectionAsync(); void Linking.openURL(m.slice(8)).catch(() => {}); return; }
            if (m.indexOf('pwscroll:') === 0) { console.log('[PAYWALL] auto-scroll: ' + m.slice(9)); return; }
            if (m.indexOf('remindpick:') === 0) { setTrialReminderPick(Number(m.slice(11))); return; }
            if (m.indexOf('editinfo') === 0) { onEditInfo?.(m.split(':')[1] || 'weight'); return; }
            if (m.indexOf('editvalue:') === 0) {
              const parts = m.split(':');
              onEditValue?.(parts[1] || 'weight', decodeURIComponent(parts[2] || ''));
              return;
            }
            if (m.indexOf('savals:') === 0) {
              try { onStrengthVals?.(JSON.parse(m.slice('savals:'.length))); } catch (e) {}
              return;
            }
            if (m === 'requestCameraPermission') { onCustomMessage?.(m); return; }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (m === 'advance' || m === 'skip') onAdvance();
          }}
          style={{ flex: 1, backgroundColor: isDcPage ? pageBg : 'transparent' }}
          opaque={isDcPage}
          // (Ari 2026-11-27) the paywall page itself never scrolls or moves: only its list scrolls (a scroller inside the page)
          scrollEnabled={htmlKey !== 'paywall'}
          // The paywall and the gift offer do NOT rubber-band (Ari 2026-11-25: scrolling the whole screen showed white at the bottom and on the sides): the page is one
          // full screen with its own inner list, so there is nothing to bounce. Everything else keeps its bounce.
          bounces={isDcPage && htmlKey !== 'paywall' && htmlKey !== 'giftOffer'}
          alwaysBounceHorizontal={false}
          alwaysBounceVertical={isDcPage && htmlKey !== 'paywall' && htmlKey !== 'giftOffer'}
          decelerationRate="normal"
          nestedScrollEnabled
          overScrollMode="never"
          setSupportMultipleWindows={false}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          javaScriptEnabled
          domStorageEnabled
          // Re-disabled specifically for rankReveal, temporarily — the
          // champion-icon proportion fix and the cache re-enable landed in
          // the SAME round, so "still looks squished" right after turning
          // caching back on is more likely the WebView serving an
          // already-cached pre-fix response than the fix not having taken.
          // Back to plain `cacheEnabled` once that's confirmed either way.
          cacheEnabled={htmlKey !== 'rankReveal'}
        />
      </Animated.View>
    </Animated.View>
      {/* Absolute + anchored to the top of THIS screen — an RN View defaults
          to position:relative, so when the wrapper was a plain flow child
          after the flex:1 WebView its absolute child was being measured from
          the bottom of the screen and pushed off. In pool mode only the
          active page shows its back control. */}
      {(inPool && !poolActive) ? null : (
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 80 }} testID="onb-header">
      {(htmlKey === 'paywall' || htmlKey === 'giftOffer') ? (
        // Paywall and gift offer: the standard glass BACK button top-left, inside a clear glass bubble so it can be seen on the light page (Ari 2026-11-25).
        // The paywall also has a plain grey "Restore" top-right. Both stay exactly where they are when the page scrolls. NO progress bar here.
        headerOn ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top: topInset + 8, left: 0, right: 0, zIndex: 80, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}
        >
          {/* the standard real glass back button, exactly the camera Finish pill's glass (components/StandardGlass.tsx), made a little bigger and given a soft shadow and a hairline
              edge OUTSIDE the glass so it can be seen on the light page. No glass inside glass. */}
          <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 9, shadowOffset: { width: 0, height: 3 } }}>
            <GlassBackButton onPress={() => { Haptics.selectionAsync(); onBack(); }} scheme="standard" />
          </View>
          {htmlKey === 'paywall' ? (
            <TouchableOpacity
              onPress={() => { Haptics.selectionAsync(); Alert.alert('Restore purchases', 'No previous subscription found on this Apple ID.'); }}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={{ paddingRight: 4 }}
            >
              <Text style={web.restoreTxt}>Restore</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        ) : null
      ) : (noHeader || !headerOn) ? null : (
        <View
          pointerEvents="box-none"
          // Same top offset the native question header's back button lands at (insets.top + that row's own 12px paddingVertical). Real glass, drawn natively
          // over the page; it stays FIXED where it is when the page scrolls (Ari 2026-11-27), like the progress bar. The progress bar is part of the page (or, on a
          // native page, drawn here).
          style={{ position: 'absolute', top: topInset + 12, left: 0, right: 0, zIndex: 80 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 }}>
            <OnbBackButton onPress={() => { Haptics.selectionAsync(); onBack(); }} scheme={isDcPage ? 'light' : 'dark'} />
            {!inPageHeader && progress != null && (
              <View style={{ flex: 1, paddingHorizontal: 12 }}>
                <View style={s.pt}><View style={[s.pf, { width: `${progress * 100}%` }]} /></View>
              </View>
            )}
          </View>
        </View>
      )}
      </View>
      )}
    </View>
  );
}

const web = StyleSheet.create({
  backCircle: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  restoreTxt: { fontSize: 13, fontWeight: '600', color: '#6e6e77', letterSpacing: -0.1 },
  // On the white DC pages: a clean light chip, not a heavy dark blob.
  backCircleDc: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.10)', ...({ boxShadow: '0px 2px 8px rgba(0,0,0,0.10)' } as any) },
});

// ── DcPagePool — the last 3 pre-paywall WebView pages (plan ready, trial
// timeline, paywall) kept mounted at once. They boot once (during the
// generatePlan "generating…" beat) and after that switching between them is
// just a visibility toggle, so "Continue" is instant instead of a cold
// WebView reload. generatePlan itself is deliberately slow (it's a loading
// screen) so it stays a normal one-shot screen, not pooled.
type PoolKey = 'planReady' | 'trialTimeline' | 'paywall';
const POOL_ORDER: PoolKey[] = ['planReady', 'trialTimeline', 'paywall'];
const LATE_POOL_MS = 4500;   // the goal graph draws in about 3.7 s (the line, then the target card at 3.05 s + 0.62 s)

function DcPagePool({ activeKey, answers, topInset, progressFor, onAdvance, onBack, onEditInfo, onEditValue }: {
  activeKey: PoolKey | null;
  answers: Record<string, any>;
  topInset: number;
  progressFor: (key: PoolKey) => number;
  onAdvance: (from: PoolKey) => void;
  onBack: (from: PoolKey) => void;
  onEditInfo: (field: string) => void;
  onEditValue: (field: string, value: string) => void;
}) {
  // planisreadynow.html's own template now has literal {{HEADER}} /
  // {{SUBLINE}} tokens baked in (direct file edit) — loaded here as raw
  // text ONCE, then string-replaced per the user's real answers BEFORE the
  // WebView ever sees it. This replaces the old approach of injecting JS
  // after load to search the DOM for the goalWeight span and swap its
  // parent's textContent, which kept silently failing to re-match across
  // several rounds. require() on a .html file gives Metro an asset module
  // (a numeric id resolved to a file/bundle URI), not the raw string, so
  // expo-asset resolves it to a local URI first and expo-file-system's
  // File.text() reads the actual bytes.
  const [rawPlanReadyHtml, setRawPlanReadyHtml] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const asset = Asset.fromModule(ONB_HTML.planReady);
        await asset.downloadAsync();
        const uri = asset.localUri || asset.uri;
        const text = await new File(uri).text();
        if (!cancelled) setRawPlanReadyHtml(text);
      } catch (err) {
        if (__DEV__) console.error('[onboarding] failed to load planisreadynow.html as text', err);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const planReadyHtml = useMemo(() => {
    if (!rawPlanReadyHtml) return null;
    const goal = computeGoalPlan(answers);
    // BUG FOUND (device test): the {{HEADER}}/{{SUBLINE}} tokens sit INSIDE
    // a JSON string literal in the raw file (the __bundler/template
    // script's content is JSON-escaped text, not live HTML yet) — a plain
    // .replace() with a raw HTML string spliced in a literal, unescaped `"`
    // from the header's `style="color: #2E7DFF;"` span, which prematurely
    // terminated that JSON string and corrupted it. The bundler's own
    // runtime JSON.parse() on that blob then threw ("Error unpacking: JSON
    // Parse error") and rendered nothing but that error message. Fix:
    // JSON-escape the replacement text the same way JSON.stringify would
    // (quotes -> \", backslashes -> \\, etc.) before splicing it in —
    // JSON.stringify(x).slice(1,-1) gives exactly that escaped inner
    // content without the wrapping quotes.
    const esc = (s: string) => JSON.stringify(s).slice(1, -1);
    // Recomp's header sentence already ends in "...starting today" itself
    // now — the grey sub-line under the graph repeating it was redundant,
    // explicit ask to remove it (for recomp only; fat/muscle still need it,
    // it's the only place they show that text).
    const subline = goal.kind === 'recomp' ? '' : 'Starting today';
    return rawPlanReadyHtml
      .replace('{{HEADER}}', esc(planReadyHeaderText(goal, planReadyNoNumber(answers))))
      .replace('{{SUBLINE}}', esc(subline));
  }, [rawPlanReadyHtml, answers]);

  // (Ari 2026-11-27: "building your plan" and the goal graph got laggy) the trial reminder and the paywall (the two heaviest pages: blur effects, masks, a breathing
  // orb, a carousel) used to start loading together with the plan page, right while "building your plan" animated, and kept animating hidden behind the goal graph.
  // Now only the plan page loads during "building your plan"; the other two load once the goal graph has finished drawing (4.5 s on the plan page) or as soon as
  // he leaves it (Save your progress and Try for free come before the trial reminder, so they are ready long before they are needed).
  const [lateMounted, setLateMounted] = useState(false);
  const sawPlanReady = useRef(false);
  useEffect(() => {
    if (lateMounted) return;
    if (activeKey === 'trialTimeline' || activeKey === 'paywall') { setLateMounted(true); return; }
    if (activeKey === 'planReady') { sawPlanReady.current = true; const t = setTimeout(() => setLateMounted(true), LATE_POOL_MS); return () => clearTimeout(t); }
    if (activeKey === null && sawPlanReady.current) setLateMounted(true);
  }, [activeKey, lateMounted]);
  return (
    <View style={StyleSheet.absoluteFill}>
      {POOL_ORDER.filter((key) => (key === 'planReady' ? planReadyHtml != null : lateMounted)).map((key) => (
        <OnboardingWebScreen
          key={key}
          htmlKey={key}
          htmlOverride={key === 'planReady' ? planReadyHtml ?? undefined : undefined}
          topInset={topInset}
          progress={progressFor(key)}
          poolActive={activeKey === key}
          extraJs={key === 'planReady' ? planReadyInject(answers) : undefined}
          liveJs={key === 'planReady' ? `window.__prInfo && window.__prInfo(${JSON.stringify(planInfoValues(answers))});` : undefined}
          onAdvance={() => onAdvance(key)}
          onBack={() => onBack(key)}
          onEditInfo={key === 'planReady' ? onEditInfo : undefined}
          onEditValue={key === 'planReady' ? onEditValue : undefined}
        />
      ))}
    </View>
  );
}

// ── ShadowPrewarmPool — explicit ask ("every new screen flashes a black
// screen before showing"), confirmed specific to the 4 newest screens
// (notAlone/giveGoodHands/readyToBuild/startingPoint) because they're the
// only ones that cold-mount on arrival instead of being prewarmed like
// DcPagePool's 3 pages. Same technique, generalized: each of these 4 gets
// mounted (hidden, poolActive=false) one step BEFORE the user actually
// reaches it, while whatever real screen precedes it is still showing —
// by the time they tap through, it's already loaded and just fades in,
// same as planReady/trialTimeline/paywall already do. Can't use
// DcPagePool itself — it only starts booting at generatePlan, which is
// AFTER readyToBuild and has nothing to do with the other 3 — so this is
// its own small pool with its own 4 independent trigger points instead of
// one shared one.
type ShadowKey = 'giveGoodHands' | 'notAlone' | 'readyToBuild' | 'startingPoint';

function ShadowPrewarmPool({
  activeKey, mounted, topInset, progressFor, onAdvanceStep, onBackStep, onAdvanceReadyToBuild, onBackReadyToBuild, onAdvanceStartingPoint, onBackStartingPoint,
}: {
  activeKey: ShadowKey | null;
  mounted: Record<ShadowKey, boolean>;
  topInset: number;
  progressFor: (key: ShadowKey) => number;
  // giveGoodHands/notAlone are regular STEPS-array entries — advancing
  // from either is identical to advancing from any other question step
  // (same advance()/goBack() the switch already uses for them).
  onAdvanceStep: () => void;
  onBackStep: () => void;
  onAdvanceReadyToBuild: () => void;
  onBackReadyToBuild: () => void;
  onAdvanceStartingPoint: () => void;
  onBackStartingPoint: () => void;
}) {
  // Safety net: `mounted` reflects an EARLIER trigger (e.g. 'notifications'
  // for readyToBuild) that should always have fired well before this key
  // becomes active. But if it somehow hasn't (an unexpected nav path, back-
  // button oscillation, anything), fall back to mounting it right now —
  // "not prewarmed this one time" is a fine degrade; "renders nothing at
  // all" (mounted.X false and nothing else filling in for it) is not.
  const effectiveMounted = activeKey ? { ...mounted, [activeKey]: true } : mounted;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={activeKey ? 'auto' : 'none'}>
      {effectiveMounted.giveGoodHands && (
        <OnboardingWebScreen
          htmlKey="giveGoodHands" topInset={topInset} progress={progressFor('giveGoodHands')}
          extraJsBeforeLoad={SUPPRESS_DC_ANIM_JS} poolActive={activeKey === 'giveGoodHands'}
          onAdvance={onAdvanceStep} onBack={onBackStep}
        />
      )}
      {effectiveMounted.notAlone && (
        <OnboardingWebScreen
          htmlKey="notAlone" topInset={topInset} progress={progressFor('notAlone')}
          extraJsBeforeLoad={SUPPRESS_DC_ANIM_JS} poolActive={activeKey === 'notAlone'}
          onAdvance={onAdvanceStep} onBack={onBackStep}
        />
      )}
      {effectiveMounted.readyToBuild && (
        <OnboardingWebScreen
          htmlKey="readyToBuild" topInset={topInset} progress={progressFor('readyToBuild')}
          extraJsBeforeLoad={SUPPRESS_DC_ANIM_JS} poolActive={activeKey === 'readyToBuild'}
          onAdvance={onAdvanceReadyToBuild} onBack={onBackReadyToBuild}
        />
      )}
      {effectiveMounted.startingPoint && (
        <OnboardingWebScreen
          htmlKey="startingPoint" topInset={topInset} progress={progressFor('startingPoint')}
          extraJsBeforeLoad={SUPPRESS_DC_ANIM_JS} poolActive={activeKey === 'startingPoint'}
          onAdvance={onAdvanceStartingPoint} onBack={onBackStartingPoint}
        />
      )}
    </View>
  );
}

// ── OnbWebDeck (Ari 2026-11-28: "almost every non-question page shows a black or white screen for 1-10 seconds") ──────────────────────────────────────
// WHY THE PAGES WERE LATE: every screen type returned its OWN React tree from OnboardingScreen (a question, a design page, the rank wheel...). The "prewarm"
// pools (ShadowPrewarmPool) sat at a DIFFERENT place in each of those trees, so every time the screen type changed React threw the prewarmed WebViews away
// and built them again from nothing; and most design pages were not prewarmed at all (Meet Cue, form confidence, plan comparison, goal pace, realistic target,
// thank you, the rank reveal, "building your plan"...). A WebView built on arrival is a blank (black/white) screen while it loads its 150-400 KB page.
// NOW: ONE deck, always at the same place in the tree, holds every design page of the flow. A page is loaded (hidden, its clock and animations frozen:
// onbEarlyPauseJs) a few screens BEFORE it is reached, it reports when it is fully drawn, and it appears the instant it becomes current. If it is somehow not
// drawn yet, the page that was showing stays on screen until it is (never a blank screen). Pages more than one step behind are let go (memory).
type DeckSpec = {
  id: string;                              // the instance (React key): changes only when the page must be built again (the rank reveal's rank, the ready-to-train workout)
  htmlKey: keyof typeof ONB_HTML;
  pos: number;                             // its place in the whole flow
  isStep?: boolean;                        // a question step: it moves with the question transition
  eligible?: boolean;                      // false = not loadable yet (its data is not known yet)
  props: Omit<React.ComponentProps<typeof OnboardingWebScreen>, 'htmlKey' | 'topInset'>;
};
const DECK_AHEAD = 4;                      // how many screens ahead a page is loaded
const DECK_KEEP = 8;                       // a page already loaded is kept while it is up to this many screens ahead (an answer can add or remove questions:
                                           // the page must not be let go and built again just because the count of questions in between changed)
const DECK_STAGGER_MS = 120;               // pages are started one at a time, not all at once

function OnbWebDeck({ specs, mounted, showId, activeId, topInset, onDrawn, enterAnim }: {
  specs: DeckSpec[]; mounted: string[]; showId: string | null; activeId: string | null; topInset: number;
  onDrawn: (id: string) => void; enterAnim: { opacity: Animated.Value; translateX: Animated.Value };
}) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="onb-web-deck">
      {specs.filter((sp) => mounted.includes(sp.id)).map((sp) => (
        <OnboardingWebScreen
          key={sp.id}
          {...sp.props}
          htmlKey={sp.htmlKey}
          topInset={topInset}
          poolActive={sp.id === showId}
          interactive={sp.id === showId && sp.id === activeId}
          enterAnim={sp.isStep ? enterAnim : undefined}
          onDrawn={() => onDrawn(sp.id)}
        />
      ))}
    </View>
  );
}

// Every picture the onboarding shows, drawn once off-screen at the exact size it is shown at, from the moment onboarding opens: the phone loads and decodes
// each one ahead of time, so an icon is never late (Ari: the Home / Gym / Mix icons 5 s late, time-of-day icons late, rank icons ~10 s on the wheel).
function OnbImageWarmer() {
  const items: { src: any; w: number; h: number; mode: 'cover' | 'contain' }[] = [
    ...Object.values(ICON).map((src) => ({ src, w: 32, h: 32, mode: 'cover' as const })),
    ...BUBBLES.map((b) => ({ src: b.customIcon, w: 28, h: 28, mode: 'contain' as const })),
    ...RANK_SHIELD_LIST.map((src, i) => ({ src, w: SHIELD_SIZES[i]?.width ?? 120, h: SHIELD_SIZES[i]?.height ?? 120, mode: 'contain' as const })),
    // the FormPal logo on Save your progress (a 1012 px picture shown at 132): the screen right after the plan page (Ari: "plan ready -> next: white 5 s")
    { src: FORMPAL_LOGO, w: 132, h: 132, mode: 'contain' as const },
  ];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -5000, top: 0, opacity: 0.01 }} testID="onb-image-warmer">
      {items.map((x, i) => <Image key={i} source={x.src} style={{ width: x.w, height: x.h }} resizeMode={x.mode} />)}
    </View>
  );
}

// ── LocationBubbles — 3 overlapping gradient spheres (Home / Gym / Mix)
// that ARE the answer options: tap one to pick, then Continue. Copied over
// from onboarding-test verbatim (drift/entrance animations, frosted glass,
// transparent-bg icons), restyled only for this screen's palette.
const AnimatedBubblePressable = Animated.createAnimatedComponent(Pressable);

const BUBBLES: { label: string; sub: string; icon: string; customIcon: any; colors: [string, string]; style: any }[] = [
  { label: 'Home', sub: 'Minimal kit', icon: 'house.fill', customIcon: ICON.homeNoBg, colors: ['#FFD9A8', '#FF9F5A'], style: { top: 0, right: 6, width: 168, height: 168 } },
  { label: 'Gym', sub: 'Full rack', icon: 'figure.strengthtraining.traditional', customIcon: ICON.gymNoBg, colors: ['#BFE0FF', '#5AA9FF'], style: { top: 118, left: 0, width: 190, height: 190 } },
  { label: 'Mix of both', sub: 'Flexible', icon: 'shuffle', customIcon: ICON.mixNoBg, colors: ['#E3D6FF', '#B79CFF'], style: { top: 190, right: 0, width: 176, height: 176 } },
];

function LocationBubbles({ selected, onPick }: { selected: string | null; onPick: (label: string) => void }) {
  const entrance = useRef(BUBBLES.map(() => new Animated.Value(0.5))).current;
  const driftX = useRef(BUBBLES.map(() => new Animated.Value(0))).current;
  const driftY = useRef(BUBBLES.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const entranceAnims = entrance.map((v, i) =>
      Animated.timing(v, { toValue: 1, duration: 480, delay: i * 90, easing: Easing.out(Easing.cubic), useNativeDriver: false })
    );
    entranceAnims.forEach(a => a.start());

    const driftLoops = BUBBLES.map((_, i) => {
      const xDur = 3600 + i * 620;
      const yDur = 4200 + i * 540;
      const xLoop = Animated.loop(Animated.sequence([
        Animated.timing(driftX[i], { toValue: 1, duration: xDur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(driftX[i], { toValue: -1, duration: xDur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(driftX[i], { toValue: 0, duration: xDur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]));
      const yLoop = Animated.loop(Animated.sequence([
        Animated.timing(driftY[i], { toValue: 1, duration: yDur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(driftY[i], { toValue: -1, duration: yDur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(driftY[i], { toValue: 0, duration: yDur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]));
      setTimeout(() => { xLoop.start(); yLoop.start(); }, i * 240);
      return [xLoop, yLoop];
    }).flat();

    return () => {
      entranceAnims.forEach(a => a.stop());
      driftLoops.forEach(l => l.stop());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={bub.wrap}>
      {BUBBLES.map((b, i) => {
        const tx = driftX[i].interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] });
        const ty = driftY[i].interpolate({ inputRange: [-1, 1], outputRange: [-7, 7] });
        const scale = entrance[i].interpolate({ inputRange: [0.5, 1], outputRange: [0.92, 1] });
        const isSel = selected === b.label;
        return (
          <AnimatedBubblePressable
            key={b.label}
            onPress={() => onPick(b.label)}
            style={[bub.bubble, b.style, isSel && bub.bubbleSel, { opacity: entrance[i], transform: [{ scale }, { translateX: tx }, { translateY: ty }] }]}
          >
            <LinearGradient colors={b.colors} start={{ x: 0.15, y: 0.1 }} end={{ x: 0.9, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: 0.94 }]} />
            <BlurView intensity={8} tint="light" style={StyleSheet.absoluteFill} pointerEvents="none" />
            <View pointerEvents="none" style={bub.highlight} />
            <View style={bub.inner} pointerEvents="none">
              {b.customIcon
                ? <Image source={b.customIcon} style={{ width: 28, height: 28, marginBottom: 4 }} resizeMode="contain" />
                : <SymbolView name={b.icon as any} size={26} tintColor="#241708" type="monochrome" style={{ width: 26, height: 26, marginBottom: 4 }} />}
              <Text style={bub.label}>{b.label}</Text>
              <Text style={bub.sub}>{b.sub}</Text>
            </View>
            {isSel && (
              <View style={bub.check} pointerEvents="none">
                <SymbolView name="checkmark" size={14} tintColor="#fff" type="monochrome" style={{ width: 14, height: 14 }} />
              </View>
            )}
          </AnimatedBubblePressable>
        );
      })}
    </View>
  );
}

const bub = StyleSheet.create({
  wrap: { height: 380, marginTop: 26 },
  bubble: {
    position: 'absolute', borderRadius: 999, overflow: 'hidden',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)',
    ...({ boxShadow: '0px 10px 24px rgba(20,20,40,0.16), 0px 2px 6px rgba(20,20,40,0.10), inset 0px 1px 1px rgba(255,255,255,0.4)' } as any),
  },
  bubbleSel: { borderWidth: 3, borderColor: L.btnDark },
  highlight: {
    position: 'absolute', top: '10%', left: '16%', width: '46%', height: '30%',
    borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.45)',
    ...({ transform: [{ rotate: '-18deg' }] } as any),
  },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontSize: 16, fontWeight: '700', color: '#241708' },
  sub: { fontSize: 12, fontWeight: '500', color: 'rgba(36,23,8,0.6)' },
  check: {
    position: 'absolute', top: 10, right: 10, width: 22, height: 22, borderRadius: 11,
    backgroundColor: L.btnDark, alignItems: 'center', justifyContent: 'center',
  },
});

// ── Step definitions ───────────────────────────────────────────────────────────

interface OptionDef { label: string; sfSymbol?: string; sublabel?: string; customIcon?: any; }
type StepOptions = OptionDef[] | ((a: Record<string, any>) => OptionDef[]);
interface Step {
  id:             string;
  section:        string;
  type:           'select' | 'multiselect' | 'wheel' | 'slider' | 'ruler' | 'placeholder' | 'text' | 'locationBubbles' | 'videoClip' | 'webview' | 'guessSlider';
  question:       string;
  subtitle?:      string;
  placeholder?:   string;
  options?:       StepOptions;
  wheelKind?:     'age' | 'height';
  htmlKey?:       'strengthAssessment' | 'rankReveal' | 'giveVsWithout' | 'giveRealisticTarget' | 'formConfidence' | 'goalPace' | 'giveGoodHands' | 'notAlone' | 'meetCue';
  // Per-step content injection for type: 'webview' steps whose default
  // copy needs real user data swapped in (same literal-match technique as
  // every other artboard this session). Steps that are fine with the
  // artboard's own built-in default copy (e.g. giveVsWithout's generic
  // marketing line) just omit this.
  webviewInject?: (a: Record<string, any>) => string;
  showIf?:        (a: Record<string, any>) => boolean;
  clearAllOption?: string;
}

function resolveOptions(opts: StepOptions | undefined, a: Record<string, any>): OptionDef[] {
  if (!opts) return [];
  return typeof opts === 'function' ? opts(a) : opts;
}

// ── STEPS — the pre-paywall question flow, in order. The former "GIVE"
// interstitials (giveGoodHands, giveFormConfidence) are now type: 'webview'
// real-design artboards, same as every other webview step. Any remaining
// design-pending placeholders (type: 'placeholder') render via a dedicated
// branch further down.
// Order per explicit reorder spec. mainGoal's labels are now the full
// "Build muscle / Gain weight" style single-line copy (no sublabel) — the
// STORED answer is this exact string now, so every comparison elsewhere
// (goalWeight's showIf right below, computeGoalPlan in
// lib/onboardingGoals.ts, MAIN_GOAL_OPTS/EditFieldOverlay) was updated to
// match these exact new strings, not left on the old short ones.
const STEPS: Step[] = [
  { id: 'sex', section: 'About You', type: 'select', question: "What's your sex?",
    subtitle: 'This helps us set accurate numbers for your plan.',
    options: [
      { label: 'Male',   sfSymbol: 'person.fill', customIcon: ICON.male   },
      { label: 'Female', sfSymbol: 'person.fill', customIcon: ICON.female },
    ]},
  { id: 'daysPerWeek', section: 'About You', type: 'select', question: 'How many days a week do you train?',
    subtitle: 'Be realistic. You can always change this later.',
    options: (() => {
      const DAY_ICONS = [ICON.oneDay, ICON.twoDays, ICON.threeDays, ICON.fourDays, ICON.fiveDays, ICON.sixDays];
      // Always 1-6 here — this now runs before Experience is asked, so the
      // old 7-day-for-advanced branch (which read answers.experience)
      // can't apply yet. Simplification, not an oversight.
      return Array.from({ length: 6 }, (_, i) => ({ label: `${i + 1} day${i === 0 ? '' : 's'}`, sfSymbol: `${i + 1}.circle.fill`, customIcon: DAY_ICONS[i] }));
    })(),
  },
  { id: 'age', section: 'About You', type: 'wheel', wheelKind: 'age', question: 'How old are you?',
    subtitle: "We'll use this to set the right pace for you.",
  },
  { id: 'howHeard', section: 'About You', type: 'select', question: 'How did you hear\nabout us?',
    subtitle: "Just curious, there's no wrong answer.",
    options: [
      { label: 'Instagram / TikTok', sfSymbol: 'play.rectangle.fill', customIcon: ICON.socialMedia },
      { label: 'Friend or referral', sfSymbol: 'person.2.fill',       customIcon: ICON.shareLink },
      { label: 'App Store search',   sfSymbol: 'magnifyingglass',     customIcon: ICON.appStore },
      { label: 'Google / web search', sfSymbol: 'globe',              customIcon: ICON.search },
      { label: 'Other',              sfSymbol: 'ellipsis.circle.fill', customIcon: ICON.other },
    ]},
  { id: 'triedOtherApps', section: 'About You', type: 'select', question: 'Have you tried other workout apps?',
    subtitle: "We want to know what's worked for you and what hasn't.",
    options: [
      { label: 'Yes', sfSymbol: 'checkmark.circle.fill', customIcon: ICON.yes },
      { label: 'No',  sfSymbol: 'xmark.circle.fill',     customIcon: ICON.no  },
    ]},
  { id: 'giveVsWithout', section: 'About You', type: 'webview', question: 'With FormPal vs without', htmlKey: 'giveVsWithout' },

  { id: 'height', section: 'About You', type: 'wheel', wheelKind: 'height', question: 'How tall are you?',
    subtitle: 'This feeds into your form and progress tracking.',
  },
  { id: 'weight', section: 'About You', type: 'ruler', question: 'What do you weigh?',
    subtitle: "This sets your starting point.",
  },
  { id: 'hasTrainer', section: 'About You', type: 'select', question: 'Do you work with a personal trainer?',
    subtitle: 'This helps us understand your current support system.',
    options: [
      { label: 'Yes', sfSymbol: 'checkmark.circle.fill', customIcon: ICON.yes },
      { label: 'No',  sfSymbol: 'xmark.circle.fill',     customIcon: ICON.no  },
    ]},

  { id: 'mainGoal', section: 'Your Goal', type: 'select', question: "What's your main goal?",
    subtitle: 'This shapes your whole plan, so pick what matters most.',
    options: [
      { label: 'Build muscle · Gain weight',    sfSymbol: 'dumbbell.fill',                customIcon: ICON.goalUp },
      { label: 'Lose fat · Lose weight',        sfSymbol: 'flame.fill',                   customIcon: ICON.goalDown  },
      { label: 'Lose fat & build muscle', sfSymbol: 'arrow.triangle.2.circlepath', customIcon: ICON.goalRecomp },
    ]},
  { id: 'goalWeight', section: 'Your Goal', type: 'ruler', question: "What's your goal weight?",
    subtitle: "We'll build a realistic plan to get you there.",
    showIf: a => !isRecompGoal(a.mainGoal),
  },
  // Real design artboard (goalpace.html) — self-contained draggable 3-pace
  // picker (relaxed/balanced/aggressive, 0.25-1.5x), its own animated gait
  // icons. The chosen multiplier is captured as answers.pace and feeds
  // computeGoalPlan()'s rate, so the goal date everywhere downstream
  // (realistic target, plan ready) reflects it. Its OWN on-screen "weeks"
  // estimate stays illustrative — it's computed from a static default
  // goalLbs (11) baked into the export, since this static bundle has no
  // live prop-override channel to feed it the real number. Recomp-skipped
  // — explicit ask, pace/target framing doesn't apply there.
  { id: 'goalPace', section: 'Your Goal', type: 'webview', question: 'Goal pace', htmlKey: 'goalPace', webviewInject: goalPaceInject,
    showIf: a => !isRecompGoal(a.mainGoal),
  },
  // No webviewInject — its sentence is now pre-load token-replaced into
  // the raw HTML (realisticTargetHtml, see the render switch) instead of
  // searched for in the live DOM.
  { id: 'giveRealisticTarget', section: 'Your Goal', type: 'webview', question: 'Realistic target', htmlKey: 'giveRealisticTarget',
    showIf: a => !isRecompGoal(a.mainGoal),
  },

  { id: 'trainDuration', section: 'Your Training', type: 'select', question: 'How long have you been training for?',
    subtitle: 'This helps us set your starting difficulty.',
    options: [
      { label: '1-2 months', sfSymbol: 'sparkles', customIcon: ICON.justStarting },
      { label: '2-6 months', sfSymbol: 'clock.fill', customIcon: ICON.lessThan6mo },
      { label: '6-12 months', sfSymbol: 'clock.fill', customIcon: ICON.sixTo12mo },
      { label: '1-2 years', sfSymbol: 'calendar', customIcon: ICON.oneToTwoYr },
      { label: '2-5 years', sfSymbol: 'calendar', customIcon: ICON.twoToFiveYr },
      { label: '5-10 years', sfSymbol: 'calendar', customIcon: ICON.fiveToTenYr },
      { label: '10+ years', sfSymbol: 'calendar', customIcon: ICON.tenPlusYr },
    ]},
  { id: 'experience', section: 'Your Training', type: 'select', question: 'How well do you know proper form?',
    subtitle: 'Be honest. We meet you where you are.',
    options: [
      { label: 'Beginner', sfSymbol: '1.circle.fill', customIcon: ICON.beginnerGym },
      { label: 'Some experience', sfSymbol: '2.circle.fill', customIcon: ICON.someExpGym },
      { label: 'Intermediate', sfSymbol: '3.circle.fill', customIcon: ICON.intermediateGym },
      { label: 'Advanced', sfSymbol: '4.circle.fill', customIcon: ICON.expertGym },
    ]},
  { id: 'duration', section: 'Your Training', type: 'select', question: 'How long per session?',
    subtitle: "How long do you want each workout to be? We'll build your plan around it.",
    options: [
      { label: '15-20 min', sfSymbol: 'clock.fill', customIcon: ICON.fifteenMin },
      { label: '30 min', sfSymbol: 'clock.fill', customIcon: ICON.thirtyMin },
      { label: '45 min', sfSymbol: 'clock.fill', customIcon: ICON.fortyFiveMin },
      { label: '60 min', sfSymbol: 'clock.fill', customIcon: ICON.sixtyMin },
      { label: '75+ min', sfSymbol: 'clock.fill', customIcon: ICON.seventyFiveMin },
    ]},

  { id: 'trainingLocation', section: 'Your Training', type: 'locationBubbles', question: 'Where do you train?',
    subtitle: 'This decides which exercises we give you.',
  },
  { id: 'homeEquipment', section: 'Your Training', type: 'multiselect', question: 'Equipment you have at home?',
    subtitle: "Select everything you have. We'll build around it.",
    showIf: a => a.trainingLocation === 'Home' || a.trainingLocation === 'Mix of both',
    clearAllOption: 'Nothing. Bodyweight only',
    options: [
      { label: 'Dumbbells', sfSymbol: 'dumbbell.fill', customIcon: ICON.dumbbell },
      { label: 'Resistance bands', sfSymbol: 'figure.flexibility', customIcon: ICON.bands },
      { label: 'Kettlebells', sfSymbol: 'figure.strengthtraining.functional', customIcon: ICON.kettlebell },
      { label: 'Pull-up bar', sfSymbol: 'figure.gymnastics', customIcon: ICON.pullupBar },
      { label: 'Bench', sfSymbol: 'rectangle.fill', customIcon: ICON.bench },
      { label: 'Barbell & plates', sfSymbol: 'figure.strengthtraining.traditional', customIcon: ICON.barbell },
      { label: 'Nothing. Bodyweight only', sfSymbol: 'figure.walk', customIcon: ICON.bodyweight },
    ],
  },
  { id: 'gymMissingEquipment', section: 'Your Training', type: 'multiselect', question: 'Anything your gym is missing?',
    subtitle: "We'll avoid exercises that need what you don't have.",
    showIf: a => a.trainingLocation === 'Gym' || a.trainingLocation === 'Mix of both',
    clearAllOption: 'It has everything',
    options: [
      { label: 'Free weights', sfSymbol: 'dumbbell.fill', customIcon: ICON.dumbbell },
      { label: 'Cable machines', sfSymbol: 'figure.strengthtraining.functional', customIcon: ICON.cableMachine },
      { label: 'Leg machines', sfSymbol: 'figure.walk', customIcon: ICON.legMachine },
      { label: 'Chest / press machines', sfSymbol: 'figure.strengthtraining.traditional', customIcon: ICON.chestMachine },
      { label: 'Back / row machines', sfSymbol: 'figure.rower', customIcon: ICON.backMachine },
      { label: 'Squat rack', sfSymbol: 'figure.cross.training', customIcon: ICON.squatMachine },
      { label: 'It has everything', sfSymbol: 'checkmark.circle.fill', customIcon: ICON.allGood },
    ],
  },

  { id: 'struggle', section: 'Your Goal', type: 'multiselect', question: "What's stopping you from reaching your goal?",
    subtitle: 'Pick everything that applies. This helps us support you.',
    clearAllOption: 'Nothing, just ready to start',
    options: [
      { label: 'Not seeing results', sfSymbol: 'minus.circle.fill', customIcon: ICON.noResults },
      { label: "Not sure if I'm training right", sfSymbol: 'questionmark.circle.fill', customIcon: ICON.notSure },
      { label: 'Staying consistent', sfSymbol: 'repeat', customIcon: ICON.days },
      { label: 'Losing motivation', sfSymbol: 'flame.fill', customIcon: ICON.scared },
      { label: 'Injuries or pain', sfSymbol: 'bandage.fill', customIcon: ICON.wrist },
      { label: 'Nothing, just ready to start', sfSymbol: 'checkmark.circle.fill', customIcon: ICON.good },
    ],
  },
  { id: 'accomplish', section: 'Your Goal', type: 'multiselect', question: 'What would you like to accomplish?',
    subtitle: "Pick everything you'd like FormPal to help with.",
    options: [
      { label: 'Learn proper form', sfSymbol: 'camera.fill', customIcon: ICON.trainProperly },
      { label: 'Feel confident in the gym', sfSymbol: 'star.fill', customIcon: ICON.lookBetter },
      { label: 'Train without getting hurt', sfSymbol: 'bandage.fill', customIcon: ICON.wrist },
      { label: 'Stay consistent', sfSymbol: 'repeat', customIcon: ICON.stayConsistentIcon },
      { label: 'Finally see results', sfSymbol: 'checkmark.circle.fill', customIcon: ICON.seeingResults },
    ]},
  // Real design artboard now (goodhandsv2.html) — static copy, no
  // struggle/accomplish echo (the old native version's personalization
  // isn't in the new design).
  { id: 'giveGoodHands', section: 'Your Goal', type: 'webview', question: "You're in good hands", htmlKey: 'giveGoodHands' },

  { id: 'injuries', section: 'Your Body', type: 'multiselect', question: 'Any injuries or areas that hurt?',
    subtitle: "We'll avoid exercises that could aggravate these.",
    clearAllOption: 'No injuries. All clear',
    options: [
      { label: 'Knees', sfSymbol: 'figure.walk', customIcon: ICON.knee },
      { label: 'Shoulders', sfSymbol: 'figure.arms.open', customIcon: ICON.shoulder },
      { label: 'Lower back', sfSymbol: 'figure.cooldown', customIcon: ICON.back },
      { label: 'Wrists', sfSymbol: 'hand.raised.fill', customIcon: ICON.wrist },
      { label: 'Neck', sfSymbol: 'figure.stand', customIcon: ICON.neck },
      { label: 'Hips', sfSymbol: 'figure.run', customIcon: ICON.hip },
      { label: 'No injuries. All clear', sfSymbol: 'checkmark.circle.fill', customIcon: ICON.good },
    ],
  },
  // New — explicit ask: "Meet Cue: add it right after the injuries
  // question." Static scripted-demo introduction to the Cue coach feature.
  { id: 'meetCue', section: 'Your Body', type: 'webview', question: 'Meet Cue', htmlKey: 'meetCue' },
  // Real design artboard now (formconfidence.html) — a fully self-contained
  // draggable 3-state slider with its own internal drag logic. Captures
  // its final value through the same editvalue: postMessage channel
  // planReady's pencil-edit uses (see formConfidenceInject).
  { id: 'formConfidence', section: 'Your Body', type: 'webview', question: 'How confident are you in your current form?',
    htmlKey: 'formConfidence', webviewInject: formConfidenceInject,
  },
  // Real design artboard now (notalone.html). Shows for "somewhat" or
  // "not confident" (anything but the top "Very confident" = 100 band) —
  // explicit ask: "if their form confidence is somewhat or low, show the
  // you're not alone screen." formConfidenceInject only ever posts 0, 50,
  // or 100 (see VALS map), so < 100 is exactly "not very confident".
  { id: 'giveFormConfidence', section: 'Your Body', type: 'webview', question: 'Form confidence check-in', htmlKey: 'notAlone',
    showIf: a => (typeof a.formConfidence === 'number' ? a.formConfidence : 50) < 100,
  },
  // Moved here (end of the main question flow, after formConfidence/
  // giveFormConfidence) per explicit reorder: form confidence slider ->
  // 55% screen (low confidence only) -> cardio -> cardio types
  // (conditional) -> what time of day -> Remembering your answers
  // overlay -> Starting point screen -> rank wheel.
  { id: 'cardio', section: 'Your Training', type: 'select', question: 'Do you do any cardio or other training?',
    subtitle: 'This helps us balance your weekly plan.',
    options: [
      { label: 'Yes, regularly', sfSymbol: 'figure.run', customIcon: ICON.running },
      { label: 'Sometimes', sfSymbol: 'figure.walk', customIcon: ICON.walking },
      { label: 'No, just lifting', sfSymbol: 'dumbbell.fill', customIcon: ICON.dumbbell },
      { label: 'I want to add some', sfSymbol: 'plus.circle.fill', customIcon: ICON.fire },
    ]},
  { id: 'cardioTypes', section: 'Your Training', type: 'multiselect', question: 'What kind?',
    subtitle: 'Select everything you do.',
    showIf: a => a.cardio === 'Yes, regularly' || a.cardio === 'Sometimes',
    options: [
      { label: 'Running', sfSymbol: 'figure.run', customIcon: ICON.running },
      { label: 'Cycling', sfSymbol: 'bicycle', customIcon: ICON.cycling },
      { label: 'Swimming', sfSymbol: 'figure.pool.swim', customIcon: ICON.swimming },
      { label: 'Rowing', sfSymbol: 'figure.rower', customIcon: ICON.rowing },
      { label: 'HIIT', sfSymbol: 'bolt.fill', customIcon: ICON.hiit },
      { label: 'Walking', sfSymbol: 'figure.walk', customIcon: ICON.walking },
      { label: 'Sports', sfSymbol: 'sportscourt.fill', customIcon: ICON.sports },
    ],
  },
  { id: 'trainTime', section: 'Your Training', type: 'select', question: 'What time of day do you usually train?',
    subtitle: "We'll time your reminders around this.",
    options: [
      { label: 'Morning', sfSymbol: 'sunrise.fill', customIcon: ICON.morning },
      { label: 'Afternoon', sfSymbol: 'sun.max.fill', customIcon: ICON.afternoon },
      { label: 'Evening', sfSymbol: 'moon.stars.fill', customIcon: ICON.night },
      { label: 'Varies', sfSymbol: 'shuffle', customIcon: ICON.onAndOff },
    ]},

];

function getVisibleSteps(a: Record<string, any>): Step[] {
  return STEPS.filter(s => !s.showIf || s.showIf(a));
}

// Swaps the LAST space in a string for a non-breaking space so a question
// that wraps to a second line can never leave a single lonely word by
// itself on it — the last two words stay glued together and wrap as a pair
// (or not at all), same "no orphans" trick as web `&nbsp;`.
function noOrphan(text: string): string {
  const i = text.lastIndexOf(' ');
  return i === -1 ? text : text.slice(0, i) + ' ' + text.slice(i + 1);
}

// ── Plan helpers ──────────────────────────────────────────────────────────────

interface WorkoutExercise { name: string; scheme: string; formCheck: boolean; }

function buildPlan(a: Record<string, any>): { focus: string; exercises: WorkoutExercise[] } {
  const loc       = a.trainingLocation ?? 'Home';
  const homeEquip = (a.homeEquipment as string[]) ?? [];
  const noEquip   = loc === 'Home' && (homeEquip.includes('Nothing. Bodyweight only') || homeEquip.length === 0);
  const exercises: WorkoutExercise[] = noEquip
    ? [
        { name: 'Bodyweight Squats', scheme: '3 × 12',      formCheck: true  },
        { name: 'Push-ups',          scheme: '3 × 10',      formCheck: false },
        { name: 'Reverse Lunges',    scheme: '3 × 10 each', formCheck: true  },
        { name: 'Plank',             scheme: '3 × 30 sec',  formCheck: false },
      ]
    : [
        { name: 'Goblet Squats',     scheme: '3 × 8',       formCheck: true  },
        { name: 'Dumbbell Press',    scheme: '3 × 10',      formCheck: false },
        { name: 'Romanian Deadlift', scheme: '3 × 10',      formCheck: false },
        { name: 'Walking Lunges',    scheme: '3 × 12 each', formCheck: true  },
      ];
  return { focus: 'Full Body', exercises };
}

// ── AnimatedOption ─────────────────────────────────────────────────────────────

// Same back button + progress track/fill the question header (s.qh/s.bb/
// s.pc/s.pt/s.pf) uses, minus the Skip button — for the handful of fully
// native screens (connectHealth, notifications) that had no header at
// all before. Universal "same bar, same position, every screen" fix.
function SimpleProgressHeader({ progress, onBack }: { progress: number; onBack: () => void }) {
  return (
    <View style={s.qh}>
      <OnbBackButton onPress={onBack} />
      <View style={s.pc}>
        <View style={s.pt}><View style={[s.pf, { width: `${progress * 100}%` }]} /></View>
      </View>
      <View style={s.skipBtn} />
    </View>
  );
}

function AnimatedOption({ index, children, style, onPress }: {
  index: number; children: React.ReactNode; style: any; onPress: () => void;
}) {
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(10)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 1, duration: 280, delay: index * 55, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 280, delay: index * 55, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      <TouchableOpacity style={style} onPress={onPress} activeOpacity={0.7}>{children}</TouchableOpacity>
    </Animated.View>
  );
}

// ── RankCalcOverlay — the "Reading your answers" beat, OVERLAID on the
// still-mounted strengthAssessment screen (not a navigation to a separate
// page). Blurs the still-visible page behind it, no card/scrim otherwise —
// just the text + a progress bar, sitting ABOVE where the page's own
// Continue button is, not covering it. Static label (no typewriter — was
// reported as unwanted), plain solid blue (the gradient read badly at this
// thickness — a thin multi-stop gradient smeared rather than reading as
// "colorful"), thicker bar, and RankCalcOverlay's own duration IS the wait —
// the parent's timeout (see rankCalcOverlay effect) matches it exactly, so
// the next screen appears right as the bar finishes, not after a dead pause.
// A bit longer than the original 1200ms (was reported as "gets to the end
// too fast") — the parent's advance timer (see rankCalcOverlay effect)
// uses this exact same value, so there's no dead pause once it fills.
const RANK_CALC_MS = 1900;

// Shared by both progress overlays ("Reading your answers" before the rank
// reveal, "Remembering your answers" after trainTime) — explicit ask: same
// style for both. Icon (checkmark-circle, matching the attached reference
// image's style) to the LEFT of the text, the row centered (not left-
// aligned) above the bar, bar a bit thicker (12px, matching
// generateplan.html's real track exactly) with the SAME gradient fill
// generateplan.html's own progress bar uses — explicit ask: "not blue",
// since solid #2E7DFF was a guess at that screen's color, not the real
// (blue -> periwinkle -> purple -> pink) gradient it actually is.
function ProgressOverlay({ label, bottomInset }: { label: string; bottomInset: number }) {
  const fade = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    Animated.timing(progress, { toValue: 1, duration: RANK_CALC_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [fade, progress]);

  const widthPct = progress.interpolate({ inputRange: [0, 1], outputRange: ['8%', '100%'] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <BlurView intensity={26} tint="light" style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[rc.wrap, { opacity: fade, bottom: bottomInset + 110 }]}>
        <View style={rc.labelRow}>
          <SymbolView name="checkmark.circle.fill" size={16} tintColor={L.text} type="monochrome" style={{ width: 16, height: 16, marginRight: 6 }} />
          <Text style={rc.label}>{label}</Text>
        </View>
        <View style={rc.track}>
          <Animated.View style={[rc.fill, { width: widthPct }]}>
            <LinearGradient
              colors={['#2E7DFF', '#5C86F0', '#8A7BE0', '#C98BB4']}
              locations={[0, 0.46, 0.78, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

const rc = StyleSheet.create({
  wrap: { position: 'absolute', left: 24, right: 24 },
  label: { fontFamily: FONT.displayBold, fontSize: 15, color: L.text, letterSpacing: -0.2 },
  // Centered (not left-aligned) — explicit ask: "Text centered above the
  // bar."
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  // 12px — matches generateplan.html's own track exactly (was 9px).
  track: { width: '100%', height: 12, borderRadius: 6, backgroundColor: '#E9ECF3', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6, overflow: 'hidden' },
});

// ── ProjectionChart ───────────────────────────────────────────────────────────

const AnimatedSvgPath   = Animated.createAnimatedComponent(SvgPath);
const AnimatedSvgCircle = Animated.createAnimatedComponent(SvgCircle);
const CURVE_LEN          = 330;
const LINE_DRAW_DURATION = 1500;
const LINE_DRAW_DELAY    = 350;

function ProjectionChart() {
  const lineProgress = useRef(new Animated.Value(0)).current;
  const dotOpacity   = useRef(new Animated.Value(0)).current;
  const pulseOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(lineProgress, { toValue: 1, duration: LINE_DRAW_DURATION, delay: LINE_DRAW_DELAY, useNativeDriver: false })
      .start(() => {
        Animated.timing(dotOpacity, { toValue: 1, duration: 250, useNativeDriver: false }).start();
        Animated.loop(Animated.sequence([
          Animated.timing(pulseOpacity, { toValue: 0.4, duration: 900, useNativeDriver: false }),
          Animated.timing(pulseOpacity, { toValue: 0,   duration: 900, useNativeDriver: false }),
        ])).start();
      });
  }, []);

  const strokeDashoffset = lineProgress.interpolate({ inputRange: [0, 1], outputRange: [CURVE_LEN, 0] });
  const fillOpacity      = lineProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  return (
    <View style={{ marginVertical: 20 }}>
      <View style={{ flexDirection: 'row', gap: 20, marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <View style={{ width: 18, height: 2.5, backgroundColor: L.accent, borderRadius: 2 }} />
          <Text style={{ fontSize: 12, color: L.textSub }}>With FormPal</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <View style={{ width: 18, borderTopWidth: 1.5, borderColor: L.textDim, borderStyle: 'dashed' }} />
          <Text style={{ fontSize: 12, color: L.textSub }}>Without</Text>
        </View>
      </View>
      <Svg width="100%" height={150} viewBox="0 0 300 145">
        <SvgPath d="M 25,105 L 280,105" stroke="rgba(17,24,39,0.08)" strokeWidth={1} fill="none" />
        <AnimatedSvgPath d="M 25,100 C 90,100 205,18 280,18 L 280,105 L 25,105 Z" fill="rgba(10,132,255,0.07)" opacity={fillOpacity} stroke="none" />
        <SvgPath d="M 25,100 L 280,100" stroke={L.textDim} strokeWidth={1.5} strokeDasharray="6 4" fill="none" strokeLinecap="round" />
        <AnimatedSvgPath d="M 25,100 C 90,100 205,18 280,18" stroke={L.accent} strokeWidth={3} strokeDasharray={`${CURVE_LEN} ${CURVE_LEN}`} strokeDashoffset={strokeDashoffset} fill="none" strokeLinecap="round" />
        <AnimatedSvgCircle cx="280" cy="18" r="10" fill="rgba(10,132,255,0.14)" opacity={pulseOpacity} />
        <AnimatedSvgCircle cx="280" cy="18" r="4"  fill={L.accent}              opacity={dotOpacity}   />
        <SvgText x="25"  y="126" fill={L.textDim} fontSize="11" textAnchor="middle">Week 1</SvgText>
        <SvgText x="280" y="126" fill={L.textDim} fontSize="11" textAnchor="middle">Week 8</SvgText>
        <SvgText x="8" y="60" fill={L.textDim} fontSize="11" textAnchor="middle" transform="rotate(-90 8 60)">Progress</SvgText>
      </Svg>
    </View>
  );
}

// ── BulletItem ────────────────────────────────────────────────────────────────

const BULLET_ITEMS      = ['Personalized from day one', 'Real-time form feedback on every rep', 'Adapts as you improve'];
const BULLET_BASE_DELAY = LINE_DRAW_DELAY + LINE_DRAW_DURATION + 100;
const BULLET_STAGGER    = 300;

function BulletItem({ text, index }: { text: string; index: number }) {
  const opacity    = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;
  useEffect(() => {
    const delay = BULLET_BASE_DELAY + index * BULLET_STAGGER;
    Animated.parallel([
      Animated.timing(opacity,    { toValue: 1, duration: 350, delay, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 350, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={{ opacity, transform: [{ translateY }], flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: L.accent, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Sym name="checkmark" size={12} color="#fff" />
      </View>
      <Text style={{ fontSize: 15, color: L.text, fontWeight: W.medium, flex: 1 }}>{text}</Text>
    </Animated.View>
  );
}

// ── HomeSplitSlider — amber/green, icons at ends, % under bar ─────────────────

function HomeSplitSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [trackWidth, setTrackWidth] = useState(280);
  const [displayVal, setDisplayVal] = useState(Math.round(value));

  // Animated.Value drives the fill + thumb visually (no re-renders during drag)
  const animPct  = useRef(new Animated.Value(value)).current;
  const startRef = useRef(value);

  // One-time sync on mount
  useEffect(() => {
    animPct.setValue(value);
    setDisplayVal(Math.round(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder:  () => true,
      onPanResponderGrant: () => {
        startRef.current = (animPct as any)._value ?? 50;
      },
      onPanResponderMove: (_, gs) => {
        const raw  = startRef.current + (gs.dx / trackWidth) * 100;
        const next = Math.max(5, Math.min(95, raw));
        animPct.setValue(next);                    // instant, no re-render
        const rounded = Math.round(next);
        setDisplayVal(rounded);                    // only text re-renders
        onChange(next);
      },
      onPanResponderRelease: (_, gs) => {
        const raw  = startRef.current + (gs.dx / trackWidth) * 100;
        const next = Math.round(Math.max(5, Math.min(95, raw)));
        animPct.setValue(next);
        setDisplayVal(next);
        onChange(next);
      },
    })
  ).current;

  const homePct = displayVal;
  const gymPct  = 100 - homePct;

  // Animated interpolations — drive fill + thumb without state
  const fillWidth = animPct.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  const thumbLeft = animPct.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });

  return (
    <View style={{ gap: 16, marginTop: 16 }}>
      {/* Row: home icon | track | gym icon */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {/* Home icon */}
        <View style={[sl.iconBox, { backgroundColor: 'rgba(255,159,10,0.12)' }]}>
          <Sym name="house.fill" size={18} color={HOME_CLR} />
        </View>

        {/* Track + thumb in a relative wrapper */}
        <View
          style={{ flex: 1, height: TRACK_H, position: 'relative' }}
          onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
          {...panResponder.panHandlers}
        >
          {/* Segmented fill — overflow:hidden clips to rounded corners */}
          <View style={sl.track}>
            <Animated.View style={{ height: '100%', width: fillWidth, backgroundColor: HOME_CLR }} />
            <View style={{ flex: 1, height: '100%', backgroundColor: GYM_CLR }} />
          </View>
          {/* Thumb — absolutely overlaid, NOT clipped by track's overflow */}
          <Animated.View style={[sl.thumb, { left: thumbLeft, marginLeft: -(THUMB_SZ / 2), top: (TRACK_H - THUMB_SZ) / 2 }]} />
        </View>

        {/* Gym icon */}
        <View style={[sl.iconBox, { backgroundColor: 'rgba(48,209,88,0.12)' }]}>
          <Sym name="dumbbell.fill" size={18} color={GYM_CLR} />
        </View>
      </View>

      {/* Percentages under each end */}
      <View style={{ flexDirection: 'row', paddingHorizontal: 50 }}>
        <Text style={{ fontFamily: FONT.displayBold, fontSize: 20, color: HOME_CLR, letterSpacing: -0.5 }}>{homePct}%</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontFamily: FONT.displayBold, fontSize: 20, color: GYM_CLR, letterSpacing: -0.5 }}>{gymPct}%</Text>
      </View>
    </View>
  );
}

// ── WeightRulerSlider — tick-mark ruler for entering weight directly on the
// "What do you weigh?" question (was a separate desired-weight page relative
// to a current weight — collapsed into ONE absolute-range ruler on this one
// question instead, per explicit ask: "I didn't want an extra weight page").
//
// FIXED-CENTER-MARKER design, not "static ruler, moving marker" (the first
// pass) — the marker sits still at the exact horizontal center of the
// viewport and the whole tick strip translates underneath it as you drag,
// same mental model as a real ruler/date-picker scroll. This is what makes
// a WIDE absolute range (70-400 lbs, so it covers any real adult weight)
// actually work: a static ruler that size has to start centered on the
// midpoint of the WHOLE range (235 lbs) with no way to show a normal
// starting value on screen — translating the strip instead means the
// current value can always be centered, at any point in the range.
// PanResponder (not a real ScrollView) so this can still directly drive an
// Animated.Value for the two-tone dark/light fill split the exact same way
// HomeSplitSlider does — dark ticks are simply "everything from the start
// of the range up to the current value," clipped via an overflow:hidden
// Animated-width container, and because that container is a CHILD of the
// same translating strip, its dark edge always lands exactly under the
// fixed marker with no extra math.
//
// SIZE — reported too small/cramped on the first pass. TICK_GAP roughly
// tripled (6 → 18px per lb) and every dimension (track height, tick
// heights, marker, the big number) scaled up to match — a genuinely
// "zoomed in" ruler you scrub through, not a shrunk-down decoration.
const WEIGHT_MIN   = 70;  // lbs — wide enough to cover essentially any real adult weight
const WEIGHT_MAX   = 400;
const TICK_GAP      = 18; // px per 1 lb
const TICK_TRACK_H  = 84;

// Plain weight display. Several rounds of a custom scroll/roll animation
// never landed right on device — back to a normal, reliable instant text
// swap per explicit ask, rather than keep spending rounds on it.
function RollingWeightValue({ value }: { value: number }) {
  return (
    <Text style={{ fontFamily: FONT.displayBold, fontSize: 52, color: L.text, letterSpacing: -1, marginBottom: 36 }}>
      {value.toFixed(1)}<Text style={{ fontSize: 17, fontWeight: W.semi, color: L.textDim }}> lbs</Text>
    </Text>
  );
}

export function WeightRulerSlider({ value, onChange, min, max }: {
  value: number; onChange: (v: number) => void;
  // Optional drag clamp — narrower than the full WEIGHT_MIN-WEIGHT_MAX
  // track (which still renders/scrolls its full normal range; only how
  // far the THUMB can actually be dragged is restricted). Used by the
  // goalWeight question: can't drag above current weight when the goal is
  // Lose fat, can't drag below it when the goal is Build muscle.
  min?: number; max?: number;
}) {
  const trackWidth = (WEIGHT_MAX - WEIGHT_MIN) * TICK_GAP;
  const pxFromValue = (v: number) => Math.max(0, Math.min(trackWidth, (v - WEIGHT_MIN) * TICK_GAP));
  const valueFromPx = (px: number) => WEIGHT_MIN + px / TICK_GAP;
  const minPx = min != null ? pxFromValue(min) : 0;
  const maxPx = max != null ? pxFromValue(max) : trackWidth;

  const [displayVal, setDisplayVal] = useState(value);
  // (2026-12-19) pushing against the limit shows a small red cross and a line saying why: the ruler stops AT the current weight (lose: not above it, gain: not below it)
  const [limitHint, setLimitHint] = useState<null | 'above' | 'below'>(null);
  const hintTimer = useRef<any>(null);
  const showLimit = (side: 'above' | 'below') => {
    setLimitHint((cur) => { if (cur !== side) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); return side; });
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setLimitHint(null), 1800);
  };
  const [viewportWidth, setViewportWidth] = useState(340); // real value lands via onLayout below

  const valuePx  = useRef(new Animated.Value(pxFromValue(value))).current;
  const startRef = useRef(pxFromValue(value));
  // NO mount fade/slide of its own — this component already renders inside
  // the question's own Animated.View (fadeAnim/slideAnim in the parent),
  // which already fades+slides the WHOLE question in. A SECOND, separately-
  // timed fade nested inside that was the real bug behind "the weight stuff
  // spawns in weird" / "flashes" — two animations on different clocks,
  // fighting over when this content actually becomes visible. Trust the
  // parent's entrance like every other question type does.
  // Tracks the last WHOLE lb the drag crossed, so the haptic tick fires once
  // per pound crossed — not once per pixel/frame. See onPanResponderMove.
  const lastTickRef = useRef(Math.round(value));

  // One-time sync on mount — same limitation HomeSplitSlider's own comment
  // already documents (doesn't resync if `value` changes from elsewhere
  // after mount), kept consistent rather than solving it differently here.
  useEffect(() => {
    valuePx.setValue(pxFromValue(value));
    setDisplayVal(value);
    lastTickRef.current = Math.round(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder:  () => true,
      onPanResponderGrant: () => {
        startRef.current = (valuePx as any)._value ?? pxFromValue(value);
      },
      onPanResponderMove: (_, gs) => {
        // Dragging LEFT reveals higher numbers at center (same feel as
        // scrolling a horizontal picker) — subtract dx, not add it.
        const raw  = startRef.current - gs.dx;
        const next = Math.max(minPx, Math.min(maxPx, raw));
        if (max != null && raw > maxPx + 2) showLimit('above'); else if (min != null && raw < minPx - 2) showLimit('below'); else if (limitHint && raw <= maxPx && raw >= minPx) setLimitHint(null);
        valuePx.setValue(next);
        const v = Math.round(valueFromPx(next) * 10) / 10;
        onChange(v);
        // Every move, not throttled — RollingWeightValue tracks the raw
        // continuous position directly now instead of firing a triggered
        // animation per discrete change, so there's no interruption risk
        // to throttle around, and the whole point is that it follows the
        // drag in real time.
        setDisplayVal(v);
        // Haptic "ruler tick" — felt, not heard: selectionAsync is the
        // exact light-tick feedback iOS pickers/rulers use, distinct from
        // impactAsync's heavier bump. Fires once per whole pound crossed.
        const wholeLb = Math.round(v);
        if (wholeLb !== lastTickRef.current) {
          lastTickRef.current = wholeLb;
          void Haptics.selectionAsync();
        }
      },
      onPanResponderRelease: (_, gs) => {
        const raw  = startRef.current - gs.dx;
        const next = Math.max(minPx, Math.min(maxPx, raw));
        const v = Math.round(valueFromPx(next) * 10) / 10;
        valuePx.setValue(pxFromValue(v));
        setDisplayVal(v);
        onChange(v);
      },
    })
  ).current;

  // The strip's own translateX — keeps `valuePx` centered under the fixed
  // marker at any drag position (see this component's own comment above).
  const stripTranslateX = valuePx.interpolate({
    inputRange:  [0, trackWidth],
    outputRange: [viewportWidth / 2, viewportWidth / 2 - trackWidth],
  });

  const ticks = useMemo(() => {
    const out: { left: number; major: boolean }[] = [];
    const range = WEIGHT_MAX - WEIGHT_MIN;
    for (let i = 0; i <= range; i++) out.push({ left: i * TICK_GAP, major: i % 10 === 0 });
    return out;
  }, []);

  return (
    <View style={{ alignItems: 'center', marginTop: 20 }}>
      <RollingWeightValue value={displayVal} />
      {/* the limit hint: a small red cross + one line, only while you push against the end of the ruler */}
      <View style={{ height: 22, marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: limitHint ? 1 : 0 }} testID="ruler-limit-hint" accessibilityLiveRegion="polite">
        <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: '#FF3B30', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 10, lineHeight: 12, fontWeight: '800' }}>{'✕'}</Text></View>
        <Text style={{ fontSize: 13, fontWeight: '600', color: '#c4271d' }}>{limitHint === 'below' ? "Can't go below your current weight" : "Can't go above your current weight"}</Text>
      </View>

      <View
        style={{ width: '100%', height: TICK_TRACK_H, overflow: 'hidden' }}
        onLayout={(e) => setViewportWidth(e.nativeEvent.layout.width)}
        {...panResponder.panHandlers}
      >
        <Animated.View style={{ width: trackWidth, height: TICK_TRACK_H, transform: [{ translateX: stripTranslateX }] }}>
          {/* Light base layer — every tick, always visible */}
          {ticks.map((t, i) => (
            <View key={i} style={{
              position: 'absolute', left: t.left, bottom: 0,
              width: 3, height: t.major ? 44 : 24,
              backgroundColor: 'rgba(17,24,39,0.14)', borderRadius: 1.5,
            }} />
          ))}
          {/* Dark overlay — from the start of the range up to the current
              value, so it always reaches exactly to the fixed marker below
              regardless of where the strip has scrolled to. */}
          <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: valuePx, overflow: 'hidden' }}>
            {ticks.map((t, i) => (
              <View key={i} style={{
                position: 'absolute', left: t.left, bottom: 0,
                width: 3, height: t.major ? 44 : 24,
                backgroundColor: L.btnDark, borderRadius: 1.5,
              }} />
            ))}
          </Animated.View>
        </Animated.View>

        {/* Marker — fixed at the exact center of the viewport, never moves.
            Sibling of the translating strip (not a child of it), pointer
            events off so it never intercepts the drag. */}
        <View pointerEvents="none" style={{
          position: 'absolute', bottom: 0, left: viewportWidth / 2 - 2,
          width: 4, height: 60, backgroundColor: L.btnDark, borderRadius: 2,
        }} />
      </View>
    </View>
  );
}

const sl = StyleSheet.create({
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  track:   { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', borderRadius: TRACK_H / 2, overflow: 'hidden', backgroundColor: '#EBEBF0' },
  thumb:   { position: 'absolute', width: THUMB_SZ, height: THUMB_SZ, borderRadius: THUMB_SZ / 2, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, borderWidth: 1, borderColor: 'rgba(0,0,0,0.05)' },
});

// ── NotificationBanner — absolute overlay, auto-fades, never pushes content ───

function NotificationBanner({ topOffset }: { topOffset: number }) {
  const translateY = useRef(new Animated.Value(-(topOffset + 100))).current;
  const opacity    = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Every animation + timer is captured so unmount (leaving the
    // notifications step before this finishes) can stop them — otherwise a
    // native-driver spring keeps running on a torn-down view: "Unable to
    // find node on an unmounted component".
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let outAnim: Animated.CompositeAnimation | null = null;
    const inAnim = Animated.sequence([
      Animated.delay(500),
      Animated.parallel([
        Animated.timing(opacity,    { toValue: 1, duration: 250, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, friction: 9, tension: 60, useNativeDriver: true }),
      ]),
    ]);
    inAnim.start(({ finished }) => {
      if (!finished) return;
      holdTimer = setTimeout(() => {
        outAnim = Animated.parallel([
          Animated.timing(opacity,    { toValue: 0, duration: 350, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: -8, duration: 350, useNativeDriver: true }),
        ]);
        outAnim.start();
      }, 2000);
    });
    return () => {
      inAnim.stop();
      outAnim?.stop();
      if (holdTimer) clearTimeout(holdTimer);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Animated.View
      style={[nb.overlay, { top: topOffset + 10, opacity, transform: [{ translateY }] }]}
      pointerEvents="none"
    >
      <View style={nb.card}>
        <View style={nb.iconWrap}>
          <Sym name="dumbbell.fill" size={15} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={nb.appName}>FormPal</Text>
            <Text style={nb.time}>now</Text>
          </View>
          <Text style={nb.message}>Time for today's workout 💪</Text>
        </View>
      </View>
    </Animated.View>
  );
}

const nb = StyleSheet.create({
  overlay: { position: 'absolute', left: 16, right: 16, zIndex: 100 },
  card:    { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: L.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: L.border, ...({ boxShadow: Elev.medium.shadow } as any) },
  iconWrap:{ width: 38, height: 38, borderRadius: 10, backgroundColor: L.accent, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  appName: { fontSize: 13, fontWeight: W.bold, color: L.text },
  time:    { fontSize: 11, color: L.textDim, fontWeight: W.medium },
  message: { fontSize: 14, color: L.text, marginTop: 3 },
});

// Notifications screen's own bell icon — NotificationBanner's toast preview
// does the actual "here's what you'll get" demonstration above this.
const nq = StyleSheet.create({
  iconWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: L.accent, alignItems: 'center', justifyContent: 'center' },
});

// ── MyPalIntroContent — animated, minimal, icon-forward ──────────────────────

function MyPalIntroContent({ onContinue }: { onContinue: () => void }) {
  const insets = useSafeAreaInsets();

  const iconScale    = useRef(new Animated.Value(0.5)).current;
  const iconOpacity  = useRef(new Animated.Value(0)).current;
  const glowScale    = useRef(new Animated.Value(0.8)).current;
  const glowOpacity  = useRef(new Animated.Value(0)).current;
  const textOpacity  = useRef(new Animated.Value(0)).current;
  const textY        = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    // Icon entrance
    Animated.parallel([
      Animated.spring(iconScale,   { toValue: 1, friction: 7, tension: 55, useNativeDriver: true }),
      Animated.timing(iconOpacity, { toValue: 1, duration: 320, useNativeDriver: true }),
    ]).start(() => {
      // Glow pulse (loops)
      Animated.loop(Animated.sequence([
        Animated.parallel([
          Animated.timing(glowOpacity, { toValue: 0.55, duration: 1100, useNativeDriver: true }),
          Animated.timing(glowScale,   { toValue: 1.35, duration: 1100, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(glowOpacity, { toValue: 0,    duration: 1100, useNativeDriver: true }),
          Animated.timing(glowScale,   { toValue: 0.8,  duration: 1100, useNativeDriver: true }),
        ]),
      ])).start();
      // Text slides up
      Animated.parallel([
        Animated.timing(textOpacity, { toValue: 1, duration: 380, delay: 120, useNativeDriver: true }),
        Animated.timing(textY,       { toValue: 0, duration: 380, delay: 120, useNativeDriver: true }),
      ]).start();
    });
  }, []);

  return (
    <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* Center content */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
        {/* Icon + glow */}
        <View style={{ alignItems: 'center', justifyContent: 'center', marginBottom: 36 }}>
          {/* Glow ring */}
          <Animated.View style={{
            position: 'absolute',
            width: 120, height: 120, borderRadius: 60,
            backgroundColor: 'rgba(10,132,255,0.10)',
            opacity: glowOpacity,
            transform: [{ scale: glowScale }],
          }} />
          {/* Icon container */}
          <Animated.View style={[mp.iconWrap, { opacity: iconOpacity, transform: [{ scale: iconScale }] }]}>
            <Svg width={44} height={44} viewBox="0 0 24 24">
              <SvgPath d="M12 2.5l1.7 5.3 5.3 1.7-5.3 1.7L12 16.5l-1.7-5.3L5 9.5l5.3-1.7z" fill={L.accent} />
              <SvgPath d="M18.5 14l.8 2.4 2.4.8-2.4.8-.8 2.4-.8-2.4-2.4-.8 2.4-.8z" fill={L.accent} />
            </Svg>
          </Animated.View>
        </View>

        {/* Text */}
        <Animated.View style={{ alignItems: 'center', opacity: textOpacity, transform: [{ translateY: textY }] }}>
          <Text style={mp.headline}>Meet Cue</Text>
          <Text style={mp.sub}>Your AI coach. Chat anytime to adjust your plan or ask anything.</Text>
        </Animated.View>
      </View>

      {/* CTA */}
      <View style={s.bn}>
        <TouchableOpacity style={s.cb} onPress={onContinue} activeOpacity={0.85}>
          <Text style={s.ct}>Build my plan</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const mp = StyleSheet.create({
  iconWrap: { width: 96, height: 96, borderRadius: 28, backgroundColor: 'rgba(10,132,255,0.08)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(10,132,255,0.14)', ...({ boxShadow: Elev.medium.shadow } as any) },
  headline: { fontFamily: FONT.displayBold, fontSize: 34, color: L.text, letterSpacing: -1, textAlign: 'center', marginBottom: 12 },
  sub:      { fontSize: 16, color: L.textSub, textAlign: 'center', lineHeight: 24, letterSpacing: -0.2 },
});

// The "wasted reps" framing (computeWastedReps/cinematicLines, and the
// formGuess question that fed it) is gone — the cinematic graph and plan
// screens now narrate from the real goal-calculation engine
// (lib/onboardingGoals.ts) instead. getRealFormPct still backs
// computeRank's form-points component; with no formGuess question left to
// answer it, it falls straight to the demo-session fallback (also
// typically absent for a fresh onboarding) and then its default.
function getRealFormPct(answers: Record<string, any>): number {
  if (typeof answers.demoGoodReps === 'number' && typeof answers.demoReps === 'number' && answers.demoReps > 0) {
    return Math.round((answers.demoGoodReps / answers.demoReps) * 100);
  }
  return 70;
}

// strengthassesment.html's entered numbers, captured off the DOM by
// STRENGTH_CAPTURE_JS and stored at a.strength (see onStrengthVals wiring).
// Nothing entered (or the assessment never even ran) = 0 points, same as
// every field defaulting to 0 reps — that's the intended behavior, not a
// bug: skipping the assessment should never fake a real result.
function strengthPoints(a: Record<string, any>): number {
  const st = a.strength as
    | { pushup?: { reps?: number }; pullup?: { reps?: number }; squat?: { reps?: number }; deadlift?: { weight?: number; reps?: number } }
    | undefined;
  if (!st) return 0;
  const pushReps = st.pushup?.reps ?? 0;
  const pullReps = st.pullup?.reps ?? 0;
  const squatReps = st.squat?.reps ?? 0;
  const dlWeight = st.deadlift?.weight ?? 0;
  const dlReps = st.deadlift?.reps ?? 0;
  const bw = typeof a.weight === 'number' ? a.weight : 0;

  const pushPts = pushReps >= 40 ? 3 : pushReps >= 25 ? 2 : pushReps >= 10 ? 1 : 0;
  const pullPts = pullReps >= 15 ? 3 : pullReps >= 8 ? 2 : pullReps >= 3 ? 1 : 0;
  const squatPts = squatReps >= 50 ? 3 : squatReps >= 30 ? 2 : squatReps >= 15 ? 1 : 0;
  const dlRatio = bw > 0 && dlReps > 0 ? dlWeight / bw : 0;
  const dlPts = dlRatio >= 2 ? 3 : dlRatio >= 1.5 ? 2 : dlRatio >= 1 ? 1 : 0;
  return pushPts + pullPts + squatPts + dlPts; // 0..12
}

// "Better than N% of new lifters" per sub-tier — replaces the artboard's
// single hardcoded 55%/46% notes (same number regardless of actual rank).
// (2026-12-21) retuned with the rank: PLACEHOLDER numbers (no real population data), but they rise with every step so the line always matches the rank shown.
const RANK_PERCENTILE = [5, 14, 24, 34, 46, 57, 67, 76]; // idx 0..7 = Bronze I..Silver IV

// The starting rank shown on the reveal + the cinematic graph. Derived from
// experience / guessed form % / training duration from the earlier
// questions, PLUS real strength-assessment numbers (strengthPoints above),
// which now dominate the score — without them (assessment skipped or
// nothing entered), the result is capped at Bronze IV; Silver requires the
// assessment to have actually shown real strength (strPts >= 3, e.g. 25+
// push-ups or a bodyweight deadlift). Capped at Silver IV overall —
// onboarding never starts anyone above Silver.
//
// strPts === 0 (assessment skipped or every field left at 0) is forced
// straight to Bronze I, full stop — not just capped at Bronze IV. Letting
// the earlier questions (experience/form-guess/duration) still push a
// zero-effort assessment up to Bronze II-IV was the actual bug behind
// "I answered nothing and still got Bronze II."
function computeRank(a: Record<string, any>): { name: string; tier: string; label: string; idx: number; percentile: number } {
  const exp = ({ 'Beginner': 0, 'Some experience': 1, 'Intermediate': 2, 'Advanced': 3 } as Record<string, number>)[a.experience as string] ?? 0;
  const fp = getRealFormPct(a);
  // (2026-12-21) Ari: 10 push-ups + 10 pull-ups + 40 squats + a skipped deadlift gave Silver I; it should be about Bronze II. The earlier questions now only nudge
  // (0..4 points together), the real numbers decide (0..12), and the score maps onto the ranks through RANK_CUTOFFS (PLACEHOLDER numbers, set from reasoning:
  // normal numbers land in Bronze, Silver needs clearly strong numbers: at least 6 of the 12 strength points AND a score of 10+).
  const expPts = [0, 1, 1, 2][exp] ?? 0;
  const formPts = fp >= 90 ? 1 : 0;
  const dur = DURATION_YEARS[(a.trainDuration as string) ?? ''] ?? 1;
  const durPts = dur >= 5 ? 1 : 0;
  const strPts = strengthPoints(a);
  const score = expPts + formPts + durPts + strPts; // 0..16
  const RANK_CUTOFFS = [3, 7, 9, 10, 12, 14, 15];   // the lowest score for idx 1..7 (idx 0 = Bronze I)
  const rawIdx = RANK_CUTOFFS.filter((c) => score >= c).length;
  const idx = strPts === 0 ? 0 : strPts >= 6 ? Math.max(0, Math.min(7, rawIdx)) : Math.max(0, Math.min(3, rawIdx));
  const name = idx < 4 ? 'Bronze' : 'Silver';
  const tier = ['I', 'II', 'III', 'IV'][idx % 4];
  return { name, tier, label: `${name} ${tier}`, idx, percentile: RANK_PERCENTILE[idx] };
}

// Tells rankrevealwheel's bronze/silver LADDER rows (and get target()) which
// rank to actually land on and display — see the require() comment on
// ONB_HTML.rankReveal. Runs via injectedJavaScriptBeforeContentLoaded, so
// it's on `window` before the artboard's own script reads it.
function rankRevealPreloadJs(a: Record<string, any>): string {
  const rank = computeRank(a);
  const key = rank.name.toLowerCase(); // 'bronze' | 'silver' — the only two computeRank() ever returns
  const note = `Stronger than ${rank.percentile}% of new lifters`;
  return `window.__FORMPAL_RANK_KEY = ${JSON.stringify(key)}; window.__FORMPAL_RANK_LABEL = ${JSON.stringify(rank.label)}; window.__FORMPAL_PERCENTILE_NOTE = ${JSON.stringify(note)};`;
}

// The reel's landed row reads its name/note off the LADDER edit (see
// ONB_HTML.rankReveal's require() comment) — but the footer line right
// below it ("Bronze II is your starting point…") is separate, plain static
// markup, not templated at all, so it can only be fixed post-load. This is
// the actual source of "the bottom text says Bronze II" no matter what the
// reveal actually landed on.
const RANK_REVEAL_FOOTER_JS = `
(function(){
  function apply(){
    var label = window.__FORMPAL_RANK_LABEL;
    if (!label) return false;
    // querySelectorAll('#dc-root div') returns every div in the page,
    // ancestors included — and an ANCESTOR's innerHTML also contains this
    // same substring, since it's just further-down descendant text.
    // Matching on innerHTML with no depth check hit that ancestor FIRST
    // (parents precede their own descendants in document order) and
    // rewrote its entire subtree from a string — destroying the live
    // reel's DOM (refs, running animation, everything) it happened to be
    // sitting inside. That's the actual cause of the reel getting stuck on
    // "Your rank is..." and never landing, not a separate bug.
    // The target div itself has a nested <span> (the "real-time feedback"
    // highlight), so "only touch leaf divs" isn't right either — it'd
    // never match anything. Only replace on the MOST SPECIFIC matching
    // element: one whose own children don't ALSO contain this text (an
    // ancestor's only reason for matching is that a descendant does).
    var els = document.querySelectorAll('#dc-root div');
    var hit = 0;
    for (var i=0;i<els.length;i++){
      var el = els[i];
      var html = el.innerHTML || '';
      if (html.indexOf('Bronze II is your starting point') < 0) continue;
      var isMostSpecific = true;
      for (var c=0;c<el.children.length;c++){
        if ((el.children[c].innerHTML||'').indexOf('Bronze II is your starting point') >= 0) { isMostSpecific = false; break; }
      }
      if (!isMostSpecific) continue;
      // Real default sentence (confirmed by extraction): "Bronze II is
      // your starting point. The right plan and <span>real-time
      // feedback</span> can make the climb clearer." New copy replaces
      // the WHOLE line (no highlighted span needed) — textContent, not
      // innerHTML.replace on just the matched prefix, so none of the
      // original trailing sentence is left dangling after it.
      el.textContent = 'Your plan starts here. Your rank climbs as your form gets cleaner.';
      hit++;
    }
    // Headline — a plain leaf div OUTSIDE/above the reel (separate sibling
    // container, confirmed by extraction), so a simple exact-text leaf
    // match is safe here (none of the reel-DOM-preserving care the footer
    // line above needs — that one sits INSIDE the live reel's own markup).
    var heads = document.querySelectorAll('#dc-root div');
    for (var j=0;j<heads.length;j++){
      var he = heads[j]; if (he.children.length) continue;
      if ((he.textContent||'').trim() === 'Your starting rank is...') { he.textContent = 'Your starting point.'; hit++; }
    }
    return hit >= 1;
  }
  if (!apply()) [150, 400, 900, 1600, 3000].forEach(function(d){ setTimeout(apply, d); });
})();
`;

// ── GuessSlider — 0-100%, single track. Reused now for the form-confidence
// placeholder (screen 22) — the real "how many of your reps do you think
// are actually good form?" copy it was originally built for is gone along
// with the formGuess question, but the slider mechanics are unchanged.
function GuessSlider({ value, onChange, lowLabel = 'None of them', highLabel = 'Every one' }: {
  value: number; onChange: (v: number) => void; lowLabel?: string; highLabel?: string;
}) {
  const [trackWidth, setTrackWidth] = useState(280);
  const [display, setDisplay] = useState(Math.round(value));
  const anim = useRef(new Animated.Value(value)).current;
  const startRef = useRef(value);
  useEffect(() => { anim.setValue(value); setDisplay(Math.round(value)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { startRef.current = (anim as any)._value ?? 50; },
    onPanResponderMove: (_, gs) => {
      const next = Math.max(0, Math.min(100, startRef.current + (gs.dx / trackWidth) * 100));
      anim.setValue(next);
      const r = Math.round(next);
      setDisplay(r); onChange(r);
    },
    onPanResponderRelease: (_, gs) => {
      const next = Math.round(Math.max(0, Math.min(100, startRef.current + (gs.dx / trackWidth) * 100)));
      anim.setValue(next); setDisplay(next); onChange(next);
    },
  })).current;
  const fillW = anim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  const thumbL = anim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  return (
    <View style={{ gap: 20, marginTop: 24 }}>
      <Text style={{ fontFamily: FONT.displayBold, fontSize: 52, color: L.text, letterSpacing: -1.5, textAlign: 'center' }}>{display}%</Text>
      <View
        style={{ height: 52, justifyContent: 'center' }}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        {...pan.panHandlers}
      >
        <View style={{ position: 'absolute', left: 0, right: 0, height: 10, borderRadius: 5, backgroundColor: '#EBEBF0', overflow: 'hidden' }}>
          <Animated.View style={{ height: '100%', width: fillW, backgroundColor: L.accent }} />
        </View>
        <Animated.View style={{ position: 'absolute', left: thumbL, marginLeft: -15, width: 30, height: 30, borderRadius: 15, backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)', ...({ boxShadow: Elev.medium.shadow } as any) }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 12, color: L.textDim }}>{lowLabel}</Text>
        <Text style={{ fontSize: 12, color: L.textDim }}>{highLabel}</Text>
      </View>
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

type AppState =
  | 'welcome' | 'onboarding'
  // Real design artboard (startingpoint.html) between the last question
  // (trainTime, via the "Remembering your answers" overlay) and the rank
  // run — replaces the old native PreRankLoaderScreen placeholder.
  | 'startingPoint'
  // Rank run — straight after it.
  | 'rankWheel' | 'rankAssess' | 'rankReveal'
  // Recovery Route is removed from the flow — rankReveal goes straight to
  // thankYou now, 2 more native beats, then plan-generation.
  | 'thankYou' | 'connectHealth'
  // Real design artboard (readytobuild.html) — one more beat right before
  // plan generation actually kicks off.
  | 'readyToBuild'
  // The pre-paywall pages, in order. saveProgress + tryForFree are native
  // screens spliced in right after plan-ready. Nothing runs after the
  // paywall any more — cardio/cardioTypes/trainTime moved back into the
  // main pre-paywall question flow (see STEPS).
  | 'generatePlan' | 'planReady' | 'saveProgress' | 'tryForFree' | 'trialTimeline' | 'webPaywall'
  // Shown at most once ever per account (device + Supabase flag — see
  // lib/giftOffer.ts) when the paywall is closed without buying.
  | 'giftOffer'
  // After-purchase one-time in-app onboarding — runs once, right before
  // finishOnboarding() actually sends the user into the real app for the
  // first time (inherits "shown once" for free from onboarding.tsx itself
  // only ever running once — no separate flag needed).
  | 'welcomeToFormPal' | 'howFormPalWorks' | 'allowCamera' | 'readyToTrain';

type EditField = 'age' | 'height' | 'weight' | 'experience' | 'mainGoal' | 'trainingLocation' | 'daysPerWeek';

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [appState,  setAppState]  = useState<AppState>('welcome');
  // Brief "Finalizing your rank" beat shown as an OVERLAY on top of the
  // still-mounted strengthAssessment screen (not a navigation to a separate
  // page) — right where Continue was tapped, per explicit ask. See the
  // useEffect below that turns it off and actually advances after a beat.
  const [rankCalcOverlay, setRankCalcOverlay] = useState(false);
  useEffect(() => {
    if (!rankCalcOverlay) return;
    // Matches RANK_CALC_MS (the bar's own fill duration) exactly — advance
    // lands right as the bar finishes, not after an extra dead pause once
    // it's already full.
    const t = setTimeout(() => { setRankCalcOverlay(false); setAppState('rankReveal'); }, RANK_CALC_MS);
    return () => clearTimeout(t);
  }, [rankCalcOverlay]);
  // "Remembering your answers" beat — overlaid on the still-mounted
  // formConfidence WebView (not a navigation to a new screen), same
  // pattern as rankCalcOverlay above. pendingAdvance holds the exact
  // answers snapshot to commit once the bar finishes, so the delayed
  // advance() call below can't pick up a stale/different answers value.
  const [rememberingOverlay, setRememberingOverlay] = useState(false);
  const pendingAdvanceRef = useRef<Record<string, any> | null>(null);
  useEffect(() => {
    if (!rememberingOverlay) return;
    const t = setTimeout(() => {
      setRememberingOverlay(false);
      const ans = pendingAdvanceRef.current;
      pendingAdvanceRef.current = null;
      if (ans) advance(ans);
    }, RANK_CALC_MS);
    return () => clearTimeout(t);
  }, [rememberingOverlay]); // eslint-disable-line react-hooks/exhaustive-deps
  // realistictarget.html's sentence is NOT static text — it's computed by
  // the artboard's OWN reactive component (renderVals(), reading
  // this.props.goal/lbs, default "gain"/12, no live override channel) and
  // interpolated into "{{ verb }} {{ amount }} is a realistic target!"
  // inside an <sc-if> block. The old approach (wait for it to render, then
  // text-match "Gaining 12 lbs is a realistic target!" and swap it) was
  // racing that reactive render and silently losing — same root-cause
  // SHAPE as the Plan Ready header bug from earlier this session (runtime
  // DOM text-injection racing a page's own render), fixed there by editing
  // the artboard directly with a literal token and pre-load string-
  // replacing it instead of searching the DOM at all. Same fix here: the
  // span's reactive content was replaced with the literal marker
  // "__REALISTIC_TARGET_TEXT__" directly in realistictarget.html (not
  // "{{...}}" — that syntax risks the bundler's OWN template engine trying
  // to interpret it as one of its expressions).
  const [rawRealisticTargetHtml, setRawRealisticTargetHtml] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const asset = Asset.fromModule(ONB_HTML.giveRealisticTarget);
        await asset.downloadAsync();
        const uri = asset.localUri || asset.uri;
        const text = await new File(uri).text();
        if (!cancelled) setRawRealisticTargetHtml(text);
      } catch (err) {
        if (__DEV__) console.error('[onboarding] failed to load realistictarget.html as text', err);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const [stepIndex, setStepIndex] = useState(0);
  const [answers,   setAnswers]   = useState<Record<string, any>>({});
  const [deckMounted, setDeckMounted] = useState<string[]>([]);
  const [deckDrawn, setDeckDrawn] = useState<Record<string, boolean>>({});
  const markDeckDrawn = useCallback((id: string) => setDeckDrawn((d) => (d[id] ? d : { ...d, [id]: true })), []);
  const [plan,      setPlan]      = useState<{ focus: string; exercises: WorkoutExercise[] } | null>(null);
  // Which single info field the plan-ready page's pencil opened for editing
  // (null = not editing). Rendered as an overlay so the WebView stays put.
  // (2026-12-19) the edit sheet has its OWN small host: opening it changes only that host's state, never this big screen's (a pencil tap used to re-render the whole
  // onboarding screen before the sheet could appear). setEditField keeps its name for the callers below.
  const editHost = useRef<PlanEditHandle>(null);
  const setEditField = useCallback((f: EditField | null) => { editHost.current?.open(f); }, []);
  // The real generated plan's next workout, for readyToTrain's card — loaded
  // once the user is actually approaching that screen (no need any earlier).
  const [planForReadyScreen, setPlanForReadyScreen] = useState<PlanT | null>(null);
  useEffect(() => {
    if (appState === 'welcomeToFormPal' || appState === 'howFormPalWorks' || appState === 'allowCamera' || appState === 'readyToTrain') {
      if (!planForReadyScreen) loadPlan().then(setPlanForReadyScreen).catch(() => {});
    }
  }, [appState]);

  const fadeAnim  = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  // Hero (welcome screen) + demo (demoClip step) clips. Created
  // unconditionally so the hooks are stable; a null source just renders
  // black until the real files are dropped in (see HERO_VIDEO / DEMO_VIDEO).
  const heroPlayer = useVideoPlayer(HERO_VIDEO, p => { p.loop = true; p.muted = true; });
  const demoPlayer = useVideoPlayer(DEMO_VIDEO, p => { p.loop = true; p.muted = true; p.play(); });

  // expo-video: play() inside the factory can silently no-op on iOS before
  // the source is ready, so the hero clip sat frozen. Kick it on mount and
  // again the moment it reports ready, and keep it looping.
  useEffect(() => {
    if (!HERO_VIDEO) return;
    heroPlayer.play();
    const sub = heroPlayer.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') heroPlayer.play();
    });
    return () => sub.remove();
  }, [heroPlayer]);

  const visibleSteps = getVisibleSteps(answers);
  const currentStep  = visibleSteps[stepIndex];

  // See ShadowPrewarmPool above — once true, a flag never goes back to
  // false (the whole point is to keep each screen's WebView mounted from
  // its trigger point all the way through to when it's actually shown).
  const [shadowMounted, setShadowMounted] = useState<Record<ShadowKey, boolean>>({
    giveGoodHands: false, notAlone: false, readyToBuild: false, startingPoint: false,
  });
  useEffect(() => {
    setShadowMounted((prev) => {
      const next = { ...prev };
      let changed = false;
      // One step before each: 'accomplish' precedes giveGoodHands,
      // 'formConfidence' precedes notAlone AND is early enough to also
      // start startingPoint (nothing but select/multiselect steps in
      // between, all covered by the same fallthrough render below —
      // content is static, no risk of it going stale by the time it's
      // actually shown), 'connectHealth' precedes readyToBuild.
      if (!next.giveGoodHands && currentStep?.id === 'accomplish') { next.giveGoodHands = true; changed = true; }
      if (!next.notAlone && currentStep?.id === 'formConfidence') { next.notAlone = true; changed = true; }
      if (!next.startingPoint && currentStep?.id === 'formConfidence') { next.startingPoint = true; changed = true; }
      if (!next.readyToBuild && appState === 'connectHealth') { next.readyToBuild = true; changed = true; }
      return changed ? next : prev;
    });
  }, [currentStep?.id, appState]);

  // Same delta/verb logic as before (computeGoalPlan-adjacent, not that
  // function itself since this screen wants the RAW delta/direction, not
  // the rate-projected one) — just spliced into the pre-loaded raw HTML
  // text instead of searched for in the live DOM. goalWeight above current
  // -> "Gaining"; below -> "Losing"; equal -> follows the selected goal
  // (no real direction to infer from the numbers at delta 0).
  const realisticTargetHtml = useMemo(() => {
    if (!rawRealisticTargetHtml) return null;
    const sentence = realisticTargetSentence(answers);
    return rawRealisticTargetHtml.replace('__REALISTIC_TARGET_TEXT__', sentence);
  }, [rawRealisticTargetHtml, answers]);

  // ── Global progress — ONE bar, same track/fill, spanning the WHOLE
  // onboarding flow (questions + rank run + post-rank + pre-paywall), not
  // just the question steps — explicit ask, was inconsistent/missing on
  // everything after the last question.
  const RANK_POST_FLOW: AppState[] = [
    'startingPoint', 'rankWheel', 'rankAssess', 'rankReveal',
    'thankYou', 'connectHealth', 'readyToBuild',
    'generatePlan', 'planReady', 'saveProgress', 'tryForFree', 'trialTimeline', 'webPaywall',
  ];
  const TOTAL_FLOW_LEN = visibleSteps.length + RANK_POST_FLOW.length;
  const progress = (() => {
    if (appState === 'onboarding') return visibleSteps.length > 0 ? (stepIndex + 1) / TOTAL_FLOW_LEN : 0;
    const idx = RANK_POST_FLOW.indexOf(appState);
    if (idx === -1) return 1;
    return (visibleSteps.length + idx + 1) / TOTAL_FLOW_LEN;
  })();

  // Same formula as `progress` above, computed for a specific shadow-pool
  // screen regardless of where the user currently is in the flow (needed
  // because these 4 can be MOUNTED well before they're actually current).
  const shadowProgress = (key: ShadowKey): number => {
    if (key === 'readyToBuild' || key === 'startingPoint') {
      const idx = RANK_POST_FLOW.indexOf(key);
      return idx === -1 ? progress : (visibleSteps.length + idx + 1) / TOTAL_FLOW_LEN;
    }
    const stepId = key === 'giveGoodHands' ? 'giveGoodHands' : 'giveFormConfidence';
    const idx = visibleSteps.findIndex((s) => s.id === stepId);
    return idx === -1 ? progress : (idx + 1) / TOTAL_FLOW_LEN;
  };

  // Preload every answer-choice icon up front. They're already require()'d
  // (so Metro bundles them), but each <Image> still decodes lazily the
  // first time it mounts — clicking through screens fast enough outran that
  // decode and showed a blank/glitchy icon for a frame. Asset.loadAsync
  // forces them into the native image cache once, here, before any of them
  // are ever shown.
  //
  // Rank shields included too — RankWheelScreen mounts all 7 cold the
  // instant the last question advances into it, decoding seven PNGs at once
  // on the same frame as the screen swap. That decode stall is what let the
  // Stack navigator's own dark background (#0A0B0C, see app/_layout.tsx)
  // show through for a frame before the wheel's white content painted — the
  // "black screen" during that transition. Warming them here, well before
  // the user can possibly reach that screen, removes the stall.
  useEffect(() => {
    // (inline pictures are objects, already in the app: only real asset ids go through loadAsync)
    try { Asset.loadAsync(Object.values(ICON).filter((v) => typeof v === 'number') as number[]).catch(() => {}); } catch { /* nothing to load */ }
    try { Asset.loadAsync(Object.values(RANK_SHIELD_ASSETS).filter((v) => typeof v === 'number') as number[]).catch(() => {}); } catch { /* nothing to load */ }
  }, []);

  // Direction of the transition currently in flight — read by the fade-in
  // effect below, since it fires after animTrans has already returned.
  // transTick is bumped once per completed animTrans transition; the effect
  // keys on THIS (not stepIndex/appState directly) specifically so it never
  // fires for OTHER stepIndex/appState changes that already animate
  // themselves outside animTrans — e.g. RankWheelScreen's own back handler,
  // which sets both plus runs its own fade/slide inline. Keying on raw
  // stepIndex/appState would double-animate against that.
  const transDirRef = useRef<'forward' | 'back'>('forward');
  const didMountRef = useRef(false);
  const [transTick, setTransTick] = useState(0);

  const animTrans = (dir: 'forward' | 'back', cb: () => void) => {
    const out = dir === 'forward' ? -36 : 36;
    transDirRef.current = dir;
    // Stop whatever's still running on these two shared values first — e.g.
    // the rank-wheel back handler animates them directly outside this
    // function; without stopping it first, a fast back-then-forward could
    // leave two animations fighting over the same value, which is the kind
    // of thing that leaves opacity parked somewhere unexpected (read as a
    // black-screen flash on repeat visits, not the first one).
    fadeAnim.stopAnimation();
    slideAnim.stopAnimation();
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 0, duration: 120, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: out, duration: 120, useNativeDriver: true }),
    ]).start(({ finished }) => {
      // A newer transition interrupted this one (stopAnimation() above) —
      // finished is false, and THAT newer call owns the commit. Firing cb()
      // here too would double-advance stepIndex.
      if (!finished) return;
      // The fade/slide BACK IN used to start right here, imperatively, in
      // the same tick as cb(). cb() flips stepIndex via
      // unstable_batchedUpdates, but that's a state update — React can
      // commit it a tick later than this synchronous callback runs
      // (especially likely under React 18's automatic batching). The
      // native-driven fade-in animation doesn't wait for that: it starts
      // acting on whatever content is STILL actually mounted at this exact
      // instant, which — until React's commit lands — is the OLD question,
      // not the new one. fadeAnim ramping 0→1 on the still-mounted old
      // content is exactly "flashes the question you just answered again
      // quickly, then shows the new one" (the new content, once it does
      // mount, has no fade-in left to play). Moving the fade-in into a
      // useEffect keyed on transTick guarantees it only ever starts AFTER
      // React has committed the new step, since effects run post-commit by
      // contract — there's nothing old left to flash. Batching the tick
      // bump together with cb() keeps them landing in the same render.
      unstable_batchedUpdates(() => { cb(); setTransTick(t => t + 1); });
    });
  };

  // Fade/slide the NEW step in — runs after React has committed it (see the
  // comment in animTrans above for why this can't be imperative there).
  useEffect(() => {
    if (!didMountRef.current) { didMountRef.current = true; return; }
    const inn = transDirRef.current === 'forward' ? 36 : -36;
    slideAnim.setValue(inn);
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transTick]);

  const advance = (ans: Record<string, any>, commit?: () => void) => {
    const vis = getVisibleSteps(ans);
    // (2026-12-21) Continue on the ruler / wheel / text steps passed the new answer here WITHOUT a commit, so an answer he never touched (weight left on the 160 the ruler starts at)
    // was never saved: answers.weight stayed empty, so the goal-weight ruler had no current weight to stop at ("Lose fat at 160 and I could pick above 160"). Always save what we advance with.
    if (!commit) commit = () => setAnswers(ans);
    // commit() (setAnswers) and the state flip below used to be two
    // SEPARATE setState calls fired from inside an Animated .start()
    // callback — outside a React event handler, so not guaranteed to be
    // batched into one render. When they landed as two renders, the FIRST
    // one had the new (committed) answers but the OLD stepIndex/appState —
    // which is exactly the "quickly flashes a different/random question"
    // bug. unstable_batchedUpdates forces both into a single render no
    // matter what triggered this callback.
    if (stepIndex < vis.length - 1) {
      animTrans('forward', () => { unstable_batchedUpdates(() => { commit?.(); setStepIndex(i => i + 1); }); });
    } else {
      // Fade the last question out before the loader mounts, so it isn't a
      // hard white cut into it.
      animTrans('forward', () => { unstable_batchedUpdates(() => { commit?.(); setAppState('startingPoint'); }); });
    }
  };

  const goBack = () => {
    if (stepIndex > 0) {
      animTrans('back', () => setStepIndex(i => i - 1));
    } else {
      setAppState('welcome');
    }
  };

  const handleSelect = (opt: string) => {
    const st = currentStep;
    if (!st) return;
    haptic();
    if (st.type === 'multiselect') {
      const cur = (answers[st.id] as string[]) || [];
      if (st.clearAllOption && opt === st.clearAllOption) {
        const isSel = cur.includes(opt);
        setAnswers({ ...answers, [st.id]: isSel ? [] : [opt] });
      } else {
        const withoutClear = st.clearAllOption ? cur.filter(o => o !== st.clearAllOption) : cur;
        const next = withoutClear.includes(opt)
          ? withoutClear.filter(o => o !== opt)
          : [...withoutClear, opt];
        setAnswers({ ...answers, [st.id]: next });
      }
    } else {
      // No more auto-advance — every question (single-select included) now
      // waits for an explicit Continue tap, so this can just set the
      // answer directly like multiselect does. The old 300ms
      // justSelected/setTimeout dance existed ONLY to avoid flashing a
      // different question mid-auto-advance when a showIf elsewhere
      // reacted to the new answer; with no auto-advance to race, that
      // problem doesn't exist any more.
      setAnswers(reconcileGoalWeight({ ...answers, [st.id]: opt }));
    }
  };

  const finishOnboarding = async () => {
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
    // (2026-12-21) the answers are kept on the phone (they only lived in memory before) and saved to the cloud when signed in
    await saveLocalAnswers(answers); scheduleSnapshotPush(500);
    // (2026-12-21) THE REAL PLAN: built from his answers (days, place and equipment, injuries, session length, goal, experience). Nothing did this before: a new user got the
    // starter template. Not when this sign-in already brought his plan down from the cloud.
    try { if (!wasRestoredFromCloud()) await usePlanStore.getState().createPlan(planProfileFromAnswers(answers)); } catch (e) { if (__DEV__) console.log('[onboarding] plan build failed (non-fatal):', e); }
    // "Quick workout tips" (Ari's design) once, right after onboarding; then Home
    const tipsSeen = await AsyncStorage.getItem(CAMERA_TIPS_KEY).catch(() => null);
    router.replace(cameraTipsRoute(tipsSeen) as any);
  };

  // ── The design-page deck (see OnbWebDeck) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  const FLOW_AFTER_PAYWALL: AppState[] = ['giftOffer', 'welcomeToFormPal', 'howFormPalWorks', 'allowCamera', 'readyToTrain'];
  const flowPosOfState = (st: AppState): number => {
    const i = RANK_POST_FLOW.indexOf(st); if (i >= 0) return visibleSteps.length + i;
    const j = FLOW_AFTER_PAYWALL.indexOf(st); return j >= 0 ? visibleSteps.length + RANK_POST_FLOW.length + j : -1;
  };
  const curPos = appState === 'onboarding' ? stepIndex : appState === 'welcome' ? -1 : flowPosOfState(appState);
  const progOf = (pos: number) => (pos + 1) / TOTAL_FLOW_LEN;
  const rankNow = computeRank(answers);
  const deckSpecs: DeckSpec[] = [];
  visibleSteps.forEach((st, i) => {
    if (st.type !== 'webview' || !st.htmlKey) return;
    deckSpecs.push({
      id: 'step:' + st.id, htmlKey: st.htmlKey, pos: i, isStep: true,
      eligible: st.htmlKey !== 'giveRealisticTarget' || !!realisticTargetHtml,
      props: {
        // pre-load token replace for the realistic-target sentence (see realisticTargetHtml)
        htmlOverride: st.htmlKey === 'giveRealisticTarget' ? realisticTargetHtml ?? undefined : undefined,
        progress: progOf(i),
        // plan comparison keeps its own entrance (the chart draws in: it now plays when the page is shown); every other step page is still
        extraJsBeforeLoad: st.htmlKey !== 'giveVsWithout' ? SUPPRESS_DC_ANIM_JS : undefined,
        extraJs: st.htmlKey !== 'giveRealisticTarget' && st.webviewInject ? st.webviewInject(answers) : undefined,
        onAdvance: () => advance(answers),
        onBack: goBack,
        onEditValue: (field: string, value: string) => { const num = parseFloat(value); setAnswers((a) => ({ ...a, [field]: isNaN(num) ? value : num })); },
      },
    });
  });
  // the pages after the paywall (gift offer, welcome, how it works, camera, ready to train) start loading only once he is ON the paywall: not while the
  // plan page, the trial reminder and the paywall themselves are loading (too much at once made "building your plan" laggy before, 2026-11-27)
  const afterPaywall = curPos >= flowPosOfState('webPaywall');
  const statePage = (st: AppState, htmlKey: keyof typeof ONB_HTML, props: DeckSpec['props'], extra: Partial<DeckSpec> = {}) =>
    deckSpecs.push({ id: 'state:' + st, htmlKey, pos: flowPosOfState(st), eligible: FLOW_AFTER_PAYWALL.includes(st) ? afterPaywall : undefined, props: { progress: RANK_POST_FLOW.includes(st) ? progOf(flowPosOfState(st)) : undefined, ...props }, ...extra });
  statePage('startingPoint', 'startingPoint', { extraJsBeforeLoad: SUPPRESS_DC_ANIM_JS, onAdvance: () => setAppState('rankWheel'), onBack: () => setAppState('onboarding') });
  statePage('rankAssess', 'strengthAssessment', { onAdvance: () => setRankCalcOverlay(true), onBack: () => setAppState('rankWheel'), onStrengthVals: (vals) => setAnswers((a) => ({ ...a, strength: vals })) });
  // the reveal lands on HIS rank: built once his strength answers are in ("Reading your answers"), built again only if the rank itself changes
  statePage('rankReveal', 'rankReveal', { extraJsBeforeLoad: rankRevealPreloadJs(answers), extraJs: RANK_REVEAL_FOOTER_JS, onAdvance: () => setAppState('thankYou'), onBack: () => setAppState('rankAssess') },
    { id: 'state:rankReveal:' + rankNow.label, eligible: rankCalcOverlay || curPos >= flowPosOfState('rankReveal') });
  statePage('thankYou', 'thankYou', { extraJsBeforeLoad: SUPPRESS_DC_ANIM_JS, extraJs: thankYouInject(), onAdvance: () => setAppState('connectHealth'), onBack: () => setAppState('rankReveal') });
  statePage('readyToBuild', 'readyToBuild', { extraJsBeforeLoad: SUPPRESS_DC_ANIM_JS, onAdvance: () => setAppState('generatePlan'), onBack: () => setAppState('connectHealth') });
  statePage('generatePlan', 'generatePlan', { onAdvance: () => setAppState('planReady'), onBack: () => setAppState('connectHealth') });
  statePage('giftOffer', 'giftOffer', { onAdvance: () => setAppState('welcomeToFormPal'), onBack: () => setAppState('welcomeToFormPal') });
  statePage('welcomeToFormPal', 'welcomeToFormPal', { onAdvance: () => setAppState('howFormPalWorks'), onBack: () => setAppState('welcomeToFormPal') });
  statePage('howFormPalWorks', 'howFormPalWorks', { onAdvance: () => setAppState('allowCamera'), onBack: () => setAppState('welcomeToFormPal') });
  statePage('allowCamera', 'allowCamera', {
    extraJs: ALLOW_CAMERA_EXTRA_JS, onAdvance: () => setAppState('readyToTrain'), onBack: () => setAppState('howFormPalWorks'),
    onCustomMessage: (msg) => {
      if (msg !== 'requestCameraPermission') return;
      (async () => {
        try {
          // Deferred require — see this file's own import-site comment for why a top-level import crashed the whole screen on any binary that hasn't
          // linked the native module yet.
          const { Camera } = require('expo-camera') as typeof import('expo-camera');
          await Camera.requestCameraPermissionsAsync();
        } catch (e) {
          if (__DEV__) console.log('[onboarding] camera permission request failed (native module not linked yet?):', e);
        }
        setAppState('readyToTrain');
      })();
    },
  });
  {
    const nextWorkout = planForReadyScreen?.workouts?.[planForReadyScreen.currentWorkoutIndex ?? 0] ?? null;
    statePage('readyToTrain', 'readyToTrain', {
      extraJs: readyToTrainInject(nextWorkout?.splitLabel ?? null, nextWorkout ? `${nextWorkout.exercises.length} exercise${nextWorkout.exercises.length === 1 ? '' : 's'}` : null),
      onAdvance: () => void finishOnboarding(), onBack: () => setAppState('allowCamera'),
    }, { id: 'state:readyToTrain:' + (nextWorkout?.splitLabel ?? '-'), eligible: afterPaywall && (!!planForReadyScreen || appState === 'readyToTrain') });
  }
  const deckActiveId: string | null =
    appState === 'onboarding' ? (currentStep?.type === 'webview' && currentStep.htmlKey ? 'step:' + currentStep.id : null)
    : (deckSpecs.find((sp) => sp.id === 'state:' + appState || sp.id.startsWith('state:' + appState + ':'))?.id ?? null);
  const deckWanted = deckSpecs
    .filter((sp) => sp.eligible !== false && sp.pos >= 0 && ((sp.pos >= curPos - 1 && (sp.pos <= curPos + DECK_AHEAD || (deckMounted.includes(sp.id) && sp.pos <= curPos + DECK_KEEP))) || sp.id === deckActiveId))
    .sort((x, y) => (x.id === deckActiveId ? -1 : y.id === deckActiveId ? 1 : Math.abs(x.pos - curPos - 0.5) - Math.abs(y.pos - curPos - 0.5)))
    .map((sp) => sp.id);
  const deckWantedKey = deckWanted.join('|');
  // drop what is no longer wanted at once (and forget that it was drawn); the page he is on is mounted at once
  useEffect(() => {
    setDeckMounted((prev) => {
      const keep = prev.filter((id) => deckWanted.includes(id));
      if (deckActiveId && !keep.includes(deckActiveId)) keep.push(deckActiveId);
      if (keep.length === prev.length && keep.every((id, i) => id === prev[i])) return prev;
      setDeckDrawn((d) => { const n: Record<string, boolean> = {}; keep.forEach((id) => { if (d[id]) n[id] = true; }); return n; });
      return keep;
    });
  }, [deckWantedKey, deckActiveId]); // eslint-disable-line react-hooks/exhaustive-deps
  // the rest are started one at a time, nearest first
  useEffect(() => {
    const next = deckWanted.find((id) => !deckMounted.includes(id));
    if (!next) return;
    const t = setTimeout(() => setDeckMounted((m) => (m.includes(next) ? m : [...m, next])), deckMounted.length ? DECK_STAGGER_MS : 0);
    return () => clearTimeout(t);
  }, [deckWantedKey, deckMounted]); // eslint-disable-line react-hooks/exhaustive-deps
  // On screen: the current page once it is drawn; until then the page that was on screen (if the screen before was a design page too) stays.
  const deckLastShown = useRef<string | null>(null);
  let deckShowId: string | null = null;
  if (deckActiveId && deckDrawn[deckActiveId] && deckMounted.includes(deckActiveId)) deckShowId = deckActiveId;
  else if (deckActiveId && deckLastShown.current && deckMounted.includes(deckLastShown.current) && deckDrawn[deckLastShown.current]) deckShowId = deckLastShown.current;
  deckLastShown.current = deckActiveId ? deckShowId : null;
  // [ONB-SPEED] dev log for the phone: how long after the switch the page was on screen, and whether it was already loaded
  const deckSwitchRef = useRef<{ id: string | null; at: number; ready: boolean; logged: boolean }>({ id: null, at: 0, ready: false, logged: true });
  if (deckSwitchRef.current.id !== deckActiveId) deckSwitchRef.current = { id: deckActiveId, at: Date.now(), ready: !!(deckActiveId && deckDrawn[deckActiveId]), logged: !deckActiveId };
  useEffect(() => {
    const sw = deckSwitchRef.current;
    if (sw.logged || !sw.id || deckShowId !== sw.id) return;
    sw.logged = true;
    const id = sw.id, at = sw.at, ready = sw.ready;
    requestAnimationFrame(() => { if (__DEV__) console.log(`[ONB-SPEED] ${id}: on screen ${Date.now() - at}ms after the switch (${ready ? 'was already loaded and drawn' : 'had to wait for it to load'})`); });
  });
  useEffect(() => { if (__DEV__) console.log(`[ONB-SPEED] deck: ${deckMounted.length} page(s) loaded: ${deckMounted.join(', ')}`); }, [deckMounted.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── WELCOME — Cal-AI style: white screen, a small floating phone mock
  // playing the demo clip, one bold line + "Get Started" + Sign In.

  const nativeEl = (() => {
  if (appState === 'welcome') {
    return (
      <View style={[h.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={h.stage}>
          {/* demovid.mov is already a phone screen-recording — no device frame
              around it (that read as a phone-in-a-phone-case). Just the clip. */}
          <View style={h.videoCard}>
            {HERO_VIDEO
              ? <VideoView
                  player={heroPlayer}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  nativeControls={false}
                />
              : <View style={[StyleSheet.absoluteFill, { backgroundColor: '#111114' }]} />}
          </View>
        </View>

        <View style={h.bottom}>
          <Text style={h.headline}>Your phone becomes{'\n'}your form coach</Text>
          <TouchableOpacity
            style={h.cta}
            activeOpacity={0.9}
            onPress={() => { haptic(Haptics.ImpactFeedbackStyle.Medium); setStepIndex(0); setAppState('onboarding'); }}
          >
            <Text style={h.ctaTxt}>Get Started</Text>
          </TouchableOpacity>
          {/* (round 16) this link never signed anyone in (it just started the flow again), so it is not shown in store builds; returning users sign in on the Save your progress screen */}
          {__DEV__ ? (
          <TouchableOpacity
            style={h.signinWrap}
            hitSlop={8}
            activeOpacity={0.7}
            // TODO(auth): real sign-in — for now it just enters the flow.
            onPress={() => { haptic(); setStepIndex(0); setAppState('onboarding'); }}
          >
            <Text style={h.signin}>Already have an account? <Text style={h.signinBold}>Sign In</Text></Text>
          </TouchableOpacity>
          ) : null}
        </View>

        {/* DEV — skip straight to the rank run. Absolute so it doesn't take
            layout space away from the phone. */}
        <TouchableOpacity
          onPress={() => { haptic(); setAppState('rankWheel'); }}
          style={h.devWrap}
          activeOpacity={0.6}
        >
          <Text style={h.dev}>skip to rank (dev)</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── ONBOARDING ───────────────────────────────────────────────────────────────

  if (appState === 'onboarding' && currentStep) {
    const st = currentStep;

    const header = (
      <View style={s.qh}>
        <OnbBackButton onPress={goBack} />
        <View style={s.pc}>
          <View style={s.pt}><View style={[s.pf, { width: `${progress * 100}%` }]} /></View>
        </View>
        <TouchableOpacity onPress={finishOnboarding} style={s.skipBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={s.skipTxt}>Skip</Text>
        </TouchableOpacity>
      </View>
    );

    // Wheel
    if (st.type === 'wheel') {
      const isHeight   = st.wheelKind === 'height';
      const opts       = isHeight ? HEIGHT_OPTIONS : AGE_OPTIONS;
      const defaultVal = isHeight ? `5'8"` : '16';
      const wheelVal   = (answers[st.id] as string) || defaultVal;
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <Animated.View style={{ flex: 1, opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}>
              <View style={s.qBlock}>
                <Text style={s.qq}>{noOrphan(st.question)}</Text>
                {!!st.subtitle && <Text style={s.qqSub}>{st.subtitle}</Text>}
              </View>
              <Picker selectedValue={wheelVal} onValueChange={(v) => { Haptics.selectionAsync(); setAnswers({ ...answers, [st.id]: v as string }); }} style={{ height: 230, marginTop: 8 }} itemStyle={{ color: L.text, fontSize: 28, fontWeight: '600' }}>
                {opts.map(o => <Picker.Item key={o} label={o} value={o} />)}
              </Picker>
            </Animated.View>
            <View style={s.bn}>
              <TouchableOpacity style={s.cb} onPress={() => advance({ ...answers, [st.id]: wheelVal })} activeOpacity={0.85}>
                <Text style={s.ct}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }


    // Slider (home/gym split)
    if (st.type === 'slider') {
      const sliderVal = typeof answers[st.id] === 'number' ? (answers[st.id] as number) : 50;
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <Animated.View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 10, opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}>
              <Text style={s.qq}>{noOrphan(st.question)}</Text>
              <View style={{ flex: 1, justifyContent: 'center' }}>
                <HomeSplitSlider value={sliderVal} onChange={(v) => setAnswers({ ...answers, [st.id]: v })} />
              </View>
            </Animated.View>
            <View style={s.bn}>
              <TouchableOpacity style={s.cb} onPress={() => { const ans = { ...answers, [st.id]: sliderVal }; setAnswers(ans); advance(ans); }} activeOpacity={0.85}>
                <Text style={s.ct}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }

    // Ruler (desired weight, relative to the already-entered current weight)
    if (st.type === 'ruler') {
      const rulerDefault = st.id === 'goalWeight' && typeof answers.weight === 'number' ? (answers.weight as number) : 160;
      const rulerVal = typeof answers[st.id] === 'number' ? (answers[st.id] as number) : rulerDefault;
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <Animated.View style={{ flex: 1, opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}>
              <View style={s.qBlock}>
                <Text style={s.qq} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{noOrphan(st.question)}</Text>
                {!!st.subtitle && <Text style={s.qqSub}>{st.subtitle}</Text>}
              </View>
              <View style={{ marginTop: 12, paddingHorizontal: 24 }}>
                {/* BUG FOUND (traced per explicit ask): 'weight' and
                    'goalWeight' are both type:'ruler', rendered through
                    this SAME JSX call site — React reconciles them as the
                    SAME component instance (same type, same tree position,
                    no key), not a fresh mount per step. WeightRulerSlider's
                    PanResponder is a useRef(PanResponder.create(...)),
                    created ONCE — its closures captured min/max from
                    whichever step happened to mount it FIRST (always
                    'weight', which has no clamp), and never saw later
                    prop changes. The clamp code itself was correct; it
                    just never ran with current values. key={st.id} forces
                    a real remount on every step change, so a fresh
                    PanResponder closes over the CURRENT min/max/value
                    every time — this also fixes "including the initial
                    value" per the ask, since the one-time mount-sync
                    effect now actually re-fires per step too. */}
                <WeightRulerSlider
                  key={st.id}
                  value={rulerVal}
                  onChange={(v) => setAnswers({ ...answers, [st.id]: v })}
                  min={st.id === 'goalWeight' && typeof answers.mainGoal === 'string' && answers.mainGoal.startsWith('Build muscle') ? answers.weight : undefined}
                  max={st.id === 'goalWeight' && typeof answers.mainGoal === 'string' && isLoseGoal(answers.mainGoal) ? answers.weight : undefined}
                />
              </View>
              {st.id === 'goalWeight' && typeof answers.weight === 'number' && (
                <Text style={s.goalDelta}>
                  {rulerVal < answers.weight
                    ? `Lose: ${Math.round(answers.weight - rulerVal)} lbs`
                    : rulerVal > answers.weight
                    ? `Gain: ${Math.round(rulerVal - answers.weight)} lbs`
                    : 'Same as your current weight'}
                </Text>
              )}
            </Animated.View>
            <View style={s.bn}>
              <TouchableOpacity style={s.cb} onPress={() => advance({ ...answers, [st.id]: rulerVal })} activeOpacity={0.85}>
                <Text style={s.ct}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }

    // Text — free-text input (the name step). Continue enabled once there's
    // a non-blank value; the trimmed string is stored as the answer.
    if (st.type === 'text') {
      const raw = typeof answers[st.id] === 'string' ? (answers[st.id] as string) : '';
      const ready = raw.trim().length > 0;
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <Animated.View style={{ paddingHorizontal: 24, paddingTop: 10, flex: 1, opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}>
              <Text style={s.qq}>{noOrphan(st.question)}</Text>
              <View style={{ flex: 1, justifyContent: 'center' }}>
                <TextInput
                  value={raw}
                  onChangeText={(t) => setAnswers({ ...answers, [st.id]: t })}
                  placeholder={st.placeholder}
                  placeholderTextColor={L.textDim}
                  autoFocus
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={() => { if (ready) advance({ ...answers, [st.id]: raw.trim() }); }}
                  style={s.textInput}
                />
              </View>
            </Animated.View>
            <View style={s.bn}>
              <TouchableOpacity style={[s.cb, !ready && s.cbDisabled]} disabled={!ready} onPress={() => advance({ ...answers, [st.id]: raw.trim() })} activeOpacity={0.85}>
                <Text style={[s.ct, !ready && s.ctDisabled]}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }

    // Location bubbles — tap a sphere to pick, then Continue.
    if (st.type === 'locationBubbles') {
      const picked = (answers[st.id] as string) || null;
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <Animated.View style={{ flex: 1, opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}>
              <View style={s.qBlock}>
                <Text style={s.qq}>{noOrphan(st.question)}</Text>
                {!!st.subtitle && <Text style={s.qqSub}>{st.subtitle}</Text>}
              </View>
              <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}>
                <LocationBubbles
                  selected={picked}
                  onPick={(label) => { haptic(); setAnswers({ ...answers, [st.id]: label }); }}
                />
              </View>
            </Animated.View>
            <View style={s.bn}>
              <TouchableOpacity style={[s.cb, !picked && s.cbDisabled]} disabled={!picked} onPress={() => advance(answers)} activeOpacity={0.85}>
                <Text style={[s.ct, !picked && s.ctDisabled]}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }

    // Guess slider — 0-100. Currently only formConfidence uses this.
    if (st.type === 'guessSlider') {
      const val = typeof answers[st.id] === 'number' ? (answers[st.id] as number) : 50;
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <View style={{ flex: 1 }}>
              <View style={s.qBlock}>
                <Text style={s.qq}>{noOrphan(st.question)}</Text>
                {!!st.subtitle && <Text style={s.qqSub}>{st.subtitle}</Text>}
              </View>
              <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}>
                <GuessSlider
                  value={val}
                  onChange={(v) => setAnswers({ ...answers, [st.id]: v })}
                  lowLabel="Not confident at all"
                  highLabel="Very confident"
                />
              </View>
            </View>
            <View style={s.bn}>
              <TouchableOpacity style={s.cb} onPress={() => advance({ ...answers, [st.id]: val })} activeOpacity={0.85}>
                <Text style={s.ct}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }

    // WebView screen — full-screen HTML artifact, its own back button.
    // webviewInject personalizes the artboard's default copy (see Step's
    // own comment). onEditValue reuses the same 'editvalue:field:value'
    // channel planReady's pencil-edit uses — formConfidence's inject posts
    // through it to capture the slider's final value before advancing.
    // A design-page question step (plan comparison, goal pace, realistic target, good hands, Meet Cue, form confidence, not alone): the deck shows it
    // (OnbWebDeck), loaded ahead of time. Nothing native here.
    if (st.type === 'webview' && st.htmlKey) return null;

    // Video clip — full-bleed player (black until the file exists), headline
    // + caption over the bottom, Continue. Used for the demo.
    if (st.type === 'videoClip') {
      return (
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {DEMO_VIDEO
            ? <VideoView player={demoPlayer} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
            : <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ color: 'rgba(255,255,255,0.25)', fontSize: 13, letterSpacing: 0.5 }}>demo clip goes here</Text>
              </View>}
          <LinearGradient
            colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']}
            locations={[0, 0.4, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 24, paddingHorizontal: 28 }}>
            <OnbBackButton onPress={goBack} scheme="dark" />
            <View style={{ flex: 1 }} />
            <Text style={h.title}>{noOrphan(st.question)}</Text>
            {!!st.subtitle && <Text style={h.sub}>{st.subtitle}</Text>}
            <TouchableOpacity style={h.btn} onPress={() => advance(answers)} activeOpacity={0.85}>
              <Text style={h.btnTxt}>Continue</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    // Design-pending placeholder — clearly labeled, no real content yet
    // (#7, #12, #30's native equivalent). Advances with no data to capture.
    if (st.type === 'placeholder') {
      return (
        <OnboardingBackground>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            {header}
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
              <Text style={s.placeholderTag}>PLACEHOLDER. DESIGN COMING</Text>
              <Text style={s.placeholderTitle}>{st.question}</Text>
            </View>
            <View style={s.bn}>
              <TouchableOpacity style={s.cb} onPress={() => advance(answers)} activeOpacity={0.85}>
                <Text style={s.ct}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </OnboardingBackground>
      );
    }

    // "GIVE" interstitials — native, echo the user's own answers back at
    // them. Each gets its own id-branch (same pattern goalPace used to).
    // All share the same centered-text shape, so one small local component
    // instead of repeating the layout 3 times.
    // Select / multiselect
    const isSel = (o: string) => {
      const a = answers[st.id];
      return Array.isArray(a) ? a.includes(o) : a === o;
    };
    // Every question requires an explicit Continue tap now — single-select
    // no longer auto-advances on tap, so it needs the same "has an answer"
    // gate multiselect already had.
    const stepReady = st.type === 'multiselect'
      ? Array.isArray(answers[st.id]) && (answers[st.id] as string[]).length > 0
      : answers[st.id] != null;

    // Back to a scrollable list at normal size — explicit reversal of the
    // earlier "shrink + never scroll" attempt, which read as cramped/too
    // small. Long lists (injuries, equipment) scroll; short ones just sit
    // there with room to spare.
    const _opts = resolveOptions(st.options, answers);

    // trainTime's own Continue doesn't navigate to a new screen — explicit
    // ask (moved here from formConfidence) — it shows the "Remembering
    // your answers" overlay ON this same screen instead, and the
    // overlay's own timer (see the rememberingOverlay effect) is what
    // actually calls advance() once its bar fills.
    const isTrainTime = st.id === 'trainTime';
    return (
      <OnboardingBackground>
        <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
          {/* (round 8) the back button + progress bar + question are part of the scrolling page: they scroll away with the options, never float over them */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 140, flexGrow: 1 }}
            showsVerticalScrollIndicator={false}
          >
            {header}
            <Animated.View style={{ flexGrow: 1, opacity: fadeAnim, transform: [{ translateX: slideAnim }] }}>
            <View style={s.qBlock}>
              <Text style={s.qq}>{noOrphan(st.question)}</Text>
              {!!st.subtitle && <Text style={s.qqSub}>{st.subtitle}</Text>}
            </View>
            <View style={{ paddingHorizontal: 24, flexGrow: 1, justifyContent: 'center' }}>
              {_opts.map((o, i) => {
                const sel = isSel(o.label);
                const sym = o.sfSymbol || 'person.fill';
                return (
                  <AnimatedOption key={`${st.id}-${o.label}`} index={i} style={[s.opt, sel && s.optSel]} onPress={() => handleSelect(o.label)}>
                    <View style={[s.optIcon, o.customIcon && s.optIconBadge]}>
                      {o.customIcon
                        // No tintColor here — these webp icons render as a
                        // solid grey box instead of the silhouette when
                        // tinted (alpha channel isn't coming through), so
                        // show them plain. Most of these have an opaque
                        // white background baked into the image (not
                        // transparent) — clipped into optIconBadge's rounded
                        // square via overflow:hidden instead of showing as a
                        // stark white square against the row.
                        ? <Image source={o.customIcon} style={s.optIconImg} resizeMode="cover" />
                        : <Sym name={sym} size={24} color={sel ? L.accent : L.textSub} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.optTxt, sel && s.optTxtSel]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{o.label}</Text>
                    </View>
                    <View style={[s.radio, sel && s.radioSel]}>
                      {sel && <Sym name="checkmark" size={11} color="#fff" />}
                    </View>
                  </AnimatedOption>
                );
              })}
            </View>
            </Animated.View>
          </ScrollView>
          <View style={s.bn}>
            <TouchableOpacity
              style={[s.cb, !stepReady && s.cbDisabled]}
              disabled={!stepReady}
              onPress={() => {
                if (isTrainTime) {
                  pendingAdvanceRef.current = answers;
                  setRememberingOverlay(true);
                } else {
                  advance(answers);
                }
              }}
              activeOpacity={0.85}
            >
              <Text style={[s.ct, !stepReady && s.ctDisabled]}>Continue</Text>
            </TouchableOpacity>
          </View>
        </View>
        {isTrainTime && rememberingOverlay && <ProgressOverlay label="Reviewing your responses" bottomInset={insets.bottom} />}
      </OnboardingBackground>
    );
  }

  // ── 3 new native beats between the rank run and plan generation ────────────
  // (Recovery Route removed — rankReveal goes straight to thankYou.)

  // Real design artboard (goodhands.html — its content turned out to be
  // this exact privacy/trust screen despite the filename). New subtext
  // per explicit copy change, via thankYouInject.
  // thank you, ready to build, starting point, the strength questions, the rank reveal, building your plan and the after-purchase pages: the deck
  // (OnbWebDeck) shows them. Nothing native.
  if (appState === 'thankYou' || appState === 'readyToBuild' || appState === 'startingPoint' || appState === 'rankAssess' || appState === 'rankReveal'
    || appState === 'giftOffer' || appState === 'welcomeToFormPal' || appState === 'howFormPalWorks' || appState === 'allowCamera' || appState === 'readyToTrain'
    || appState === 'generatePlan' || appState === 'planReady' || appState === 'trialTimeline' || appState === 'webPaywall') return null;

  // (2026-12-19) the real "Connect to Apple Health" screen (components/onboarding/ConnectHealthScreen.tsx) replaces the placeholder that was here
  if (appState === 'connectHealth') {
    return (
      <ConnectHealthScreen
        topInset={insets.top}
        progress={progress}
        onAdvance={() => setAppState('readyToBuild')}
        onBack={() => setAppState('thankYou')}
      />
    );
  }

  // ── Rank run — native screens (rank wheel / reveal + strength assessment).
  // Runs straight after the last question now (no math beat). ───────────────

  // rankWheel + rankAssess share one block now: strengthAssessment (a
  // WebView artboard) used to cold-mount only once the user landed on it —
  // load HTML, decode fonts, run its own paint-detection poll — which is
  // real, unavoidable latency a native-to-native transition doesn't have,
  // and read as "a wait screen for a second". Same prewarm trick DcPagePool
  // already uses for planReady/trialTimeline/paywall: mount it now, hidden,
  // while RankWheelScreen (fully native) is still showing, so by the time
  // the user taps Continue it's already loaded and just fades in.
  if (appState === 'rankWheel') {
    return (
      <View style={{ flex: 1 }}>
        {(
          <RankWheelScreen
            topInset={insets.top}
            progress={progress}
            onAdvance={() => setAppState('rankAssess')}
            onBack={() => {
              // Was a raw setAppState('onboarding') with stepIndex untouched —
              // stepIndex was still whatever it was pointing at BEFORE the last
              // question's answer got committed (advance()'s forward transition
              // commits it only after this screen is already showing). If that
              // answer changed which steps are visible (a showIf toggling
              // elsewhere), the stale stepIndex could land on the wrong step, or
              // past the end of a now-shorter list — currentStep comes back
              // undefined and the screen renders blank/broken. Recompute the
              // "last question" index fresh from the CURRENT answers instead of
              // trusting the old one, and give it the same fade+slide entrance
              // every other back-navigation gets instead of a hard, un-animated cut.
              setStepIndex(Math.max(0, getVisibleSteps(answers).length - 1));
              fadeAnim.stopAnimation();
              slideAnim.stopAnimation();
              fadeAnim.setValue(0);
              slideAnim.setValue(-36);
              setAppState('onboarding');
              Animated.parallel([
                Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
                Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
              ]).start();
            }}
          />
        )}
      </View>
    );
  }

  // ── The pre-paywall WebView pages. generatePlan is a one-shot loading
  // screen; the last three (plan ready / trial / paywall) live in a pool
  // that boots during generatePlan so switching between them is instant.
  if (appState === 'saveProgress') {
    return (
      <SaveProgressScreen
        topInset={insets.top}
        progress={progress}
        answers={answers}
        onAdvance={() => setAppState('tryForFree')}
        onBack={() => setAppState('planReady')}
      />
    );
  }
  if (appState === 'tryForFree') {
    return (
      <TryForFreeScreen
        topInset={insets.top}
        progress={progress}
        onAdvance={() => setAppState('trialTimeline')}
        onBack={() => setAppState('saveProgress')}
      />
    );
  }

  return null;
  })();

  // The plan page, the trial reminder and the paywall (DcPagePool) load from "ready to build" on (the plan page draws its goal from the final answers).
  const poolOn = curPos >= flowPosOfState('readyToBuild') && curPos <= flowPosOfState('webPaywall');
  const poolActiveKey: PoolKey | null = appState === 'planReady' ? 'planReady' : appState === 'trialTimeline' ? 'trialTimeline' : appState === 'webPaywall' ? 'paywall' : null;
  return (
    // White under everything, always: no screen change can ever show the navigator's dark background (the black flashes)
    <View style={{ flex: 1, backgroundColor: '#ffffff' }}>
      <OnbImageWarmer />
      {nativeEl}
      <OnbWebDeck
        specs={deckSpecs}
        mounted={deckMounted}
        showId={deckShowId}
        activeId={deckActiveId}
        topInset={insets.top}
        onDrawn={markDeckDrawn}
        enterAnim={{ opacity: fadeAnim, translateX: slideAnim }}
      />
      {poolOn && (
        <View style={StyleSheet.absoluteFill} pointerEvents={poolActiveKey ? 'box-none' : 'none'}>
          <DcPagePool
            activeKey={poolActiveKey}
            answers={answers}
            topInset={insets.top}
            progressFor={(key) => {
              const st: AppState = key === 'planReady' ? 'planReady' : key === 'trialTimeline' ? 'trialTimeline' : 'webPaywall';
              return progOf(flowPosOfState(st));
            }}
            onAdvance={(from) => {
              if (from === 'planReady') setAppState('saveProgress');
              else if (from === 'trialTimeline') { void askTrialReminderPermission(); setAppState('webPaywall'); }
              // from === 'webPaywall' (the paywall's own CTA) — straight into the app now, nothing runs after the paywall any more.
              else { void scheduleTrialReminder(); void finishOnboarding(); }
            }}
            onBack={(from) => {
              if (from === 'planReady') setAppState('generatePlan');
              else if (from === 'trialTimeline') setAppState('tryForFree');
              else {
                // from === 'webPaywall' — closing the paywall without buying. Explicit ask: show the gift offer, but only the first time this ever
                // happens for this account/device.
                void hasGiftOfferBeenShown().then((shown) => {
                  if (shown) { void finishOnboarding(); return; }
                  void markGiftOfferShown();
                  setAppState('giftOffer');
                });
              }
            }}
            onEditInfo={(f) => setEditField(f as EditField)}
            onEditValue={(field, value) => {
              if (field === 'weight' || field === 'age') {
                const patch = editPatch(field as EditField, value);
                if (Object.keys(patch).length) setAnswers(a => reconcileGoalWeight({ ...a, ...patch }));
              } else if (value.trim()) {
                setAnswers(a => reconcileGoalWeight({ ...a, [field]: value.trim() }));
              }
            }}
          />
        </View>
      )}
      {rankCalcOverlay && <ProgressOverlay label="Reading your answers" bottomInset={insets.bottom} />}
      <PlanEditHost ref={editHost} active={appState === 'planReady'} answers={answers} topInset={insets.top} onSave={(patch) => setAnswers(a => reconcileGoalWeight({ ...a, ...patch }))} />
    </View>
  );
}

export interface PlanEditHandle { open: (f: EditField | null) => void }
export const PlanEditHost = React.memo(forwardRef<PlanEditHandle, { active: boolean; answers: Record<string, any>; topInset: number; onSave: (patch: Record<string, any>) => void }>(function PlanEditHost({ active, answers, topInset, onSave }, ref) {
  const [field, setField] = useState<EditField | null>(null);
  useImperativeHandle(ref, () => ({ open: setField }), []);
  useEffect(() => { if (!active) setField(null); }, [active]);
  if (!field || !active) return null;
  return <EditFieldOverlay field={field} answers={answers} topInset={topInset} onSave={(patch) => { onSave(patch); setField(null); }} onClose={() => setField(null)} />;
}));

// ── EditFieldOverlay — a pencil on the plan-ready page opens ONE field
// here, over the still-mounted page. Number fields get a keyboard; the
// experience field gets its four options. Save/Cancel dismiss it. ────────────

const EXPERIENCE_OPTS = ['Beginner', 'Some experience', 'Intermediate', 'Advanced'];
const MAIN_GOAL_OPTS = ['Build muscle · Gain weight', 'Lose fat · Lose weight', 'Lose fat & build muscle'];
const LOCATION_OPTS = ['Home', 'Gym', 'Mix of both'];
const DAYS_OPTS = ['1 day', '2 days', '3 days', '4 days', '5 days', '6 days'];
// the fields that are a pick from a short list (the plan page's "Your info" pencils): the others are typed
const PICK_OPTS: Partial<Record<EditField, string[]>> = { experience: EXPERIENCE_OPTS, mainGoal: MAIN_GOAL_OPTS, trainingLocation: LOCATION_OPTS, daysPerWeek: DAYS_OPTS };
// what saving a field from the plan page stores. (2026-12-19) Typed weight and age used to be stored as typed: a weight of 0 made the goal date "NaN", 5 or 5000 lbs
// made the plan nonsense. The ruler's own range (70-400 lbs) and the age wheel's (13-85) are the limits; a value outside them is not saved.
function editPatch(field: EditField, val: string): Record<string, any> {
  if (PICK_OPTS[field]) return { [field]: val };
  if (field === 'weight') { const n = parseFloat(val); return Number.isFinite(n) && n >= WEIGHT_MIN && n <= WEIGHT_MAX ? { weight: Math.round(n) } : {}; }
  if (field === 'age') { const n = parseInt(val, 10); return Number.isFinite(n) && n >= 13 && n <= 85 ? { age: n } : {}; }
  return val.trim() ? { [field]: val.trim() } : {};
}
// (2026-12-21) a value that cannot be saved used to close the sheet without a word: say why instead
export function editProblem(field: EditField, val: string): string | null {
  if (Object.keys(editPatch(field, val)).length) return null;
  if (field === 'weight') return `Enter a weight between ${WEIGHT_MIN} and ${WEIGHT_MAX} lb.`;
  if (field === 'age') return 'Enter an age between 13 and 85.';
  return 'Please enter a value.';
}
const FIELD_META: Record<EditField, { title: string; kbd: 'number-pad' | 'default'; ph: string; unit?: string }> = {
  age:        { title: 'age',        kbd: 'number-pad', ph: '27' },
  height:     { title: 'height',     kbd: 'default',    ph: `5'10"` },
  weight:     { title: 'weight',     kbd: 'number-pad', ph: '168', unit: 'lb' },
  experience: { title: 'experience', kbd: 'default',    ph: '' },
  mainGoal:   { title: 'goal',       kbd: 'default',    ph: '' },
  trainingLocation: { title: 'where you train', kbd: 'default', ph: '' },
  daysPerWeek:      { title: 'days per week',   kbd: 'default', ph: '' },
};

function EditFieldOverlay({ field, answers, topInset, onSave, onClose }: {
  field: EditField;
  answers: Record<string, any>;
  topInset: number;
  onSave: (patch: Record<string, any>) => void;
  onClose: () => void;
}) {
  const meta = FIELD_META[field];
  const initial =
    field === 'weight' ? (typeof answers.weight === 'number' ? String(Math.round(answers.weight)) : '') :
    field === 'experience' ? (typeof answers.experience === 'string' ? answers.experience : 'Intermediate') :
    field === 'mainGoal' ? (typeof answers.mainGoal === 'string' ? (isRecompGoal(answers.mainGoal) ? 'Lose fat & build muscle' : answers.mainGoal) : 'Build muscle · Gain weight') :
    field === 'trainingLocation' ? (typeof answers.trainingLocation === 'string' ? answers.trainingLocation : 'Gym') :
    field === 'daysPerWeek' ? (typeof answers.daysPerWeek === 'string' ? answers.daysPerWeek : '3 days') :
    (answers[field] != null ? String(answers[field]) : '');
  const [val, setVal] = useState<string>(initial);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 170, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    const bad = editProblem(field, val);
    if (bad) { setProblem(bad); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); return; }
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    onSave(editPatch(field, val));
  };

  return (
    <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(17,24,39,0.35)' }]} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ width: '100%' }}>
      <Animated.View
        style={{
          width: '100%',
          backgroundColor: L.card, borderTopLeftRadius: 26, borderTopRightRadius: 26,
          paddingHorizontal: 22, paddingTop: 18, paddingBottom: 34,
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [220, 0] }) }],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <Text style={{ fontFamily: FONT.display, fontSize: 20, fontWeight: '600', color: L.text, letterSpacing: -0.3 }}>Edit {meta.title}</Text>
          <LiquidGlassButton
            onPress={onClose}
            hitSlop={12}
            radius={17}
            variant="regular"
            fallbackColor="rgba(255,255,255,0.92)"
            style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.10)' }}
          >
            <Sym name="xmark" size={14} color={L.text} />
          </LiquidGlassButton>
        </View>

        {PICK_OPTS[field] ? (
          <View style={{ gap: 8 }}>
            {(PICK_OPTS[field] as string[]).map(o => {
              const sel = val === o;
              return (
                <TouchableOpacity key={o} onPress={() => { haptic(); setVal(o); }} activeOpacity={0.7}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, borderWidth: 1, borderColor: sel ? L.accent : L.border, backgroundColor: sel ? L.accentSoft : L.card, paddingHorizontal: 16, paddingVertical: 14 }}>
                  <Text style={{ fontSize: 15, color: L.text, fontWeight: sel ? W.semi : W.medium }}>{o}</Text>
                  {sel && <Sym name="checkmark" size={13} color={L.accent} />}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <TextInput
            autoFocus
            value={val}
            onChangeText={(t) => { setVal(t); setProblem(null); }}
            keyboardType={meta.kbd}
            placeholder={meta.ph}
            placeholderTextColor={L.textDim}
            returnKeyType="done"
            onSubmitEditing={save}
            style={{ backgroundColor: L.bg, borderRadius: 14, borderWidth: 1, borderColor: L.border, paddingHorizontal: 16, paddingVertical: 16, fontSize: 22, color: L.text }}
          />
        )}

        {problem ? <Text testID="edit-problem" accessibilityLiveRegion="polite" style={{ marginTop: 10, fontSize: 14, fontWeight: '600', color: '#c4271d' }}>{problem}</Text> : null}
        <TouchableOpacity style={[s.cb, { marginTop: 18 }]} activeOpacity={0.85} onPress={save}>
          <Text style={s.ct}>Save</Text>
        </TouchableOpacity>
      </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  // Progress bar header
  qh: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  // Matches the back button style used everywhere else (rank screens, save
  // progress, try-for-free) — was a flat grey-bordered circle here, a glass
  // one there; same LiquidGlassButton + size now, everywhere.
  bb: {
    width: 34, height: 34, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.10)',
    ...({ boxShadow: '0px 2px 8px rgba(0,0,0,0.10)' } as any),
  },
  pc: { flex: 1, paddingHorizontal: 12 },
  // Starts light, fills BLACK as the user progresses — explicit correction
  // (was the accent blue).
  pt: { height: 4, backgroundColor: 'rgba(17,24,39,0.08)', borderRadius: 2, overflow: 'hidden' },
  pf: { height: 4, backgroundColor: '#111114', borderRadius: 2 },
  skipBtn: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  skipTxt: { fontSize: 14, fontWeight: W.semi, color: L.textSub },

  // Question
  // Left-aligned, pinned right under the header/progress bar — explicit
  // reversal of an earlier "center it in the top-middle" request, which
  // was reading as sitting too low on screen.
  qq:     { fontFamily: FONT.displayBold, fontSize: 32, color: '#111114', lineHeight: 38, marginBottom: 10, letterSpacing: -0.8, textAlign: 'left' },
  qqSub:  { fontSize: 15, color: L.textSub, lineHeight: 21, marginBottom: 8, textAlign: 'left' },
  qBlock: { paddingHorizontal: 28, paddingTop: 6 },
  goalDelta: { fontFamily: FONT.displayBold, fontSize: 20, color: L.text, textAlign: 'center', marginTop: 40, letterSpacing: -0.3 },
  textInput: { backgroundColor: L.card, borderRadius: 16, borderWidth: 1, borderColor: L.border, paddingHorizontal: 18, paddingVertical: 16, fontSize: 18, color: L.text, ...({ boxShadow: Elev.low.shadow } as any) },

  // Design-pending placeholder screens (#7/#12/#30)
  placeholderTag: { fontSize: 11, fontWeight: W.bold, color: L.accent, letterSpacing: 1, marginBottom: 12, textAlign: 'center' },
  placeholderTitle: { fontFamily: FONT.displayBold, fontSize: 24, color: L.text, textAlign: 'center', letterSpacing: -0.5 },

  // "GIVE" interstitials — centered narration echoing the user's own answers.
  giveTitle: { fontFamily: FONT.displayBold, fontSize: 30, color: L.text, textAlign: 'center', letterSpacing: -0.8, lineHeight: 36 },
  giveSub: { fontSize: 15.5, color: L.textSub, textAlign: 'center', lineHeight: 22, marginTop: 14, maxWidth: 320 },

  // Options
  // Vertical padding cut — explicit ask: "too much empty space above/below
  // the text, fewer choices fit, users have to scroll. Keep the text size,
  // cut the vertical padding." Text size (optTxt, below) and optIcon's
  // 44px slot are both untouched — only the row's own top/bottom padding
  // and the gap between rows shrank (18->12, 10->8).
  opt:        { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: L.card, borderRadius: 20, borderWidth: 1, borderColor: L.border, paddingHorizontal: 18, paddingVertical: 12, marginBottom: 8, ...({ boxShadow: Elev.low.shadow } as any) },
  optSel:     { borderColor: L.accent, backgroundColor: L.accentSoft },
  // No boxed background — selection is already conveyed by the icon's own
  // color (accent when selected, muted gray otherwise, see the render
  // above), so the gray square backdrop was pure redundant chrome, not
  // carrying its own information. Fixed-width slot only, to keep every
  // option's label starting at the same x position regardless of glyph width.
  optIcon:      { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  optIconBadge: { borderRadius: 13, overflow: 'hidden', backgroundColor: L.card, borderWidth: 1, borderColor: L.border },
  // Smaller than optIconBadge's 44×44 on purpose — filling the badge exactly
  // (cover, edge-to-edge) cropped these icons' own glyphs at the edges.
  // Leaving margin inside the same-size badge keeps the glyph fully visible.
  optIconImg:   { width: 32, height: 32 },
  optTxt:     { fontSize: 17, fontWeight: W.medium, color: L.text, letterSpacing: -0.2 },
  optTxtSel:  { fontWeight: W.semi },
  radio:      { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: 'rgba(17,24,39,0.12)', alignItems: 'center', justifyContent: 'center' },
  radioSel:   { backgroundColor: L.accent, borderColor: L.accent },

  // Bottom bar — no background/border now, just the button floating directly
  // on AppBackground's colorful gradient (was an opaque white bar with a
  // hairline top border, reported as an unwanted "white box"). The button
  // itself (cb, solid dark pill) still reads clearly without a backing
  // surface, so nothing here was actually load-bearing for legibility.
  bn:         { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 24, paddingBottom: 24, paddingTop: 16 },
  cb:         { backgroundColor: '#111114', borderRadius: 999, height: 58, justifyContent: 'center', alignItems: 'center', ...({ boxShadow: '0px 16px 30px -16px rgba(17,17,20,0.6)' } as any) },
  cbDisabled: { backgroundColor: '#EBEBF0' },
  ct:         { fontFamily: FONT.displayBold, fontSize: 16.5, color: '#fff', letterSpacing: -0.2 },
  ctDisabled: { color: L.textDim },

  // Welcome
  logoDot:       { width: 12, height: 12, borderRadius: 6, backgroundColor: L.accent, marginBottom: 20 },
  wordmarkBig:   { fontSize: 13, fontWeight: W.bold, color: L.textDim, textAlign: 'center', letterSpacing: 2.5, marginBottom: 32 },
  welcomeTitle:  { fontFamily: FONT.displayBold, fontSize: 32, color: L.text, textAlign: 'center', lineHeight: 40, letterSpacing: -1, marginBottom: 14 },
  welcomeSub:    { fontSize: 15, color: L.textSub, textAlign: 'center', lineHeight: 23, marginBottom: 48, paddingHorizontal: 8 },
  primaryBtn:    { backgroundColor: L.btnDark, borderRadius: 100, paddingVertical: 18, alignItems: 'center', ...({ boxShadow: Elev.medium.shadow } as any) },
  primaryBtnTxt: { fontFamily: FONT.displayBold, fontSize: 17, color: '#fff', letterSpacing: 0.1 },

  // Payoff
  projRow:        { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sectionIconWrap:{ width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(10,132,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  qs:             { fontSize: 11, fontWeight: W.bold, color: L.accent, letterSpacing: 1.5 },
  qsub:           { fontSize: 14, color: L.textSub, lineHeight: 21, marginBottom: 24, letterSpacing: -0.1 },
  heroCard:       { backgroundColor: L.card, borderRadius: 22, borderWidth: 1, borderColor: L.border, padding: 20, marginBottom: 16, ...({ boxShadow: Elev.medium.shadow } as any) },
  heroLabel:      { fontSize: 11, fontWeight: W.bold, color: L.textDim, letterSpacing: 1.5, marginBottom: 6 },
  heroFocus:      { fontFamily: FONT.displayBold, fontSize: 24, color: L.text, letterSpacing: -0.6, marginBottom: 16 },
  exRow:          { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: L.border },
  exName:         { fontSize: 15, fontWeight: W.semi, color: L.text, letterSpacing: -0.2 },
  exScheme:       { fontSize: 13, color: L.textSub, marginTop: 2 },
  fcTag:          { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(10,132,255,0.08)', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 100 },
  fcTxt:          { fontSize: 11, fontWeight: W.bold, color: L.accent, letterSpacing: 0.2 },
});

// Hero / video-clip overlays — white text on a dark clip.
const WELCOME_VIDEO_W = Math.min(Dimensions.get('window').width * 0.78, 348);

const h = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff', paddingHorizontal: 24 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 20 },
  videoCard: {
    width: WELCOME_VIDEO_W, aspectRatio: 9 / 19.5, maxHeight: '100%',
    borderRadius: 34, overflow: 'hidden', backgroundColor: '#000',
  },
  bottom: { paddingTop: 4, paddingBottom: 10 },
  headline: {
    fontFamily: FONT.displayBlack, fontSize: 30, lineHeight: 36, color: '#111114',
    letterSpacing: -1, textAlign: 'center', marginBottom: 18,
  },
  cta: {
    backgroundColor: '#111114', borderRadius: 100, height: 62,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaTxt: { fontFamily: FONT.displayBold, fontSize: 17, color: '#fff', letterSpacing: -0.2 },
  signinWrap: { alignSelf: 'center', marginTop: 14, paddingVertical: 4 },
  signin: { fontFamily: FONT.display, fontSize: 14.5, color: '#6e6e77', letterSpacing: -0.1 },
  signinBold: { fontFamily: FONT.displayBold, color: '#111114' },
  devWrap: { position: 'absolute', left: 0, right: 0, bottom: 2, alignItems: 'center', padding: 6 },
  dev: { fontSize: 11, color: '#c8c8cf', fontWeight: '600' },

  // Dark full-bleed video overlay text — still used by the `videoClip` step type.
  title:  { fontFamily: FONT.displayBold, fontSize: 34, color: '#fff', letterSpacing: -1, lineHeight: 40, marginBottom: 12 },
  sub:    { fontSize: 15, color: 'rgba(255,255,255,0.82)', lineHeight: 22, marginBottom: 24 },
  btn:    { backgroundColor: '#fff', borderRadius: 100, paddingVertical: 18, alignItems: 'center' },
  btnTxt: { fontFamily: FONT.displayBold, fontSize: 16, color: '#0B1020', letterSpacing: 0.1 },
});
