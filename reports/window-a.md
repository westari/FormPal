# Window A report, round 15

## Why you did not see last round's changes
Your main folder (`C:\Users\arize\gym app`) is at commit e1ea1a9. Last round's work (970695d) was never pulled into it. work-a and overnight-build both have it. Fix: in that folder run `git pull origin overnight-build` after I push (one step, then reload).
Proof you will get it: the app now prints `[BUILD] r15 2026-12-19 ...` at start. If `logs\latest.log` has that line, you run this build.
Real onboarding route: `app/index.tsx` -> `/onboarding` -> `app/onboarding.tsx` (not a test copy). All edits below are in that real path.

## What I did, and how I proved each is on the real screen
1. **Tabs instant.** The phone log showed Train/Progress/Profile only started loading on first tap. Launch now visits each tab one after the other, event driven (moves on as soon as a tab reports ready), logs `[TAB-LAG] launch visit`. Files: GlassTabBar, tabReady. Proof: `test-tab-warmup.js` runs the real tab bar in the simulator.
2. **Calendar unrolls from the date row** (330 ms open, 200 ms close, starts on the tap, tap area is a native Pressable over the date). Proof: `test-calendar-drop.js`, `test-glass-same.js`, `test-calendar-native-tap.js`.
3. **Metal maps.** Six-stop brushed metal gradients; also fixed a bug that turned the gradient fills flat. Proof: `test-metal-map.js`, `test-progress-map.js` (loads the real Progress page and checks mg-bronze/silver/gold), `test-fill-up.js`, `test-muscle-ranks.js`. Picture: `reports/metal-maps.png`.
4. **Weight graph.** Last 8 entries, evenly spaced, tap a dot to see weight and date. `test-progress-charts.js`.
5. **Delete progress photo** with a confirm (Cancel / Remove). `test-photo-remove.js` drives the real Progress screen.
6. **Workout camera declutter** (only item where I touched formcheck). Timer on the bars' row, brackets only in setup and fade when set starts, confidence row only under 70%, small "Demo" pill instead of the bottom bar. Picture: `reports/camera-before-after-r15.png`. Tests: `test-camera-calm.js`, `test-camera-hud-layout.js`, `test-formcheck-open-and-leave.js`.
7. **All sets.** Black thumbnail fixed (the first ask came back empty; now retried up to 8 times, `lib/thumbRetry.ts`), sideways slide removed over the video page. `test-allsets-thumb.js`.
8. **Onboarding.** Icons and rank shields are built into the app (no Wi-Fi fetch), Meet Cue normal size with a smaller phone, goal-weight limit with a red X hint, Plan ready has 4 editable tiles (no Session), edit sheet opens without redrawing the page, no black border on pencils, new white Save Your Progress, new Connect Apple Health screen. Pictures: `save-progress-new.png`, `connect-health.png`, `meetcue-after.png`. Tests: `test-onboarding-inline.js`, `test-onboarding-r13.js`, `test-plan-edit.js`, `test-goal-ruler.js`, `test-save-progress.js`, `test-connect-health*.js`.
9. **Full sweep** (below).

## Sweep: what I pressed
- **Native screens** (`scripts/sweep-native-screens.js`): 35 screens and components mounted, every visible enabled button pressed one at a time. All drew, all buttons ran clean. Two flags are simulator gaps, not app bugs (Edit name, Pick a video).
- **Web pages** (`scripts/sweep-web-pages.js`): every clickable element clicked on the real page with the app's own injected scripts. Tabs: Home, Progress, Train, Profile. Sheets: Create workout, My workouts, Log a session. Onboarding/paywall pages: plan comparison, goal pace, realistic target, good hands, Meet Cue, form confidence, not alone, starting point, strength assessment, rank reveal, thank you, ready to build, building plan, plan ready, trial reminder, paywall, gift offer, welcome, how it works, allow camera, ready to train.
- **Two real bugs found and fixed:**
  - Home, Learn cards: they linked to a page that is not in the app (blank page on tap). They now open Learn moves.
  - Log a session: tapping Send in the Cue box before typing threw an error. Now ignored.
- Final result: every clickable thing clicked, no errors, nothing emptied.

## Tests
Full suite run. Four failed after my changes: three were tests pinned to the old screens (Connect Health, Save Progress logo/Apple sizes), updated. `test-rep-feedback-injection.js` fails from before my work (missing scratch file). `test-onboarding-speed.js` has one timing check that failed once under load and passed on two reruns. tsc: no errors in files I changed.

## Honest limits
- Calendar, camera and All sets smoothness is native frame speed. I proved the logic and timings, not the feel. Check on phone.
- **Apple Health permission cannot be asked yet.** The app has no HealthKit module, so Connect only records your choice. Real access needs a native build.
- Create Workout map has no rank colours (never had).
- My mistake: I ran `git checkout` on the simulator file and lost uncommitted edits; I re-applied them straight away.

## Questions for you
- Should the Create Workout map show rank metals too?

## Could not run (hook blocks removal)
- `rm scripts/measure-preview-open.js` (empty stub)
- Unused files you can remove: `components/onboarding/GymBackground.tsx`, `components/onboarding/SpaceBackground.tsx`, `components/onboarding/RankRevealScreen.tsx`
