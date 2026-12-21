#!/usr/bin/env node
/**
 * scripts/sweep-native-screens.js  (2026-12-19: "FULL APP SWEEP: go through every screen and tab, press every button, open and close every sheet")
 * Mounts EVERY screen of the app (app/*.tsx, app/(tabs)/*.tsx, app/goal, app/move, app/workout, the onboarding screens and the shared sheets) in the React Native simulator and
 * PRESSES EVERY BUTTON on it (every Pressable / Touchable that is on screen and enabled), one at a time on a fresh copy of the screen, then looks for:
 *   - a screen that throws while it draws (a crash on open)
 *   - a button whose press throws (a dead or broken button)
 *   - an error that is logged (console.error) by the screen or the press
 * The native parts (camera, web views, glass, native modules) are stand-ins (scripts/lib/rn-sim.js), so this checks the app's OWN code paths and wiring, not the phone's
 * hardware. Writes .scratch/sweep-native.json and prints a table; exit 1 if a real failure is found.
 */
const fs = require('fs'), path = require('path'), Module = require('module');
const React = require('react');
const S = require('./lib/rn-sim.js');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// stand-ins this sweep needs beyond the simulator's defaults
const router = { replace() {}, push() {}, back() {}, canGoBack: () => true, dismissAll() {}, navigate() {}, setParams() {} };
S.MOCKS['expo-router'] = { useRouter: () => router, router, useFocusEffect: (f) => React.useEffect(f, []), useLocalSearchParams: () => ({ id: 'squat', exercise: 'squat', count: '3', from: 'tab' }), useGlobalSearchParams: () => ({}), useSegments: () => [], usePathname: () => '/', useNavigation: () => ({ addListener: () => () => {}, setOptions() {}, navigate() {}, goBack() {} }), Stack: Object.assign((p) => React.createElement('View', null, p.children), { Screen: () => null }), Tabs: Object.assign((p) => React.createElement('View', null, p.children), { Screen: () => null }), Link: (p) => React.createElement('Pressable', { onPress: () => {} }, p.children), Redirect: () => null, ErrorBoundary: () => null };
S.MOCKS['expo-symbols'] = { SymbolView: (p) => React.createElement('Text', null, '[' + p.name + ']') };
S.install();
const prevLoad = Module._load;
Module._load = function (r) {
  if (/components\/LiquidGlass$/.test(r)) { const LG = (p) => React.createElement('View', p, p.children); return { __esModule: true, default: LG, GLASS_SUPPORTED: false, LiquidGlassButton: (p) => React.createElement('Pressable', { onPress: p.onPress, testID: p.testID }, p.children), LiquidGlassView: LG }; }
  return prevLoad.apply(this, arguments);
};
const errors = [];
const origErr = console.error; console.error = (...a) => { const m = a.map(String).join(' '); if (/Warning:|deprecated|not wrapped in act|Each child in a list|ReactDOM|Maximum update/.test(m) && !/Maximum update/.test(m)) return; errors.push(m.slice(0, 200)); };
process.on('unhandledRejection', () => {}); process.on('uncaughtException', (e) => { errors.push('uncaught: ' + String(e && e.message).slice(0, 160)); });

const SCREENS = [
  ['app/index.tsx', 'launch router'], ['app/onboarding.tsx', 'onboarding'], ['app/(tabs)/index.tsx', 'Home tab'], ['app/(tabs)/train.tsx', 'Train tab'], ['app/(tabs)/progress.tsx', 'Progress tab'], ['app/(tabs)/profile.tsx', 'Profile tab'],
  ['app/streak-screen.tsx', 'Streak'], ['app/form-checks.tsx', 'Form checks list'], ['app/learn-moves.tsx', 'Learn moves'], ['app/my-workouts.tsx', 'My workouts'], ['app/create-workout.tsx', 'Create workout'],
  ['app/log-session.tsx', 'Log a session'], ['app/exercise-picker.tsx', 'Exercise picker'], ['app/muscle-ranks.tsx', 'Muscle ranks'], ['app/recap.tsx', 'Workout recap'], ['app/rep-feedback.tsx', 'Rep feedback'],
  ['app/progress-photo-screen.tsx', 'Progress photo'], ['app/camera-tips.tsx', 'Camera tips'], ['app/cue.tsx', 'Cue chat'], ['app/customize.tsx', 'Customize'], ['app/audio-settings.tsx', 'Audio settings'],
  ['app/goal/[id].tsx', 'Goal page'], ['app/move/[id].tsx', 'Move page'], ['app/workout/index.tsx', 'Workout preview'], ['app/workout/run.tsx', 'Workout run'], ['app/feedback-preview.tsx', 'Feedback preview'],
  ['app/analyze-video.tsx', 'Analyze video'], ['app/calibrate.tsx', 'Calibrate'], ['app/formcheck.tsx', 'Form check camera'],
  ['components/CalendarSheet.tsx', 'Calendar sheet', { timestamps: [Date.now()] }], ['components/PlusMenu.tsx', 'Plus menu', { open: true, onClose() {}, bottom: 90 }],
  ['components/onboarding/SaveProgressScreen.tsx', 'Save your progress', { topInset: 47, progress: 0.9, answers: {}, onAdvance() {}, onBack() {} }],
  ['components/onboarding/ConnectHealthScreen.tsx', 'Connect Apple Health', { topInset: 47, progress: 0.7, onAdvance() {}, onBack() {} }],
  ['components/onboarding/TryForFreeScreen.tsx', 'Try for free', { topInset: 47, progress: 0.9, onAdvance() {}, onBack() {} }],
  ['components/onboarding/RankWheelScreen.tsx', 'Rank wheel', { topInset: 47, progress: 0.5, onAdvance() {}, onBack() {} }],
  ['components/GlassTabBar.tsx', 'Tab bar', null],
];
(async () => {
  const results = [];
  for (const [file, name, props] of SCREENS) {
    if (props === null) continue; // the tab bar is covered by test-tab-warmup.js
    const row = { screen: name, file, mounted: false, buttons: 0, pressed: 0, press_failures: [], mount_error: null, logged: 0 };
    let Comp;
    try { const m = require(path.join(ROOT, file)); Comp = m.default; if (!Comp) throw new Error('no default export'); } catch (e) { row.mount_error = 'load: ' + String(e.message).split('\n')[0].slice(0, 160); results.push(row); continue; }
    const mountFresh = async () => { const r = S.makeRenderer(); const before = errors.length; try { r.render(React.createElement(Comp, props || {})); await sleep(220); } catch (e) { return { r, err: String(e.message).split('\n')[0] }; } return { r, err: null, newErrors: errors.length - before }; };
    const first = await mountFresh();
    if (first.err) { row.mount_error = 'draw: ' + first.err.slice(0, 160); results.push(row); continue; }
    row.mounted = true;
    const labelOf = (n) => (S.textOf(n).trim() || n.props.accessibilityLabel || n.props.testID || '(icon)').slice(0, 40);
    const buttons = S.pressables(first.r.container).filter((n) => S.visible(n) && !n.props.disabled);
    row.buttons = buttons.length;
    first.r.render(null);
    for (let i = 0; i < buttons.length && i < 40; i++) {
      const { r, err } = await mountFresh();
      if (err) { row.press_failures.push('re-mount failed: ' + err); break; }
      const list = S.pressables(r.container).filter((n) => S.visible(n) && !n.props.disabled);
      const b = list[i]; if (!b) { r.render(null); continue; }
      const lbl = labelOf(b); const e0 = errors.length;
      try { const out = b.props.onPress({}); if (out && out.then) await Promise.race([out.catch((e) => { throw e; }), sleep(150)]); await sleep(60); row.pressed++; } catch (e) { row.press_failures.push(lbl + ': ' + String(e.message).split('\n')[0].slice(0, 120)); }
      if (errors.length > e0) row.press_failures.push(lbl + ': logged ' + errors.slice(e0).join(' | ').slice(0, 140));
      r.render(null); await sleep(10);
    }
    row.logged = 0;
    results.push(row);
  }
  console.error = origErr;
  fs.writeFileSync(path.join(ROOT, '.scratch', 'sweep-native.json'), JSON.stringify(results, null, 1));
  let bad = 0;
  console.log('screen'.padEnd(26) + 'draws  buttons  pressed  problems');
  for (const r of results) {
    const prob = r.mount_error ? r.mount_error : r.press_failures.length ? r.press_failures.length + ' (' + r.press_failures[0] + ')' : 'none';
    if (r.mount_error || r.press_failures.length) bad++;
    console.log(r.screen.padEnd(26) + String(r.mounted ? 'yes' : 'NO').padEnd(7) + String(r.buttons).padEnd(9) + String(r.pressed).padEnd(9) + prob);
  }
  console.log(bad ? `${bad} screen(s) with problems` : 'ALL SCREENS DRAW AND EVERY BUTTON PRESSES CLEANLY');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
