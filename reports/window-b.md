# Window B report (2026-11-22, round 2)

Branch work-b. I merged origin/overnight-build first (clean). I did not start a build, delete anything or push to main. I did not touch any done / complete screen (only what happens when you tap Continue on the form-check one, which is rep feedback navigation).

## 1. BUILD SAFETY (Swift I changed without compiling): re-read everything, nothing found that should fail, 5 small doubts listed

**How I checked:** I diffed every native file against the last build that was known good (master@23ea174, the Oct 8 phone build). That is 6 files: `ATHLTCameraModule.swift`, `ExerciseEngine.swift`, `ExerciseDefinition.swift`, `ExerciseDefinitionParser.swift`, `ExerciseRegistry.swift`, `src/index.ts`. I read every changed line for syntax, types, optionals, names and imports, and grepped each new name for its declaration (no duplicates, nothing missing).

**An important thing I realised:** the two failed CI runs only reported syntax errors in `ExerciseEngine.swift` (the lost-backslash strings). When Swift finds syntax errors in a file it does not type-check that file, so everything else I added to `ExerciseEngine.swift` has NEVER been type-checked by a compiler. That is why I re-read all of it, not only the latest change.

**What I confirmed exists and has the right type** (each one grepped):
- `Joint.init?(string:)` (ExerciseStandards.swift), used with `.compactMap(Joint.init(string:))` in the parser.
- `parseMetric(_:)` (private static in the same extension), used for the gate metric.
- `StartPositionGate` struct (declared at the end of ExerciseDefinition.swift) and the two new `ExerciseDefinition` init arguments with defaults; `check-swift-calls.js` passes (7 calls, labels and order fine).
- `SetupStatus(allJointsVisible:holdProgress:passed:hint:)` memberwise init; `positionGuidance(pose:missing:)`, `isNearFrameEdge`, `SETUP_JOINT_MIN_CONF` (Float), `setupPhaseState` / `SetupPhaseState.pending/.holding(startTime:)` (private enum used inside the same class, `if case .holding = ...` is already used elsewhere), `enginePhase == .setup`, `lastRepTime: Date`, `repEnterTime: Date`, `repTopValue`, `repMinAngle`, `primaryUnreliableFrames` / `primaryTotalFrames` (Int), `effectiveEnterThreshold`, `effectiveROMThreshold`, `MIN_FRAMES_AFTER_POSE_GAP`, `MIN_SWING_FRACTION`, `ATTEMPT_*` statics, `onAttemptMissed` callback type `((String, Double, Double) -> Void)?`.
- `ATHLTCameraModule.swift` imports `UIKit` (needed for `UIApplication`, `UIScreen`); `AVErrorRecordingSuccessfullyFinishedKey` and `AVFoundationErrorDomain` come from `AVFoundation` (imported).
- No name declared twice (`lastFinishedClipURL`, `currentClipURL`, `awakeTimer`, `awakeTicks`, `awakeObserver`, `repGateMin`, `repEnterTime`, `personLostLogged`, and every new function).
- The pod builds in Swift 5.9 language mode (`athlt-camera.podspec`), so Swift-6 concurrency complaints (UIApplication from a timer closure) are warnings, not errors.
- The earlier CI error `failed to produce diagnostic ... definition()`: the three expressions that were the likely cause (`?? NSNull()` and `?? "none"` inside `definition()`) are now in plain helper functions, and `test-build-safety.js` fails if one comes back. I re-read the rest of `definition()`: no new complex expression.
- All checks pass: `check-swift-strings.js` (16 files), `check-swift-calls.js`, `check-imports.js`, `test-build-safety.js`.

**Things I am NOT 100% sure about** (none is a known error; these are where a compiler could still surprise us):
1. **`startAwakeKeeper`**: a multi-statement closure `let assertAwake = { [weak self] (why: String) in ... }` with no declared return type, captured by a `Timer` closure. Fine in Swift 5.9, but it is the most "clever" code I added. If the build fails here, the fix is to give the closure an explicit `-> Void`.
2. **`UIApplication.shared` in a pod**: allowed unless the pod is built "app-extension-safe only". expo-keep-awake does the same, so I expect it is fine.
3. **The long `[REP-WAIT]` log string** (three concatenated string pieces, each with several `String(format:)` inside interpolations). The old build compiled a similar `[REP] rejected` message, but if the compiler says "expression too complex", split it into local `let` texts like I did for ATTEMPT-MISSED and REP-QUALITY.
4. **`size` in the recording-finished block**: `((try? FileManager.default.attributesOfItem(...))?[.size] as? NSNumber)?.intValue ?? 0`, a long chained optional on one line. I believe the types line up (`Int`), but it is a dense line.
5. **The new `ingest` branch** (person seen, metric not measurable, send a setup update): written with the exact same names and types as the lines just below it. No doubt about the types; the only unknown is behaviour on a real phone (it should show "Back up" / "Come closer" hints for a squat with the legs cut off).

## 2. PAYWALL: found and fixed (render before / after: `reports\paywall-before-after.png`)

I rendered both screens in real Chromium with the exact script the app injects (`DC_PAGE_INJECT`) at iPhone 15, 16, 15 Pro Max and 16 Pro Max (plus SE), next to the raw design files. I did not have your screenshot, so I worked from the renders.

**What was broken (cause: one blanket "speed-up" rule):** the app injects a rule into every design page that switches off all CSS masks and backdrop blur. Three pages are DRAWN with them:
- **Paywall plan card:** its metal ring is a masked gradient. Without the mask the whole Annual card turned into a grey gradient with dark text on it (hard to read).
- **Paywall X:** the design's own round X chip stayed on screen UNDER the native X button: two X buttons.
- **Pale strips:** when the page is scaled to fit a shorter phone, a lighter strip showed down both sides (and on Pro Max, strips and a band at the bottom).
- (the trial reminder and the gift offer have the same mask / blur problem, see 3.)

**Fix:**
- Those pages (trial reminder, paywall, gift offer) now keep their masks and blur (a flag set before the page loads). Everything else still gets the speed-up.
- The design's own X chip is hidden (kept invisible so the layout does not move).
- The page colour now continues behind the design, so there are no pale strips.
- **The X is gone. It is now the standard glass back button** (`GlassBackButton`, same as the workout preview), top-left, at the same position as every other page's back button. The paywall keeps its grey "Restore" top-right. Same for the gift offer.
- The paywall list scrolling under the faded footer ("Improve Your Rank" half hidden behind the plan card) is how the design works (an inner scroll list with a fade). I tried tightening the gaps, it showed ghost rows of the next features through the card, so I put it back as the design has it.
- Test: `scripts\test-paywall-screens.js` (renders the real files at 4 sizes: the phone keeps its fade mask, the rows start below where it has faded, the card rim keeps its mask, the design X is hidden, the standard back button is used and there is no `xmark` left).

## 3. Trial reminder overlap: fixed (screen left where it is)
Cause: the same blanket rule removed the mask that fades the phone mock out at the bottom. The phone ran down under "Remind me 2 days before" and cut it ("Rem|ind"). With the mask kept, the phone fades out completely before the two rows, the notification card keeps its frosted look, and the rows no longer overlap anything. Checked at all four sizes by the test above (first row top >= where the phone has faded out).

## 4. Demo video strip covered by a white card for about 5 s: fixed (needs your eyes on the phone)
Cause: the drawer's page (`instepdrawer.html`) took a few seconds to appear on a fresh screen, and its WebView is plain white until it paints. It was also only created once setup started, and loaded with the cache off.
Fix: (a) the strip (dark card, handle, "Demo video", exercise name) is drawn natively from the very first frame; (b) the page is created the moment the screen opens (not once setup starts) and stays invisible until it has loaded, so its white loading screen never shows; (c) cache on (a changed design file is a new asset URL with a new hash, so an old copy cannot be served); (d) the file is warmed at app start with the other design pages. Dragging the drawer open, the scrim and the pause logic are unchanged.
**Proof on the phone:** the log line `[DRAWER] demo page loaded N ms after the screen opened`. The strip should be there at once whatever N is.
Test: `scripts\test-formcheck-open-and-leave.js`. I cannot run a native WebView here, so this one is source checks plus that log line, not a screenshot.

## 5. Finish -> Continue flashes: fixed (needs your eyes on the phone)
Cause: Continue on the form-check done screen fades the done screen away over what is under it. Under it were the rep feedback page, then the Workout complete card, then the tab. The rep feedback page faded out (its own 160 ms animation), the Workout complete card showed for a moment, then the stack popped: a couple of screens flashing.
Fix: Continue now hides all the post-workout pages in the same frame (no fade, new `warmHideNow`) and then pops the stack back to the tabs, so the done screen fades away straight onto the tab he started from. The routes already have no transition. A real workout's Finish review path is untouched.
**Proof on the phone:** the log lines `[LEAVE] form check Continue ...` and `[warm:...] hidden INSTANTLY`.

## Tests
New: `test-paywall-screens.js`, `test-formcheck-open-and-leave.js`. Full suite run at the end (see my final message for the result).

## Not verified
- Nothing here has been seen on a phone. The paywall and trial reminder renders are real Chromium, not a WKWebView, so fonts and the glass back button will look slightly different.
- Items 4 and 5 are native-WebView / navigation behaviour I could only check in the source.
- The Swift is still not compiled (section 1 lists my doubts).

---
# Merge with Window A's onboarding work (2026-11-22)
- Merged origin/overnight-build into work-b. One conflict, `app/onboarding.tsx`, three places, all resolved so both sides work:
  1. Imports: both `GlassBackButton` (paywall / gift offer) and `OnbBackButton` (normal onboarding screens).
  2. WebView scripts: before load = `VIEWPORT_JS`, `CUE_ORB_JS`, `KEEP_FX_JS` (for trial reminder, paywall, gift offer) and the page's own before-load script; after load = the page script plus `ONB_SCROLL_REPORT_JS`. Both `KEEP_FX_JS` and `ONB_SCROLL_REPORT_JS` are injected.
  3. Header: Window A's wrapper that scrolls with the page (`headerY`, `onb-header-scroll`) around everything. Inside it: paywall and gift offer = glass back button (no X), plus Restore on the paywall, no progress bar there; every other screen = Window A's `OnbBackButton` with the progress bar.
- Whole test suite run: the only failure was my own `test-paywall-screens.js`, which looked for the old header text. Updated it (it now also checks that the scrolling header, `ONB_SCROLL_REPORT_JS`, `KEEP_FX_JS` and `OnbBackButton` are all there). It passes. TypeScript: only the old `opaque` WebView error is left.
- Nothing else touched. Not seen on a phone.

---
# Trial reminder and paywall, round 3 (2026-11-25)
Merged origin/overnight-build first (already up to date). Kept to the trial reminder, paywall, gift offer and their files (plus `lib/trialReminder.ts`, `package.json`, `GlassBackButton`). Pictures: `reports\paywall-round3.png` (paywall at the start, 3 s in, after the scroll, and on Pro Max).

## 1. Trial reminder title: done
The title is now just "We'll remind you before / your trial ends." The line "You're ready to start training!" is hidden (the design file itself is not edited, a small injected script hides that one line). Checked at iPhone 15, 16, 15 Pro Max and 16 Pro Max.

## 2. "Remind me 2 days / 1 day before" really works: done in code, NEEDS A NEW NATIVE BUILD
- **expo-notifications was NOT in the app** (not in package.json, not in node_modules, no notification code). I installed it (`npm install expo-notifications@~0.32.17 --legacy-peer-deps --save`, the version Expo SDK 54 wants). **The notifications module is native code, so the phone will only schedule real reminders after the next iOS Dev Build.** On the current build every call is a quiet no-op with a log line (`[TRIAL-REMINDER] ... not in this build`), nothing crashes.
- What it does (`lib/trialReminder.ts`): the page reports the pick (`remindpick:2` / `remindpick:1`, default 2 like the page). Tapping Continue on that screen asks iOS for notification permission. When he taps "Start free for 7 days" on the paywall (the moment the trial starts), it cancels any earlier trial reminder and schedules ONE local notification at the same time of day: 5 days later for "2 days before" ("Your free trial ends in 2 days"), 6 days later for "1 day before" ("Your free trial ends tomorrow"), body "Keep training with your plan, or cancel anytime in Settings before it renews." If he closes the paywall without starting the trial, nothing is scheduled. If notifications are refused, nothing is scheduled.
- The choice is one or the other (the design is a pick-one list), so one notification is scheduled.
- Test: `scripts\test-trial-reminder.js` (a fake notifications module: right dates, one notification, cancels the old one, asks permission, refused, module missing, plus the page really posts the pick when tapped).
- On the phone after the new build: pick "1 day", finish onboarding, and look for `[TRIAL-REMINDER] scheduled "Your free trial ends tomorrow" for <date>` in the log. To test fast, change `TRIAL_DAYS` in `lib/trialReminder.ts` temporarily.

## 3. Paywall
- **Top cut off, plain white: fixed.** The page sat below the status bar with a white strip above it. The strip is now the page's own top colour (#f4f4f7), so the page fills to the very top (paywall and gift offer).
- **Back button: now the real standard glass.** Before it used the "light" glass, which over a light page is just a white circle. `GlassBackButton` has a new `standard` look that uses the exact recipe of the camera Finish pill (`StandardGlass`: dark real glass, same fallback colour), chevron white. A test compares it with the Finish pill's values. I cannot show real Liquid Glass in my screenshots, so look at it on the phone.
- **Cue orb: now the shared one.** The paywall's own orb is replaced by the same orb drawing everything else uses (`cueOrbSvg` from `lib/cueOrb.ts`, with its glossy highlight and halo), kept in place if the page redraws.
- **The list: fixed.** It now starts at "as well as" with the rows after it hidden. About 5 seconds after the paywall appears (the app starts the clock when the paywall page becomes visible, not when it loads hidden in the background) the rest fades in and the list scrolls down smoothly (1.7 s, eased). A touch on the list cancels the wait and shows everything. Checked at the four sizes: at 3.5 s nothing has moved, then it scrolls in many small steps to the end.

## Tests
New: `test-trial-reminder.js` and `scripts/lib/paywall-harness.js` (pulls the app's real injected scripts out of onboarding.tsx so tests run the exact code). Full suite result in my final message.

## Not verified / honest limits
- No phone test. Real Liquid Glass and the real notification need the phone and the new build.
- The Swift side is unchanged this round, but the next iOS build now includes expo-notifications, so it is a bigger native change than the last one.
- Full suite: everything passes except `test-tab-headers.js` ("Home title is the live date": it expects a long date like "Thursday, November 12" and the Home header now shows "Wed, Nov 25"). That is Window A's Home header, not touched by me, so I left it for Window A.

---
# Round 10 (2026-11-25, evening): half reps, Guide vs number, form-check exit, onboarding, paywall
Merged origin/overnight-build first (clean). Pictures: `reports\paywall-round10.png`.

## 1. HALF REPS: no cross on the "new" build. Found: the log was written by the OLD native binary.
The attached log (`scripts\fixtures\shoulder-press-2026-11-25.log.txt`) has **no `[ATTEMPT-MISSED]` line, no `[REP-QUALITY]` line and no `[AWAKE] native` line**. Those three are printed only by the NEW native camera. It also says `expo-brightness is NOT in this build` and `expo-notifications is not in this build`. Both modules are in the Nov 16, Nov 22 and Nov 25 iOS builds (I checked the commits of the GitHub runs), so the binary on the phone is older than all of them. And the test session ran 19:21 to 19:27 UTC while the newest iOS Dev Build (run 45681813423) only finished at 19:26:48 UTC: it could not have been installed yet.
- **The JS is new, the native camera on the phone is still the old one.** So no cross could ever show. There is no half-rep bug in the new build to fix from this log.
- **Proof the cross works the moment the new native sends its event:** I replayed this very log through the mirror of the new native tracker: the 6 full reps get their checks and the half reps get crosses "Go lower" (5 of them in this window, none withheld). Test: `scripts\test-half-reps-newbuild.js`.
- **So nobody has to guess again:** the camera screen now prints, 8 seconds after it opens, `[BUILD] native camera: NEW build (...)` or `[BUILD] native camera: OLD build (no native [AWAKE] line arrived ...)`. After you install the new build, look for `NEW` in the log. If it says OLD, the install did not take.
- To install: GitHub Actions "iOS Dev Build" run 45681813423 (success) is the one to install.

## 2. The Guide and the number agree: done
In the log the Guide said "Step back further" (the camera's cue) while the number stayed 99-100. Now whenever the Guide shows a camera-problem line the number is capped at 55 and follows the line down at 12 points a second (a few seconds, never a cliff), and comes back slowly (6 a second) once the line is gone. A log line says it: `[CONFIDENCE] the Guide says "..." so the number is capped at 55`. The person-seen floor (25) still holds. Replay test in `test-half-reps-newbuild.js`; the old "never more than 6 points a second" tests now allow 12 while such a line is up.

## 3. Form check Done -> Continue flashing: fixed further
Last round I hid the warm pages at once. What still flashed was the recap screen's own native video (the "workout complete video screen"), which sits behind the page. Continue now also hides and pauses that video in the same frame (`repFeedbackSignal.onLeaveNow`) before the stack is popped. Proof on the phone: `[LEAVE] form check Continue ...` and `[warm:...] hidden INSTANTLY`. Test: `test-formcheck-open-and-leave.js`.

## 4. Onboarding
- **Back button = real glass, chevron nudged left:** the in-page imitation (a web page cannot draw Liquid Glass) is gone. The back button is the native standard glass (the camera Finish pill's recipe) on every onboarding page, and the chevron is moved 1.5 pt left in the shared back button.
- **No back button and no bar from "building your plan" onward:** generatePlan, planReady, trialTimeline, Save your progress and Try for free have neither. (Save your progress keeps one back button only inside its e-mail form, to get back to the sign-in choices; the paywall and gift offer keep theirs because it is how you leave them.)
- **Progress bar not glitchy any more:** it is flat and part of the page (it scrolls with it on the page's own frame, nothing tracks it). The back button does not track the scroll either: it fades away once the page has scrolled a little (it does not need to stay).
- **Try for free:** its header is gone, so the "moved down a lot" problem is gone with it.
- **Plan ready, Target card:** the arrow is now ALWAYS in the middle of the card. The whole card moves so the arrow points at the end of the line (it may reach past the chart card, only the screen edge stops it; on a very narrow screen the card gets a little smaller instead of the arrow sliding). Checked at 360, 390 and 430 wide for five goals.
- **"Your info" for a skipped onboarding:** skipped answers are blank (weight, height, age, experience and the goal row); the design's sample values (184 lb, 5'11", 27, Beginner, 195 lb) no longer leak through. The pencil on a blank row still opens the edit. Tested with nothing, some and all answers. Note (not changed, not asked): the big title above ("Your goal is to gain 0 lbs by Dec 2") still uses made-up defaults when nothing is answered.
- Tests: `test-onboarding-round10.js` (new), `test-onboarding-header.js` and `test-goal-target-marker.js` rewritten for the new behaviour.

## 5. Paywall
- **Back button hard to see:** it now sits inside a clear glass bubble (54 pt, real Liquid Glass "clear" with a soft shadow) around the standard glass button. Real glass cannot be shown in my screenshots: look at it on the phone.
- **Cue orb STILL old: found why.** The page runs a pass that freezes every short looping animation (to save battery); it froze the paywall's orb, so it sat still and looked like the old orb while the Home orb breathes and glows. The orb is now exempt, and the same orb rules the Home tab uses are re-applied after the page loads (my last round's static drawing is gone). The test checks the orb's animations are RUNNING (breathing, glow, morph) at four phone sizes; the picture strip shows the orb at three moments.
- **Auto-scroll too fast:** now 6 seconds, eased start and end, never faster than about 80 px a second (it was 1.7 s). A touch on the list cancels it and shows everything.
- **"Improve your rank" pokes out:** the rows after "as well as" are now hidden from the very first paint (a style set before the page loads, instead of waiting for the page's own script to find them), and fade in when the scroll starts.
- **Restore moves when you scroll:** the header no longer follows the page at all, so Restore (and the back button) stay exactly where they are.
- Checked at iPhone 15, 16, 15 Pro Max and 16 Pro Max: `test-trial-reminder.js` and `test-paywall-screens.js`.

## Not verified
- Nothing has been seen on a phone: real Liquid Glass (back buttons, the bubble), the form-check exit flash and the new build's crosses need your phone. The first thing to look for in the next log is the `[BUILD] native camera:` line.
- Full suite: everything passes except `test-tab-headers.js` (it expects a long Home date like "Thursday, November 12"; Home now shows "Wed, Nov 25": Window A's header, untouched by me). I updated three checks in Window A's `test-onboarding-r8.js` that pinned the old scrolling header and the old back button.


---
# Round 11 (2026-11-25, night): rep timing, missed reps, set bars, form check exit, app start, plan ready, paywall
Merged origin/overnight-build first (clean).

## IMPORTANT: the attached latest.log has NO camera session
It is a fresh Metro session (20:17 UTC) with only app start and the onboarding / trial reminder screens. No `[REP]`, `[ATTEMPT]`, `[COACH]`, `[ATTEMPT-MISSED]` or `[LEAVE]` lines. So I could NOT measure the real new-build delays or find the three silent reps in it (each Metro restart replaces the file). What I did instead: found the real causes in the code, proved them by replaying the three newest real camera logs we do have, fixed them, and added log lines that give the exact numbers next time. Send me the log of the camera session (before restarting Metro) and I will tune with real numbers.

## 1. Rep timing (check late, cross early)
- **Why the cross is early:** the engine reports a half rep the moment the stroke TURNS at its shallow bottom (`finishAttempt`: the arms have only started back up). A counted rep is reported only when the arms are back (exit line held for 3 frames, plus the start-position gate). So the cross always lands before the check would have.
- **Fix (JS, works at once through Metro, no build):** the cross is now HELD until the metric is back in the start zone (the top 40% of the way from the exit line to the start value: 73.6 for shoulder press), at most 1.1 s, then shown. A second event or a counted rep flushes a held cross, so nothing is lost (`lib/verdictTiming.ts`). In the replays the hold is only 0.1 to 0.2 s because the log has the metric just 3 times a second; on the phone it is measured properly.
- **Checks:** I cannot see from the code why they are later than before, and without a log I will not guess a number. Likely suspect: the new start-position gate (a counted rep waits until the elbows are back below the shoulders). I did not change it. Every verdict now logs `[TIMING] ...`, for example `[TIMING] cross shown N ms after the engine event, when the arms are back at the start position (metric X)`, so the next log gives the real delays.

## 2. Missed reps (major): found 4 ways a real attempt got NOTHING, all fixed
1. The Coach dropped a half-rep cross if it came within **1.2 s** of the verdict before it. Reps about 1.2 s apart = several silent reps in a row. Now 0.35 s (it only stops one stroke being judged twice).
2. A **counted** rep got no check while the camera's raw "step back" hint was up, even when the Guide itself ignored that hint (the metric kept flowing). That is "3 reps, no check, no cross, number unchanged". Now a counted rep always gets its check unless nobody is in the picture.
3. The engine **rejects** some reps (movement guard, gate, unreliable tracking) with no event at all. Now every stroke the screen's attempt detector sees end as missed or rejected, with no verdict from the engine within 1.3 s, gets its cross from the screen (reason from the detector: "Go lower" / "Go higher" / "Full movement"). Never silence (`lib/noSilentReps.ts`).
4. An unknown missed reason was also dropped silently: now it is a cross "Full movement".
- **If the camera truly cannot judge it** (the engine rejected a rep for unreliable tracking, or the rep path is cut): no cross, the number is capped at 45 at once (even while reps count) and the Guide says why ("Keep your whole body in view" / "Find more light" ...). Log: `[CAMERA] the engine rejected a rep: tracking unreliable ...`.
- **Proof by replay** (`scripts\test-verdict-flow.js`, three real logs): BEFORE, strokes with no verdict: Nov 25: 5 of 11 (2 in a row); Nov 16b: 5 of 19 (2 in a row); Nov 16: 2 of 13. AFTER: 0 in all three.
- A silent stroke logs `[SILENT] stroke #N ended with no verdict ... the screen gives it its cross`.

## 3. Set bars: pure white
The "hint of green / yellow" was the glass tinting the white fill (the fill was a child of the real glass pill, and real glass is tinted by the camera picture behind it). The fills are now plain views on TOP of the glass: pure #FFFFFF for done and current sets, the same white at 30% for upcoming sets. No colour is left in those styles (a test checks).

## 4. Form check Done: fixed for good (needs your eyes)
Cause: the exit (hide the pages, pop the stack) ran on Continue, while the done screen was already fading, so for a few frames the dark recap screen showed through. Now the exit runs BEHIND the done screen: about 1.3 s after it starts it fully covers everything (a new optional `onCovered` of the done screen) and the stack is popped then. Continue only fades the done screen away over the tab he started from. If Continue were tapped first, it does the exit itself.
- **Log lines to look for:** `[DONE] covering the screen under it: the caller may leave behind it now`, then `[LEAVE] form check exit behind the done screen: ...`, then `[warm:...] hidden INSTANTLY`. I could not check them: the attached log has none (no camera session).

## 5. App start: white screen for about 5 s
From the log: fonts ready 0.46 s after the app code started and the splash was hidden at once, but the tab pages (web views) were ready only at 5.7 s (Train) and 6.6 s (Profile). In between the screen showed empty white pages. Nothing is blocking the JS thread: the web views simply take that long to load and draw. Fix: the app's own splash (cream, not white) now stays until all four tab pages are drawn, with an 8 s backstop. `[LAUNCH] splash hidden N ms after ...` says when and why. Test: `test-app-start.js`. (The real fix for the slow pages themselves is a bigger job: say if you want it.)

## 6. Plan ready, Target card
- No target (he skipped the goal): the card shows a dash "–", not an empty box.
- The arrow now hovers just above the dot (its tip is 4 units above the dot's outer edge) instead of touching it; the card stays centred on the arrow.

## 7. Paywall
- **Back button real glass: found the real cause.** Real glass cannot be drawn inside a view whose opacity is animated, and the back button sat inside the page's fading container AND inside its own fade-in. The system drew a flat disc. The header is now a sibling of the fading page with no animated opacity anywhere around it (the normal onboarding back button too), and it is ONE standard glass button (the Finish pill's glass), no glass nested in glass. A soft shadow outside the glass makes it visible on the light page.
- **Auto-scroll not happening: made much more robust and visible.** The app asks the page 3 times after the paywall appears (the page ignores a repeat), the page finds its list itself if it was not ready, and it steps with a plain timer (requestAnimationFrame can be paused while a page is hidden in the pool). The page reports what it does. Look for `[PAYWALL] the paywall appeared ...` and `[PAYWALL] auto-scroll: asked: the list was found (scrolls N px), waiting 5 s` / `scrolling N px over 6 s` / `done`. If it still does not scroll, that log says why.
- **White at the bottom and sides when scrolling the whole screen: fixed.** The paywall and the gift offer no longer rubber-band (nothing to bounce: it is one full screen with its own inner list), and the page colour also lives on an oversized fixed backdrop plus `overscroll-behavior:none`, so anything drawn beyond the page is the page colour.
- Tests: `test-paywall-screens.js`, `test-trial-reminder.js` (iPhone 15, 16, 15 Pro Max, 16 Pro Max).

## Tests
New: `test-verdict-flow.js`, `test-app-start.js`. Updated for the new behaviour: `test-one-judge.js` (verdicts may now come 0.3 s apart, and from the screen's fallback cross), `test-movement-match.js`, `test-camera-hud-layout.js`, `test-paywall-screens.js`, `test-trial-reminder.js`, `test-onboarding-*`, `test-save-progress.js` (Save your progress has no back button / bar any more), `test-done-screen.js`, `test-formcheck-open-and-leave.js`, `test-goal-target-marker.js`.

## Not verified
- Nothing seen on a phone. Real glass, the exit flash, the splash and the paywall scroll need your phone. The first thing to send me is the camera-session log (the new `[TIMING]`, `[SILENT]`, `[CAMERA]`, `[LEAVE]`, `[PAYWALL]` lines).

---
# Round 12 (2026-11-27): one rep = one result, stop judging when walking to the phone, Guide words, black back arrow, smooth paywall scroll, plan ready dashes
Merged origin/overnight-build first (clean). The attached latest.log HAS a real camera session from the new native build this time (19:09:02 to 19:10:19, shoulder press), saved as `scripts/fixtures/shoulder-press-2026-11-27.log.txt`. Every camera fix below is proven by replaying it (`scripts/test-one-result.js`, BEFORE = round 11 code, AFTER = now).

## 1. Camera: what the log showed and what changed
The engine sent 16 "half rep" events. 9 were real half reps (the arms went down to 52-69). 7 were NOT reps: the arms only went down to 74.6-77.7, right after a check or cross, while settling back at the top (the engine ends a "stroke" after a turn of only about 4 degrees). The start position zone for shoulder press begins at 73.6, so the two groups are cleanly apart.

a) **Two "Go lower" for one half rep.** Two causes:
   - one of those small settling wobbles right after the cross fired a second cross (19:09:10.9, 13.3, 19.1, 35.2, 41.5, 46.9, 10:00.6);
   - the screen's own fallback ("no result came for this stroke") checked the wrong time: the stroke detector reports a stroke up to 2.5 s late, after the engine's cross was already shown, so it gave the same stroke a second cross (19:09:23.9, 19:10:02.7).
   Fix: a stroke must LEAVE the start position to be judged at all (engine events and the screen's own strokes). The fallback now checks whether anything was shown after the stroke's own low point, not after the late report. BEFORE: 7 strokes with two results. AFTER: 0.
b) **A half rep got nothing.** At 19:09:29.4 a real half rep (down to 55.7) came after a 5 s rest; Movement Match was low only because of the rest (no rhythm yet) and the Coach withheld it. Now a real half rep that went at least halfway down and came back up is shown even then (a resting wobble at the top still is not). BEFORE: 1 real half rep with no cross. AFTER: 0. Two quick dips at 19:09:38.9 and 40.5 got no engine event at all; the screen's fallback gives one of them its cross. I added a native log line `[ATTEMPT-DROPPED]` so the next log shows if the engine drops quick half reps for being too short (needs the next native build; it only adds a log line).
c) **Barely moving while a check / cross is showing fired feedback.** Same cause as the first part of a): those were the settling wobbles. They get nothing now and change nothing; the next real rep is judged normally (checked: every real half rep after a wobble still got its cross). Also, a held cross used the last metric reading from BEFORE the half rep (from the way down) and could show at the bottom of the rep; it now waits for a reading taken after the turn.
d) **Walking to the phone kept firing results** (19:10:06.7 "Full movement", 09.2 check, 12.3 and 14.9 "Go higher"). When he walks up, the camera loses his pose again and again (3 times in 2.8 s here, then loses him). One lost pose alone happens mid-set too (seen in 3 older logs) and is ignored. Rule: the pose lost twice within 3 s, or nobody in the picture = out of position: nothing is judged (a rep still counts, it just gets no check or cross), until he is clearly seen again for 1 s. A stroke whose pose was lost after its low also gets no guessed cross. BEFORE: 4 results while walking. AFTER: 0. It never stopped judging during the set.
- Result on this log: BEFORE 29 results, AFTER 17: all 7 counted reps get their check, all 9 real half reps get exactly one cross, nothing else.
- New log lines: `[ONE-RESULT] ...` (ignored wobble, stopped judging / judging again, no check or cross because out of position).
- Placeholders (from this log and the older ones, say if you want them tuned): start zone 73.6 (existing), "halfway down" 61.8, 2 pose losses in 3 s, 1 s clearly seen to come back.

## 2. Guide wording
- "Step into view" while setting up (Vision finds no body, he is at the phone, too close) now says **"Move back"**. The "too close" line during a set ("Back up") is also "Move back" now, one wording.
- "Turn sideways to the phone" is now **"Turn your side to the camera"**.
- **One line in the pill:** the pill was 240 pt wide, so its text room was only 174 pt and every 5-6 word line wrapped. It is now 316 pt (313 on the smallest iPhones) and the line is set to one line; it may shrink a little (never below 80%) only if a phone draws the text bigger than measured. Measured: the longest line, "Keep your whole body in view", fits on all six iPhone sizes (`test-guide-pill-one-line.js`).

## 3. Back button (onboarding and paywall)
Same real Liquid Glass, the arrow is now **black**. Where iOS has no glass, the flat fallback is a light disc so the black arrow still shows. (The workout / goal / muscle map back buttons are unchanged.)

## 4. Paywall auto-scroll: smooth
Cause of the choppiness: the old code moved the list in whole pixels from a timer that does not line up with the screen's frames, so in the slow start and end it stood still for a frame and then jumped (measured in Chromium: 43 frames standing still, up to 12.7 px off the curve). Now the rows glide with ONE eased CSS transition that the WebView runs on its own at the screen's frame rate (60 or 120), with sub-pixel steps; at the end the real scroll position is set to the same spot. Measured: every frame moves, 0 stalls, within 2.5 px of the eased curve, about 6 s, still waits 5 s first, a touch stops it exactly where it is (`test-paywall-smooth.js`).

## 5. Plan ready
- The "–" in the Target card is centred (it sat at the left of a 56 px box): now within 1 px of the card's centre.
- "Your info" rows with no answer show "–". Tapping the pencil still edits it; typing a value replaces the dash; leaving it empty keeps the dash.
- No goal weight: the title says "Your goal is to gain – lbs" (or "lose – lbs") instead of a made-up "0 lbs by Dec 4". With real numbers it is unchanged.

## Tests
New: `test-one-result.js` (the real 2026-11-27 log, BEFORE / AFTER for a, b, c, d), `test-paywall-smooth.js`, `test-guide-pill-one-line.js`. Updated for the new behaviour: `test-verdict-flow.js` (a stroke's result may come from its low point; the old window counted a duplicate cross as the answer), `test-half-reps-newbuild.js` (one of its 5 crosses was a settling wobble: 4 real ones remain), `test-movement-match.js` (reps counted while out of position are not judged on purpose; the pill line is one line), `test-confidence-truth.js`, `test-guide-coach-1113.js` (prints details), `test-setup-guide.js` ("Move back"), `test-onboarding-round10.js` (dashes, centred dash, title), `test-trial-reminder.js` (black arrow; the scroll is measured as what he sees), `test-workout-camera-start.js` ("Move back"). Full suite: 113 of 113 pass.

## Needs your phone
Everything in 1, 2 and 5 works through Metro (no build). The black arrow and the smooth scroll also work through Metro. Only the new `[ATTEMPT-DROPPED]` log line needs the next native build.


---
# Round 13 (2026-11-27, evening): cue direction audit, rep timing, small Guide pill, setup "Move back", onboarding lag, fixed back button, Save your progress, paywall, kept logs
Merged origin/overnight-build first (clean). The new latest.log (a shoulder press set, 20:22-20:23) is saved as `scripts/fixtures/shoulder-press-2026-11-27b.log.txt`.

## 1. Feedback audit: which way is "full range" (the big one)
**The bug:** the engine reports a half rep in terms of its own number (the "metric"), not the body: "the number never got down to the rep line" or "it never got back up to the start". For EVERY exercise the number falls while the rep is done, but for a squat that means going DOWN and for a shoulder press it means pressing UP (the upper arm's angle from straight up gets smaller). The app turned "number never got down" into "Go lower" for every exercise. That is backwards for 29 of the 56 exercises: all overhead presses, curls, rows, raises, pull-ups, crunch, the tricep extensions, the jumping jack. On your log every one of the 9 half presses said "Go lower".

**The fix:** the words now come from each exercise itself:
- a half rep short at the work end uses the exercise's own "not enough range" words (the same words the engine already puts on a counted rep that was too short: PRESS HIGHER, GO DEEPER, CURL HIGHER ...), so a short counted rep and a half rep always say the same thing;
- a rep that did not get back to the start uses a "back to start" word per exercise (new, e.g. "Lower to shoulders" for presses, "Stand tall" for squats);
- the same words are used by the screen's own backup cross and by the "why is it not counting" line (a bench press used to get "Go higher" there just because its name has "press" in it).

Other wrong meanings found and fixed:
- a seated chest press said "Go lower" on a short rep (now "Elbows further back"), and its "press all the way up" became "Go higher" (now "Lock arms out", right for bench and chest press);
- a step-up said "Go lower" (now "Bend knee more");
- a seated leg curl said "Curl higher" (now "Curl further");
- "Keep knees bent" (crunch) had become "Soften your knees", which means something else (now "Keep knees bent");
- "Stay upright" had become "Stand tall" on seated exercises (machine press, lat pulldown): now "Stay upright".

**Test:** `test-cue-direction.js` has its OWN list of which way each exercise is worked (written from how the exercise is done, not from the app's code) and fails if any short-rep, back-to-start or form-fault word points the wrong way, if any exercise is missing, or if a word is longer than 3 words. Before: wrong for 29 exercises. After: 0. Replaying your log: before 9 x "Go lower", after 9 x "Go higher".

The full table ("reps only" exercises show no check or cross, but have their words ready):

| Exercise | Full range (work end) | Half rep, short at the work end | Did not get back to the start | Other form faults (engine cue -> screen) | BEFORE (every exercise) |
|---|---|---|---|---|---|
| squat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| pushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| lunge | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| shoulderPress | up | Go higher | Lower to shoulders | STAY UPRIGHT -> "Stay upright"; ARMS STRAIGHT UP -> "Arms straight up" | Go lower / Go higher |
| jumpingJack | up | Go higher | Arms down fully | JUMP WIDER -> "Jump wider" | Go lower / Go higher |
| curl | up | Curl higher | Straighten arms | FULL EXTENSION -> "Straighten arms"; KEEP ELBOW STILL -> "Keep elbow still"; STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| hammerCurl | up | Curl higher | Straighten arms | FULL EXTENSION -> "Straighten arms"; KEEP ELBOW STILL -> "Keep elbow still"; STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| concentrationCurl | up | Curl higher | Straighten arms | FULL EXTENSION -> "Straighten arms"; KEEP ELBOW STILL -> "Keep elbow still"; STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| preacherCurl | up | Curl higher | Straighten arms | FULL EXTENSION -> "Straighten arms"; KEEP ELBOW STILL -> "Keep elbow still"; STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| reverseCurl | up | Curl higher | Straighten arms | FULL EXTENSION -> "Straighten arms"; KEEP ELBOW STILL -> "Keep elbow still"; STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| cableCurl | up | Curl higher | Straighten arms | FULL EXTENSION -> "Straighten arms"; KEEP ELBOW STILL -> "Keep elbow still"; STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| gobletSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| airSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| frontSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| backSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| sumoSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| kneePushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| inclinePushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| widePushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| diamondPushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| declinePushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| closegripPushup | down | Go lower | Lock arms out | HIPS DOWN -> "Hips lower"; HIPS UP -> "Hips higher" | Go lower / Go higher |
| overheadPress | up | Go higher | Lower to shoulders | STAY UPRIGHT -> "Stay upright"; ARMS STRAIGHT UP -> "Arms straight up" | Go lower / Go higher |
| arnoldPress | up | Go higher | Lower to shoulders | STAY UPRIGHT -> "Stay upright"; ARMS STRAIGHT UP -> "Arms straight up" | Go lower / Go higher |
| dumbbellShoulderPress | up | Go higher | Lower to shoulders | STAY UPRIGHT -> "Stay upright"; ARMS STRAIGHT UP -> "Arms straight up" | Go lower / Go higher |
| machineShoulderPress | up | Go higher | Lower to shoulders | STAY UPRIGHT -> "Stay upright"; ARMS STRAIGHT UP -> "Arms straight up" | Go lower / Go higher |
| chestPress | neither | Elbows further back | Lock arms out | PRESS ALL THE WAY UP -> "Lock arms out" | Go lower / Go higher |
| barbellBenchPress | down | Go lower | Lock arms out | PRESS ALL THE WAY UP -> "Lock arms out" | Go lower / Go higher |
| splitSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| reverseLunge | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| stepUp | down | Bend knee more | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| bulgarianSplitSquat | down | Go lower | Stand tall | CHEST UP -> "Lift your chest" | Go lower / Go higher |
| tricepPushdown | down | Straighten arms | Bend elbows more | KEEP ELBOWS IN -> "Tuck elbows in"; STAY UPRIGHT -> "Stay upright" | Go lower / Go higher |
| overheadTricepExtension | up | Straighten arms | Bend elbows more | KEEP ELBOWS IN -> "Tuck elbows in"; STAY UPRIGHT -> "Stay upright" | Go lower / Go higher |
| skullcrusher | up | Straighten arms | Bend elbows more | KEEP ELBOWS IN -> "Tuck elbows in" | Go lower / Go higher |
| bentOverRow | up | Pull higher | Straighten arms | STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| barbellRow | up | Pull higher | Straighten arms | STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| singleArmRow | up | Pull higher | Straighten arms | STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| invertedRow | up | Pull higher | Straighten arms | STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| tBarRow | up | Pull higher | Straighten arms | STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| seatedCableRow (reps only) | neither | Pull to stomach | Straighten arms | SIT UP TALL -> "Sit up tall"; DRIVE ELBOWS BACK -> "Elbows back" | Go lower / Go higher |
| machineRow (reps only) | neither | Pull to stomach | Straighten arms | SIT UP TALL -> "Sit up tall"; DRIVE ELBOWS BACK -> "Elbows back" | Go lower / Go higher |
| romanianDeadlift | down | Go lower | Stand tall | STRAIGHTEN YOUR BACK -> "Straighten your back" | Go lower / Go higher |
| deadlift | down | Go lower | Stand tall | STRAIGHTEN YOUR BACK -> "Straighten your back" | Go lower / Go higher |
| goodMorning | down | Go lower | Stand tall | STRAIGHTEN YOUR BACK -> "Straighten your back" | Go lower / Go higher |
| kettlebellSwing | down | Go lower | Stand tall | STRAIGHTEN YOUR BACK -> "Straighten your back" | Go lower / Go higher |
| singleLegRDL | down | Go lower | Stand tall | STRAIGHTEN YOUR BACK -> "Straighten your back" | Go lower / Go higher |
| cablePullThrough (reps only) | down | Go lower | Stand tall | STRAIGHTEN YOUR BACK -> "Straighten your back" | Go lower / Go higher |
| lateralRaise | up | Lift higher | Lower arms fully | CONTROL IT, NO SWINGING -> "Too much swing"; RAISE OUT TO THE SIDES -> "Arms out wide" | Go lower / Go higher |
| frontRaise | up | Lift higher | Lower arms fully | CONTROL IT, NO SWINGING -> "Too much swing" | Go lower / Go higher |
| latPulldown (reps only) | down | Pull lower | Arms up fully | STAY UPRIGHT, NO SWINGING -> "Stay upright"; ELBOWS DOWN AND BACK, NOT OUT -> "Elbows back" | Go lower / Go higher |
| facePull (reps only) | neither | Pull further | Straighten arms | (none) | Go lower / Go higher |
| pullup | up | Pull higher | Straighten arms | STOP SWINGING -> "Too much swing" | Go lower / Go higher |
| legCurl (reps only) | neither | Curl further | Straighten legs | (none) | Go lower / Go higher |
| crunch | up | Full movement | Lie back down | KEEP KNEES BENT -> "Keep knees bent"; DON'T SWING ARMS -> "Don't swing arms" | Go lower / Go higher |
| dips | down | Go lower | Lock arms out | LOCK OUT AT TOP -> "Straighten arms" | Go lower / Go higher |

## 2. Rep timing
From the [TIMING] lines: the cross came 125-551 ms after the half rep turned (average 350). Cause: the app only gets the arm number about 2.5 times a second, and the held cross waited for a reading that showed the arms back, checked on a 0.2 s tick. Your arms were actually back about 0.2-0.3 s after the turn. Now the cross is checked the instant a reading arrives and lands 250 ms after the turn, unless a reading says the arms are still down at the bottom. Replay of both 11-27 logs: average 310 -> 241 ms and 288 -> 213 ms, worst 445 -> 297 and 552 -> 304 (the replay ticks every 50 ms; on the phone it is a timer, so 250 ms). The one at 304 ms is a half rep right after a rest: while Movement Match is still low, it waits for a reading that proves the arms came back up (so a resting wobble never gets a cross).

The check: the engine counts a press about 0.3 s after the arms are back (a start-position check, then 3 "confirm" frames at about 10 frames a second). For the five shoulder presses it now needs 2 confirm frames (the start-position check is what stops a rep counting mid-way), so the check lands about 0.1 s sooner. It is part of the exercise definition the app sends, so it works through Metro, but only the next log can prove it. Watch for a press counted twice ([REP] # lines closer than 0.8 s): if that happens, tell me and it goes back to 3. Test: `test-rep-timing.js`.

## 3. Guide pill
Back to the small pill (240 pt, as before). Every Guide line is now 3 words or fewer: "Turn sideways", "Hands in view" (was "Keep your hands in view"), "Body in view" (was "Keep your whole body in view"), "Move phone back" (was "Move your phone back"); the rest were already short ("Move back", "Step back further", "Hold still", "Find more light", "Face the phone", "Step into view", "Start your reps"). All fit on one line in the small pill (`test-guide-pill-one-line.js`).

## 4. Setup: "Move back" right away
From the log: from 20:22:26.7 Vision saw you, but the camera's own setup said "whole body not in view: missing wrists, hips" (too close) for seconds. The setup Guide only looked at whether the arm number was flowing, so it said "Hold still" (4.6 s of it in a replay of your log), and every line change also waited about 1.5 s to stay calm. Now: when Vision sees you but the camera's setup says joints are not in view, the line is "Move back", shown at once (no calm delay); never "Hold still" then. Replay: "Hold still" while too close 4.6 s -> 0 s, "Move back" within one 0.2 s tick (`test-setup-too-close.js`).

## 5. Onboarding lag (measured)
Measured in Chromium with the CPU slowed 6x like a phone (`test-onboarding-smooth.js`):
- The scripts the app injects into "building your plan" and the plan page (fit, polish, the header, scroll reporting, the Cue orb rule) cost nothing measurable: the page with none of them and with all of them use the same time (1681 vs 1741 ms busy per 6 s on "building your plan", 810 vs 827 on the plan page). So they are not what got slower.
- What DID change: while "building your plan" animated, the app also loaded the plan page, the trial reminder AND the paywall at the same time, and the hidden pages kept animating behind the goal graph. The paywall got heavier on Nov 22-25 (its blur effects and masks kept on, the breathing orb unfrozen). Measured: a hidden paywall keeps the CPU busy about 1765 ms every 6 s (5 animations running) while you look at the goal graph; paused, 4 ms.
- Fixes: (1) only the plan page loads during "building your plan"; the trial reminder and the paywall load once the goal graph has finished drawing (4.5 s) or as soon as you leave the plan page (Save your progress and Try for free come before them, so they are ready long before they are needed). (2) A loaded page that is not on screen pauses all its animations and resumes when it comes on screen. (3) The pages no longer report every scrolled frame to the app (that was only for the fading back button, now gone).
- Rank wheel (native, cannot be measured on the computer): two changes on Nov 27 made it heavier. Every shield got a shadow that follows the picture's shape, which the phone re-computes every frame while the wheel scales and fades the shields, and the wheel moved the shields from the JS thread on every frame. Now the shadow is drawn once and kept as a picture, and the shields' motion runs on the UI thread. Only your phone can show this one.

## 6. Onboarding back button
It stays fixed in place now: no fading, no moving when the page scrolls. The in-page progress bar is fixed too, so both stay put.

## 7. Save your progress
Added the title "Save your progress" at the top, and "FormPal" right next to the logo (the logo and the word are centred together). Nothing else changed. Checked in a real render (`test-save-progress.js`, screenshot `.scratch/save-progress.png`).

## 8. Paywall
- One background, edge to edge: the page had a faint blue / green glow and a grey-blue footer; on wider phones the sides showed that glow stretched. Now the page, its footer fade, the sides and the strip under the status bar are the same plain white. Measured from screenshots on 4 iPhone sizes: before, every edge pixel was off-white and most were bluish (e.g. 237,240,251); after, all white.
- The page never scrolls or moves: it was 28 px taller than the screen (a bottom padding meant for other pages), so it could move. It is now exactly the screen's height, overflow is off and the web view's own scrolling is off for the paywall. Only the list inside scrolls (`test-paywall-bg.js`).

## 9. Logs: old sessions are kept
`scripts/log-server.js` (started by `npm run dev`): when it starts, the previous latest.log is MOVED to `logs/session-YYYY-MM-DD_HH-MM-SS.log` (the time it was last written) instead of being wiped. A new app session (a reload) keeps the one before it the same way. Only the newest 20 session files are kept; latest.log works as before. Tested with the real server (`test-log-archive.js`). It takes effect the next time you run `npm run dev` from the main folder (after the merge).

## Tests
New: `test-cue-direction.js`, `test-rep-timing.js`, `test-setup-too-close.js`, `test-onboarding-smooth.js`, `test-paywall-bg.js`, `test-log-archive.js` (and `scripts/lib/onb-perf.js`). Updated: `test-guide-pill-one-line.js` (3 words, small pill), `test-save-progress.js` (title, word next to the logo).
Also updated for the new behaviour (they pinned the old, wrong words or the old fading back button): `test-attempts.js`, `test-one-judge.js`, `test-half-reps-newbuild.js`, `test-guide-coach-1113.js`, `test-one-result.js` (a half press says "Go higher"), `test-onboarding-header.js`, `test-onboarding-round10.js`, `test-onboarding-r8.js` (bar and back button fixed), `test-setup-guide.js`, `test-guide-truth.js` (3-word lines), `test-verdict-flow.js`, `test-trial-reminder.js`, `test-paywall-screens.js`. Full suite: 119 of 119 pass.

## Needs your phone (one test list)
1. Shoulder press half reps: the cross says "Go higher" and lands about when the arms are back; checks a little sooner. Send the log (watch for a press counted twice).
2. Setup standing close to the phone: "Move back" at once, never "Hold still".
3. Guide pill: small again, every line on one line.
4. Onboarding: rank wheel, "building your plan", goal graph: smooth again? Back button and bar stay put when a page scrolls.
5. Save your progress: title at the top, "FormPal" next to the logo.
6. Paywall: all white edge to edge; only the list scrolls.
7. After the merge, restart `npm run dev` once: logs/ should get a session-....log of the run before.


---
# Round 14 (2026-11-28): shoulder press counting fell apart after the start
Merged origin/overnight-build first (clean). The log (latest.log of 2026-11-28, set 16:24:53-16:25:50; logs/ also had only the 11-27 session, which we already had) is saved as `scripts/fixtures/shoulder-press-2026-11-28.log.txt`.

## What really happened (the cause is NOT one of last round's changes)
The engine finishes a press only when its "back at the start" check says your elbows are back BELOW your shoulders, by a set margin (0.015 of the picture's height). In this set you held the rack with your elbows almost exactly level with your shoulders: the arm number sat at 86-88 for seconds, and that check read about 0.01, just under the margin. So the engine stayed INSIDE one rep while you kept pressing:
- 16:25:00-16:25:07: 2 full presses inside one engine rep. It counted ONE at 16:25:07.8, when your elbows slowly drifted down while you stood still. That is the green check while standing still.
- 16:25:27-16:25:36: 4 full presses and a half press inside one engine rep, ONE count at 16:25:36.0.
- While the engine is inside a rep it does not look for half reps either, so those got nothing.
- The screen's backup cross then filled some gaps 1-1.3 s late, and with the wrong words: "Full movement" for presses that were full (16:25:03.9, 16:25:31.1), and "Go higher" while you stood still at 16:25:43.8.
That is "counted about half", "two reps in a row got nothing", "Full movement then a check while standing still", "results late". The "two counted at once" is the same thing: one count for several presses, then the next one right after.

## 1. Each of last round's changes, replayed on this log
The replay runs the log through the same code the screen runs (BEFORE = as on your phone). Out of 16 strokes:

| Code | right | no result | two results | while still |
|---|---|---|---|---|
| as on your phone (round 13) | 5 | 7 | 1 | 2 |
| without the 250 ms cross | 6 | 6 | 1 | 2 |
| without the backup cross | 5 | 9 | 0 | 1 |
| without the walking-away rule | 5 | 7 | 1 | 2 |
| without the start-zone ("barely moving") filter | 5 | 7 | 1 | 2 |
| AFTER this round | **16** | **0** | **0** | **0** |

None of them caused it; switching any one off barely changes anything, because the engine itself was stuck. One real side effect of the 250 ms cross was found and fixed: a half press right after a rest (16:25:21.4) was withheld when a reading on the way up arrived first. The 2 confirm frames did not cause anything: no press was counted twice in this log (counts at least 1.3 s apart), and the stuck stretches came from the start-position check, which happens before the confirm frames. It stays at 2. On the 11-27 log, switching the start-zone filter off is clearly worse (10 of 20 right instead of 17, 7 strokes with two results), so it stays too.

## 2. The fixes
1. **The cause, in the exercise definition (works through Metro, the app sends it to the engine):** the shoulder presses now finish a rep when the elbows are back LEVEL with the shoulders (start-position margin 0, was 0.015). A rep still has to reach the lockout first (the arm number under 50, elbows above the shoulders), so a rep can never be counted on the way up. From the engine's own printed readings on the 11-27 and 11-28 logs, every counted press would have finished about 0.2 s sooner, and the two stuck ones 1.5 s and 4.7 s sooner. This is a change to how the engine counts, so only your next set can fully prove it.
2. **A safety net on the screen for an engine that gets stuck in a rep again (lib/repWatch.ts):** the screen follows the arm number itself (the engine's own 10-a-second readings while it is in a rep).
   - A FULL press the engine does not count, while it is still stuck 0.52 s after your arms are back (it gets its chance first: its check can carry a form fault), gets its check from the screen and counts.
   - A HALF press while it is stuck gets its cross at once.
   - The ONE late count the engine then makes for that stuck stretch is swallowed: no check, no extra rep. Your rep total stays right.
   - When the engine is not stuck, the screen stays quiet: the engine's own check and cross are used, as before.
3. **A press that only just touches the rep line** (16:25:40.2, down to 49.7): the engine throws it away (too little past the line), but only after its start-position check lets it finish, 1 s later, and with nothing on screen. Now it gets "Go higher" the moment it ends, and the engine's later rejection adds nothing.
4. **A half press the engine did not report at all** (quick dips; in the 11-27 log at 19:09:38.9 and 40.5) gets its cross 0.25 s after it ends, unless the engine reported it.
5. **The backup cross never says "Full movement" for a press that went all the way down** any more (that was always a stuck engine, not a short rep), and an engine half-rep event that arrives after that stroke already had its result is ignored.

## 3. This log, every stroke, before and after
"+0.30 s" = how long after the stroke ended (arms back in the start zone) the result came.

| # | When | What he did | Should get | BEFORE (on his phone) | AFTER |
|---|---|---|---|---|---|
| 1 | 16:24:55.8 | full press (down to 39.2) | one check | CHECK (+0.30 s) | CHECK (+0.30 s) |
| 2 | 16:24:57.0 | full press (down to 34.3) | one check | CHECK (+0.32 s) | CHECK (+0.32 s) |
| 3 | 16:24:58.6 | full press (down to 37.0) | one check | CHECK (+0.40 s) | CHECK (+0.40 s) |
| 4 | 16:25:00.5 | full press (down to 32.9) | one check | nothing | CHECK (+0.56 s) |
| 5 | 16:25:02.3 | full press (down to 32.4) | one check | X "Full movement" (+0.90 s) | CHECK (+0.55 s) |
| 6 | 16:25:21.4 | half press (down to 64.2) | one cross "Go higher" | nothing | X "Go higher" (+0.00 s) |
| 7 | 16:25:22.6 | full press (down to 47.6) | one check | nothing | CHECK (+0.55 s) |
| 8 | 16:25:23.9 | half press (down to 63.2) | one cross "Go higher" | CHECK (+0.50 s) | X "Go higher" (+0.04 s) |
| 9 | 16:25:25.4 | half press (down to 70.9) | one cross "Go higher" | X "Go higher" (-0.10 s) | X "Go higher" (-0.10 s) |
| 10 | 16:25:27.8 | full press (down to 48.7) | one check | nothing | CHECK (+0.55 s) |
| 11 | 16:25:29.6 | full press (down to 48.5) | one check | X "Full movement" (+1.15 s) | CHECK (+0.55 s) |
| 12 | 16:25:31.3 | full press (down to 47.6) | one check | nothing | CHECK (+0.54 s) |
| 13 | 16:25:33.7 | full press (down to 31.1) | one check | nothing | CHECK (+0.55 s) |
| 14 | 16:25:35.2 | half press (down to 56.8) | one cross "Go higher" | X "Go higher" + CHECK (-0.25 s, +0.40 s) | X "Go higher" (+0.05 s) |
| 15 | 16:25:37.4 | full press (down to 48.0) | one check | CHECK (+0.40 s) | CHECK (+0.40 s) |
| 16 | 16:25:40.2 | half press (down to 49.7) | one cross "Go higher" | nothing | X "Go higher" (+0.00 s) |

While he stood still: BEFORE 16:25:07.8 CHECK (native); 16:25:43.8 X Go higher (silent). AFTER nothing.

## 4. The rules, on every real log (`scripts/test-rep-results.js`)
- **Strict, on the logs from the current native build (11-27, 11-27b, 11-28):** every stroke gets exactly one result of the right kind (full = check, half = cross "Go higher"); nothing while standing still; nothing twice; never a stroke without a result. All three pass: 11-27 20/20 (was 17/20), 11-27b 15/15 (was 15/15), 11-28 16/16 (was 5/16).
- **Older logs (11-02 to 11-25):** these came from older native builds (no half-rep events from the engine, other thresholds), and between reps the log has the arm number only 2.5 times a second, so the replay has to guess. They are checked for "no worse than before" and all pass. Strokes with no result went down or stayed the same (e.g. 11-13 13 -> 3, 11-15 9 -> 1, 11-16 10 -> 1, 11-25 6 -> 0, 11-10 9 -> 9). But "two results" went UP on some of them (11-11b 0 -> 4, 11-13 1 -> 4, 11-16b 0 -> 4). I checked those: they are where the replay has to invent the old engine's half reps from those sparse readings and splits one stroke differently from the screen. That cannot happen with the current build, which reports half reps itself; on the three current-build logs it is 0. I am telling you because I could not prove it either way on those old logs.

## 5. Timing (honest)
- **Crosses:** within 0.3 s of the stroke ending on all three current logs (worst 296 ms on 11-27, 47 ms on 11-28).
- **Checks:** the engine's own check comes 0.3-0.5 s after your arms are back in these recordings. Most of that is the start-position check plus 2 confirm frames at about 10 frames a second; it is native timing and the screen cannot make the engine count sooner. The start-position change above should bring it to about 0.1-0.3 s (about 0.2 s sooner, measured from the engine's own readings). The screen's own check, when the engine is stuck, comes about 0.55 s after: it gives the engine its chance first (the engine's check can carry a form fault like "Stay upright").

## 6. What only native code can fix
- The engine stops looking for half reps while it is inside a rep, and its half-rep tracker drops very quick dips. The screen now covers both, but only from the readings it gets (10 a second inside a rep, 2.5 a second outside), so a very fast half press between reps could still slip past both.
- The check's last 0.1-0.2 s (confirm frames at about 10 frames a second) is native.
- No new build is needed for anything in this round; it all works through Metro. The only native addition is still the `[ATTEMPT-DROPPED]` log line from round 12, which needs the next build.

## Logs to look for next time
`[ONE-RESULT] the engine is stuck in a rep ...` (the screen counted a press itself), `[ONE-RESULT] the engine counted ONE rep late ...` (the late count swallowed), `[ONE-RESULT] the engine threw a rep away at its end ...`, `[ONE-RESULT] the press only just touched the rep line ...`. If the start-position change works, the first two should not appear at all.

## Tests (121 of 121 pass)
New: `test-rep-results.js` (every log, BEFORE / AFTER, the rules, the table), `scripts/lib/rep-truth.js` (what he actually did, from the log), `scripts/lib/rep-replay.js`, `scripts/lib/press-fsm-mirror.js` (a rough copy of the engine's rep counter; too rough to replay the gate change exactly, so the gate numbers above come from the engine's own printed readings instead). Updated the pipeline replay (`scripts/lib/pipeline.js`) to do exactly what the screen does now.

## Test on your phone
Do one shoulder press set the way you did today (elbows level at the bottom), with a few half presses and a pause in the middle, then send the log. Every press should get its check right away, every half press "Go higher", and nothing while you stand still.


---
# Round 15 (2026-12-16): three results for two half presses, results too early, results hidden by the badge before, demo Close button, starting rank stuck at Bronze I
Merged origin/overnight-build first (clean). The log is the shoulder press set of 2026-12-16 (02:07:35-02:08:14 in the phone's time zone), saved as `scripts/fixtures/shoulder-press-2026-12-16.log.txt`. This time the start-position change worked: every counted press says `gate ... (need>=0.000)` and there was no stuck stretch (the stuck-rep watch never had to count a press).

## 1. The camera: what the log shows for each problem
**Problem 1: 2 half presses, 3 results.** At 07:47.5-49.4 the engine reported four strokes: 74.2 (size 0.52R), 67.9 (0.69R), 73.3 (0.43R) and 69.2 (0.59R). Two are real half presses (67.9 and 69.2). The 73.3 one is the arms drifting between them (0.43R, 8 frames: slow), but it went down to 73.3 and the "barely moving" rule only looked at whether it went under the start zone line (73.6), so it passed by 0.3 degrees and got its own cross. Fix: the engine says how big each stroke was (the `size=...R` in its log line). Over every real log, real half presses are 0.59R and bigger and wobbles are 0.52R and smaller (11-27: real 0.72-1.29, wobbles 0.39-0.52; 11-27b real 0.67-1.08; 12-16: real 0.59-1.01, wobbles 0.43-0.52), so a stroke under 0.55R now gets nothing. Same rule for the screen's own half-press detection. Before 3 results in that stretch, after 2.

**Problem 2: a result too early, at the top of the rep.** The cross for a half press was shown the first moment a reading was back in the "start zone" (73.6, 60% of the way up). A shallow half press (down to 69-73) turns right at the edge of that zone, so at 07:49.4 the cross came 11 ms after the engine's event while the arms were at 78.0 and still going up (the next reading 0.4 s later was 86). Same at 07:48.2 (76.7). Fix: a cross now waits until the arms are back NEAR YOUR RACK: 3 under the highest reading of the last 3 s, at most 80 (85% of the way). If you rest lower (this log: 75-77 for 8 s) it uses your own rack. If a reading shows the arms still on the way up (a slow, controlled return) it keeps waiting for the next one; only if no reading comes at all does it show after 0.6 s. The "when does the rep end" yardstick in the tests is now "arms back near the rack" too. Before: 2 crosses fired with the arms still on the way up. After: 0. The other crosses land 0 to 0.2 s after the arms are back near the rack. Cost: with the arm number arriving only 2.5 times a second outside a rep, a cross can come up to 0.4 s later than before when the arms were back early (the engine's own check is unchanged). To fix that fully, native would have to report the arm number more often during a stroke (see section 5).

**Problem 3: a result is showing, the next rep starts, and it gets nothing.** I could not find a log line that shows it (every engine event in this log got a `[COACH]` line or a documented ignore), so I looked for a cause in the code and found a real race: the result badge (`RepFeedback`) calls `onComplete` when ITS animation ends, and the screen answered `setFeedback(null)`. If the next rep's result had just been set (reps come every 1.2-2 s, a badge lives about 1.5-2 s), the old badge's end cleared the NEW result before it was drawn. The log would still say the verdict was shown. Now the badge clears only its own result (`test-feedback-race.js` replays the exact sequence: before it clears the new one, after it does not). Second cause fixed: a cross for the next rep could be hidden by the "one verdict per 0.35 s" rule when it came within 0.35 s of the previous result; every engine half-rep cross is now known to be a new stroke, so that rule no longer applies to it. A third thing I removed: my "late engine event" rule from last round, which dropped a REAL half press right after another one (in this log, the one at 07:49.4 under the new timing).

**Problem 4: one full rep missed.** Every press that went all the way down got its check in this log: 6 full presses (07:37.8, 39.4, 43.7, 45.0, 54.5, 08:06.2), 6 checks. The only thing that looks like a missed press is at 07:36.1, right after "Ready. Go!" (07:35.4): you were holding the arms overhead when Go came (the arm number 41.7), the engine rejected that as a start position (`SETTLE rejected - candidate=41.739 required>=57.900`), then you lowered and pressed; its rep check said `peakGate=0.088` (the elbows never went above the shoulders in that stroke), so it was your arms coming down from overhead, not a press, and the engine rightly did not count it. If you remember a different press that did not count, tell me roughly when (seconds after Go) and I will look at that spot. I cannot fix "arms overhead at Go" from the screen; the engine's start-position check would have to accept it (native).

### This log, every stroke, before and after
"+0.20 s" = how long after the arms were back near the rack the result came. BEFORE = the code on your phone.

| # | When | What he did | Should get | BEFORE (on his phone) | AFTER |
|---|---|---|---|---|---|
| 1 | 02:07:37.8 | full press (down to 29.8) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 2 | 02:07:39.4 | full press (down to 41.8) | one check | CHECK (+0.21 s) | CHECK (+0.21 s) |
| 3 | 02:07:40.6 | half press (down to 68.3) | one cross "Go higher" | X "Go higher" (+0.00 s) | X "Go higher" (+0.00 s) |
| 4 | 02:07:42.2 | half press (down to 62.3) | one cross "Go higher" | X "Go higher" (+0.00 s) | X "Go higher" (+0.00 s) |
| 5 | 02:07:43.7 | full press (down to 41.2) | one check | CHECK (+0.22 s) | CHECK (+0.22 s) |
| 6 | 02:07:45.0 | full press (down to 42.2) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 7 | 02:07:45.8 | wobble (down to 71.2) | nothing | nothing | nothing |
| 8 | 02:07:47.8 | half press (down to 67.9) | one cross "Go higher" | X "Go higher" + X "Go higher" (-0.80 s, +0.00 s) | X "Go higher" (+0.00 s) |
| 9 | 02:07:49.0 | half press (down to 69.2) | one cross "Go higher" | X "Go higher" (-0.20 s) | X "Go higher" (+0.19 s) |
| 10 | 02:07:54.5 | full press (down to 45.9) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 11 | 02:07:56.6 | half press (down to 70.6) | one cross "Go higher" | X "Go higher" (+0.00 s) | X "Go higher" (+0.00 s) |
| 12 | 02:08:06.2 | full press (down to 42.1) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 13 | 02:08:07.0 | wobble (down to 71.2) | nothing | nothing | nothing |


## 2. Workout screen demo video: only "Resume"
The demo drawer (`assets/app screens/instepdrawer.html`) had "Close" and "Resume" doing the same thing. "Close" is gone and "Resume" fills the whole row. Smallest change to the design file (one button and its handler removed). `test-demo-resume.js` loads the real file and taps it (`.scratch/demo-drawer-resume.png`).

## 3. Starting rank stuck at Bronze I
13 push-ups, 3 pull-ups and 30 squats is 4 strength points: Bronze III by `computeRank`, as you said. You got Bronze I because the numbers never reached the app (`strengthPoints` 0 forces Bronze I). The old capture script read the numbers back off the screen (it looked for the card whose label colour is rgb(17,17,20), then the 38 px text). I drove the real strength page in a browser like a person (wheel on the value wheel, tap the arrow): the old script posted nothing at all, not one number.
Now the page reports its own numbers: the page's logic class (DCLogic) calls `componentDidMount` / `componentDidUpdate` on every change, and the new script wraps those and reads `this.state.vals` directly (exact numbers, no reading of colours or sizes). It posts when the numbers settle (150 ms after the last change, and at once before any tap, so "Get my rank" can never beat it) as `savals:{...}`, the same message as before. A move marked "Not sure" counts as 0.
`test-strength-capture.js`: BEFORE (old script) posts nothing, rank Bronze I. AFTER: 13 / 3 / 30 captured exactly, rank Bronze III; a stronger set (30 push-ups, 10 pull-ups, 40 squats, 180 lb x 5 deadlift) captured exactly and ranks higher; nothing entered still gives Bronze I; "Not sure" counts as 0. It also uses the app's real `computeRank`, cut out of `app/onboarding.tsx`.

## 4. Tests
New: `test-feedback-race.js`, `test-demo-resume.js`, `test-strength-capture.js` (+ `scripts/lib/strength-drive.js`). Extended: `test-rep-results.js` (the 12-16 log is now a strict log: right result for every stroke, nothing too early, 2 results for the 2 half presses, plus the table), `scripts/lib/rep-truth.js` / `rep-replay.js` (wobbles expect no result; "early" measured at the moment of each cross from the arm number; the rep's finish = arms back near the rack). Updated for the new timing: `test-rep-timing.js`, `test-verdict-flow.js`, `test-one-result.js`, `test-half-reps-newbuild.js`, `test-movement-match.js`.

## 5. What only native code can fix
- A cross waits for the arms to be near the rack, but outside a rep the app only gets the arm number every 0.4 s. If the engine logged the arm number every 0.1 s while a stroke is in progress (it already does inside a rep), crosses could land within 0.1 s of the arms being back. That is a native change (needs a build).
- "Arms overhead at Go": the engine's start-position check rejects it (see problem 4).
- Still pending from earlier: the `[ATTEMPT-DROPPED]` log line.

## Test on your phone
One shoulder press set with a few half presses close together (like 07:47-49) and a few quick full presses after a result. Check: one cross per half press, none for a small wobble, results when the arms are back, every press answered. Then onboarding: enter 13 / 3 / 30 and look at the rank: Bronze III.

## Tests: 123 of 126 pass. The 3 that fail are not from this round
- `test-tab-headers.js`: expects the Home title to be a date in "Thursday, November 12" style, the clock now gives "Wed, Dec 16" (a date test that goes stale with the calendar; Window A's).
- `test-workout-preview.js`: reads a screenshot from an old temp folder that no longer exists (hard-coded path; Window A's).
- `test-onboarding-speed.js`: its "BEFORE" is `git show HEAD:app/onboarding.tsx`, and HEAD already contains the fix it measures, so "BEFORE reproduces" can only be true on an uncommitted tree (Window A's; the AFTER checks pass).


---

# Round 16 (2026-12-19): the shoulder press after Ari's test, all exercises, onboarding sweep

## 0. The most important thing I found first: the phone was NOT running last round's code

Ari's list names last round's changes (the 0.55R wobble rule, the "arms back near the rack" wait, the badge-clear change, removing the late-engine rule) as the suspects. I checked what code his test ran. His main folder (`C:\Users\arize\gym app`) is on commit `e1ea1a9`, which is round 14. Round 15 (`604f09f`) was not merged into it, and `git status` there shows no changed tracked files. The log agrees:

- The engine's small half-rep events (`size=0.38R`, `0.51R`, `0.52R` at 16:54:22, 16:54:48, 16:54:50) went into the "cross waits for the arms" path (`[TIMING] engine event at the turn of a half rep`). Round 15 throws those away (`engine half rep ignored: only 0.38R big`); that line never appears.
- Every "Go higher" came from the stuck-rep watch with the round 14 rules.

So the failures in this log are mostly round 14 behaviour. But I did not stop there: I replayed round 15's code on this log too, and it is also wrong on it (13 of 18 strokes right, 3 results for a stroke it should ignore, one full press with no result). Both old versions fail on this log; the new code is 18 of 18.

## 1. What the log shows (per-stroke table at the end of this section)

His arm number between presses is not where the code assumed. In the older logs his rack (where the arms rest) was 86-88, right at the "start" level. In this log the rack is 70-77, almost on the start-zone line (73.6), and after every press the arms overshoot to 85-88 for a moment before settling to the rack. That produced every complaint:

- **"2 reps, 3 results" and "Go higher while still going UP, then a check on the way down"** (16:53:38.9, 16:54:36.5, 16:54:38.1): after rep 1 the arms settled from 85 down to 71.8 and came back up, and the stuck-rep watch called that dip a half press. It waited 0.7 s, by then he was already pressing rep 2 (metric 58 and going up), and it showed "Go higher" there. Then rep 2 got its check. 2 reps, 3 results, and the cross landed in the middle of the next press.
- **"Go higher when he is not moving at all, including right after a full rep with a check"** (16:53:50.4, 16:54:12.0, 16:54:02.1, 16:54:04.8): the same settle dip after a full rep, and a slow drift while he stood (16:53:54-57: arms 72 -> 68.6 -> 78 over 6 seconds; the engine itself says `ignored ... too slow` for a similar one at 16:54:34).
- **The old "rack" was the highest reading of the last 3 s.** That highest reading is the overshoot, so a dip back to the real rack looked like a big stroke (0.6R).
- **One full press got no check** (16:54:40.3-40.7, low 45): two presses back to back with no pause (16:54:38.9 and 16:54:40.9). The engine was still inside its rep when the second one started, so it counted only one of them, and the screen's own backup count for the first one was overwritten by the second one (the code only remembered one waiting press). That is the "one full rep was missed" in this log.
- **The uncaught error** (item 5): `Uncaught (in promise) Calling the 'speak' function has failed - Cannot find voice with identifier com.apple.voice.super-compact.en-US.Samantha` at 16:53:36.987. The voice saved in his audio settings is not installed on the phone. expo-speech throws the failure from inside its own native call and does not hand the promise back, so the app cannot catch it with try/catch (the old code had one). The only fix is to never send a voice id the phone does not have.

## 2. What I changed (shoulder press)

1. **A dip followed by the press itself is one movement** (`lib/repWatch.ts`). A new stroke that starts before the last one's result is out, with the arms never back near the rack in between, is merged into it: one result for the whole thing. No more "Go higher" in the middle of a press.
2. **His rack is the middle of his own readings, not the highest** (`lib/verdictTiming.ts: createRestTracker`, used by the watch). The middle of the readings of the last 3 s (above the half-way point between the start zone and the rep line) ignores the 1-2 readings of overshoot. A stroke is judged by its depth below that rack (under 0.55 of a rep span is a wobble and gets nothing). This is what stops the settle dips and the 6-second drift.
3. **Two presses back to back both get a result** (`lib/repWatch.ts`). The waiting full presses are a queue now (was one slot that the second press overwrote). If the engine counts one rep, that is the newest press; any earlier press it never counted gets its check from the screen.
4. **A slow drift is not a rep attempt** (`lib/verdictTiming.ts: tinySwing`, `app/formcheck.tsx`): the screen's own backup detector (the one that gives a cross when the engine says nothing) took a 9.8 degree swing over 6 s (0.34 of a rep) as a missed rep. A swing under 0.4 of a rep is ignored, for the shoulder presses only (the exercises that have the start-position gate).
5. **The cross for an engine-reported half press still waits for the arms to be back near the rack** (round 15, unchanged: its rack stays the highest reading, which is what the 12-16 log needs: two half presses close together). Only the stuck-rep watch uses the new middle-of-the-readings rack. I tried the middle for both first: it made the 12-16 log fire two crosses while the arms were still rising (`test-rep-results.js` caught it), so I split them.
6. **Uncaught speak error** (`lib/audioFeedback.ts`): a saved voice is checked once against the phone's real voice list; one that is not installed is never sent, the default voice is used, and the missing id is cleared from his settings.

## 3. Last round's four changes: what I kept and what I changed

| Round 15 change | Verdict | Why (from replays) |
|---|---|---|
| Ignore strokes under 0.55R | Kept, but measured from the new rack | On this log the engine's own sizes were 0.38R/0.51R/0.52R for wobbles, all correctly ignored. The old way of measuring the rack let settle dips through (0.59R), so the rule alone was not enough. |
| Cross waits for the arms near the rack | Kept as it was for engine crosses; watch uses his own rack | Needed on the 12-16 log (2 early crosses without it). |
| New result no longer cleared by the old badge | Kept | The race is real (`test-feedback-race.js` still passes). It did not cause anything in this log. |
| Removed the late-engine-half rule | Kept removed | It dropped a real half press in 12-16; nothing in this log needs it back. |

## 4. The rules you listed, on every current log

Replays (`scripts/test-rep-results.js`, strict on 11-27, 11-27b, 11-28, 12-16, and now 12-19):

- one rep = one result: no stroke gets two results and no two strokes share one, on all five strict logs;
- a short rep = a cross with the right words ("Go higher" for a press);
- no result while moving up in the middle of a rep (the check compares the arm number at the moment of every cross with the "back near the rack" level): 0 on all five strict logs;
- no result while standing still: 0 on all five strict logs;
- results within 0.35 s of the arms being back (crosses) and 0.6 s (checks): worst cross 199 ms, worst check 560 ms (the engine's own timing, or the screen's backup at 0.52 s).

All current logs, round 15 code against the new code (strokes right / total; the older 11-02 to 11-25 logs are from older native builds and are only checked for "no worse than before"):

| Log | Round 15 code (last round) | Now |
|---|---|---|
| 2026-11-02 | 1/4 right; none 0, double 1, still 3, wrong 2, early 1, run 0 | 1/4 right; none 0, double 1, still 3, wrong 2, early 1, run 0 |
| 2026-11-10 | 19/30 right; none 3, double 0, still 0, wrong 1, early 7, run 2 | 21/30 right; none 3, double 0, still 0, wrong 1, early 5, run 2 |
| 2026-11-11 | 17/24 right; none 3, double 0, still 1, wrong 4, early 4, run 1 | 17/24 right; none 3, double 0, still 1, wrong 4, early 5, run 1 |
| 2026-11-11b #2 | 19/39 right; none 8, double 1, still 3, wrong 11, early 7, run 3 | 22/39 right; none 7, double 0, still 3, wrong 10, early 7, run 2 |
| 2026-11-13 | 17/25 right; none 0, double 0, still 2, wrong 8, early 9, run 0 | 22/25 right; none 0, double 0, still 2, wrong 3, early 4, run 0 |
| 2026-11-15 | 19/24 right; none 0, double 0, still 0, wrong 5, early 3, run 0 | 21/24 right; none 0, double 0, still 0, wrong 3, early 3, run 0 |
| 2026-11-15b | 11/19 right; none 1, double 1, still 1, wrong 7, early 2, run 1 | 14/19 right; none 1, double 0, still 1, wrong 4, early 2, run 1 |
| 2026-11-16 | 18/21 right; none 0, double 0, still 1, wrong 3, early 5, run 0 | 21/21 right; none 0, double 0, still 1, wrong 0, early 4, run 0 |
| 2026-11-16b | 17/27 right; none 2, double 2, still 5, wrong 6, early 3, run 2 | 20/27 right; none 2, double 1, still 4, wrong 4, early 1, run 2 |
| 2026-11-25 | 16/18 right; none 0, double 0, still 0, wrong 2, early 1, run 0 | 17/18 right; none 0, double 0, still 0, wrong 1, early 1, run 0 |
| 2026-11-27 | 19/20 right; none 0, double 0, still 0, wrong 1, early 0, run 0 | 20/20 right; none 0, double 0, still 0, wrong 0, early 0, run 0 |
| 2026-11-27b | 15/15 right; none 0, double 0, still 0, wrong 0, early 0, run 0 | 15/15 right; none 0, double 0, still 0, wrong 0, early 0, run 0 |
| 2026-11-28 | 16/16 right; none 0, double 0, still 0, wrong 0, early 0, run 0 | 16/16 right; none 0, double 0, still 0, wrong 0, early 0, run 0 |
| 2026-12-16 | 13/13 right; none 0, double 0, still 0, wrong 0, early 0, run 0 | 13/13 right; none 0, double 0, still 0, wrong 0, early 0, run 0 |
| 2026-12-19 | 13/18 right; none 1, double 1, still 0, wrong 3, early 3, run 1 | 18/18 right; none 0, double 0, still 0, wrong 0, early 0, run 0 |


### Every stroke of the 2026-12-19 log (what he did, what the phone showed, what the code gives now)

The "On his phone" column is read straight from the real `[COACH]` lines in his log. The "Round 15 code" and "AFTER" columns are replays. (A replay of round 14 on this log looks cleaner than his phone did: the log only has the arm number 2.5 times a second between presses, the phone had it faster, so a replay cannot see every dip the phone saw. The real column is the honest "before".)

| # | When | What he did | Should get | On his phone (real log) | Round 15 code | AFTER (now) |
|---|---|---|---|---|---|---|
| 1 | 16:53:37.3 | full press (down to 40.9) | one check | CHECK + X "Go higher" (+0.20 s, +1.20 s) | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 2 | 16:53:38.9 | full press (down to 39.7) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 3 | 16:53:46.9 | full press (down to 40.7) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 4 | 16:53:48.9 | full press (down to 33.8) | one check | CHECK + X "Go higher" (+0.21 s, +1.18 s) | CHECK + X "Go higher" (+0.21 s, +1.06 s) | CHECK (+0.21 s) |
| 5 | 16:53:50.5 | full press (down to 36.8) | one check | CHECK (+0.31 s) | CHECK (+0.31 s) | CHECK (+0.31 s) |
| 6 | 16:53:54.1 | wobble (down to 68.6) | nothing | X "Go higher" (+0.38 s) | X "Go higher" (+0.74 s) | nothing |
| 7 | 16:54:10.1 | full press (down to 35.6) | one check | CHECK + X "Go higher" (+0.21 s, +1.41 s) | CHECK (+0.21 s) | CHECK (+0.21 s) |
| 8 | 16:54:15.7 | wobble (down to 67.7) | nothing | nothing | nothing | nothing |
| 9 | 16:54:24.9 | wobble (down to 69.8) | nothing | nothing | nothing | nothing |
| 10 | 16:54:34.6 | full press (down to 43.1) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 11 | 16:54:35.3 | wobble (down to 67.1) | nothing | X "Go higher" (+0.36 s) | X "Go higher" (+0.19 s) | nothing |
| 12 | 16:54:36.5 | full press (down to 37.4) | one check | CHECK + X "Go higher" (+0.19 s, +1.19 s) | CHECK (+0.19 s) | CHECK (+0.19 s) |
| 13 | 16:54:38.1 | full press (down to 45.0) | one check | CHECK (+0.10 s) | CHECK (+0.10 s) | CHECK (+0.10 s) |
| 14 | 16:54:38.9 | full press (down to 45.0) | one check | nothing | nothing | CHECK (+0.54 s) |
| 15 | 16:54:40.9 | full press (down to 49.1) | one check | CHECK (+0.20 s) | CHECK (+0.20 s) | CHECK (+0.20 s) |
| 16 | 16:54:41.7 | wobble (down to 68.3) | nothing | X "Go higher" (+0.33 s) | X "Go higher" (+0.18 s) | nothing |
| 17 | 16:54:48.2 | wobble (down to 68.0) | nothing | nothing | nothing | nothing |
| 18 | 16:54:49.4 | wobble (down to 70.0) | nothing | nothing | nothing | nothing |

Results the phone showed while he stood still (no stroke): 16:54:47.7 CHECK


Reading it: rows 1, 4, 7, 12 show a cross shown 1.2 s after the check of the SAME press: that is the settle dip being called a half press, in the middle of the next press. Rows 6, 11 and 16 are crosses the phone gave for strokes that are only the arms wobbling or drifting (6.4 s, 0.34 of a rep). Row 14 is the press that got nothing (two presses back to back).

One more result is in the phone log with no stroke: `16:54:47.7 CHECK`. That is the real press at 16:54:46.5-47.5 (arms up to 12 degrees, far above the usual path), given by the screen's backup count (the engine counted it 40 ms later and that count was absorbed). It is right.

### "Purposely short reps got a check or nothing": what I could and could not find

I could not find a single clean short rep (a half press from a steady rack) in this log, so I cannot prove the "short rep = cross" rule on a 12-19 stroke. What I did find:

- **Reps that stopped just short of full lockout** (arm number 45, 45, 49 at 16:54:38-41; his full presses are 34-43): the engine counts any press under 50 as a rep, so they get a check. By the definition they are full reps (under the 50 line). If those were the short ones you meant, the rep line is the thing to change, not the code: tell me where "short" starts (for example "under 40 = full") and I will move `repEnterThreshold` for the press with a log to prove it.
- **16:54:42.8-16:54:47 is a run of about 5 pumping reps** between about 56 and about 15 that never go back up to the rack (the arm number goes 57, 56, 58, 25, 59, 58, 23, 18, 17, 15, 50, 52, 54, 16, 14, 12). The engine counted one rep for the whole run (`REP #11`). The camera is also jumpy there (the number jumps between 58 and 25 within a tenth of a second), so I cannot tell real strokes from tracking noise. If those were your purposely short reps, I need to know what you were doing, and probably a second try of just that, because the log does not show a clean stroke to build a rule on.
- The seven half-press-like wobbles in the log (rows 6, 8, 9, 11, 16-18) are all 5-10 degrees below the rack: none is a short rep, and they now get nothing.

## 5. Exercise audit (item 6): can every exercise count reps and give the right cues?

`node scripts/audit-exercises.js` (new). For all 56 exercises it takes the exercise's OWN definition, runs it through the engine mirror with synthetic full reps, half reps, standing still, walking and reaching (`test-movement-match.js` section 4), and checks the cue words and direction per exercise against an independent list of which way the body moves (`test-cue-direction.js`).

- **Counting reps from the definition: 56 of 56 pass.** Every full rep gets a check, every half rep a cross, standing still / walking / reaching stay quiet.
- **Cue direction and words: all pass** ("Go higher" / "Lower to shoulders" for presses and raises, "Go lower" for squats and push-ups, and so on; the audit from round 13).
- **Real phone logs exist only for the shoulder press** (17 logs). So for the other 55, "can count reps" is proven only against the numbers in the definitions, not against a real body.

What cannot be checked without a phone test (nothing in the repo can show it):

- **Numbers the definitions themselves call placeholders / not device-verified (5): jumpingJack, pullup, legCurl, crunch (sit-up), dips.** They each need one set with the log sent (the definitions say the same).
- **Squat, push-up, curl, lunge: verified on your phone in earlier rounds** (the definitions say so, their numbers came from your device logs), but those logs are not in the repo, so I cannot replay them now.
- **Everything else (46 exercises): copies of a verified exercise** (squat family, push-up family, curl family, the other presses, lunge family, rows, hinges, raises, ...) with `reviewed: false`. They count reps in the replay, but whether your body hits those numbers on the real exercise is untested: one set with a log each. The full per-exercise table is in `scripts/audit-exercises.js --md` (writes `.scratch/exercise-audit.md`) and below.

| Exercise | Rep metric | Counts reps (from its definition) | Cue direction/words | Real phone logs | Status |
|---|---|---|---|---|---|
| squat (Squat) | average | yes (synthetic) | yes | none | numbers verified on his phone in earlier rounds (the definitions say so); no log of it in the repo to replay |
| pushup (Push-up) | bestSide | yes (synthetic) | yes | none | numbers verified on his phone in earlier rounds (the definitions say so); no log of it in the repo to replay |
| lunge (Lunge) | minimum | yes (synthetic) | yes | none | numbers verified on his phone in earlier rounds (the definitions say so); no log of it in the repo to replay |
| shoulderPress (Shoulder Press) | bestSide | yes (synthetic) | yes | 16 real phone logs | proven on real logs |
| jumpingJack (Jumping Jack) | average | yes (synthetic) | yes | none | NEEDS PHONE TEST: the definition itself says its numbers are placeholders / not device-verified |
| curl (Bicep Curl) | minimum | yes (synthetic) | yes | none | numbers verified on his phone in earlier rounds (the definitions say so); no log of it in the repo to replay |
| hammerCurl (Hammer Curl) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| concentrationCurl (Concentration Curl) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| preacherCurl (Preacher Curl) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| reverseCurl (Reverse Curl) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| cableCurl (Cable Curl) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| gobletSquat (Goblet Squat) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| airSquat (Air Squat) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| frontSquat (Front Squat) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| backSquat (Back Squat) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| sumoSquat (Sumo Squat) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| kneePushup (Knee Push-up) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| inclinePushup (Incline Push-up) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| widePushup (Wide Push-up) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| diamondPushup (Diamond Push-up) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| declinePushup (Decline Push-up) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| closegripPushup (Close-grip Push-up) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| overheadPress (Overhead Press) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| arnoldPress (Arnold Press) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| dumbbellShoulderPress (Dumbbell Shoulder Press) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| machineShoulderPress (Machine Shoulder Press) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| chestPress (Chest Press) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| barbellBenchPress (Barbell Bench Press) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| splitSquat (Split Squat) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| reverseLunge (Reverse Lunge) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| stepUp (Step-up) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| bulgarianSplitSquat (Bulgarian Split Squat) | minimum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| tricepPushdown (Tricep Pushdown) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| overheadTricepExtension (Overhead Tricep Extension) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| skullcrusher (Skullcrusher) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| bentOverRow (Bent-Over Row) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| barbellRow (Barbell Row) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| singleArmRow (Single-Arm Row) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| invertedRow (Inverted Row) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| tBarRow (T-Bar Row) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| seatedCableRow (Seated Cable Row) | maximum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| machineRow (Machine Row) | maximum | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| romanianDeadlift (Romanian Deadlift) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| deadlift (Deadlift) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| goodMorning (Good Morning) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| kettlebellSwing (Kettlebell Swing) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| singleLegRDL (Single-Leg RDL) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| cablePullThrough (Cable Pull-Through) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| lateralRaise (Lateral Raise) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| frontRaise (Front Raise) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| latPulldown (Lat Pulldown) | average | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| facePull (Face Pull) | bestSide | yes (synthetic) | yes | none | needs one phone log: no real log in the repo |
| pullup (Pull-up) | bestSide | yes (synthetic) | yes | none | NEEDS PHONE TEST: the definition itself says its numbers are placeholders / not device-verified |
| legCurl (Leg Curl (Machine)) | average | yes (synthetic) | yes | none | NEEDS PHONE TEST: the definition itself says its numbers are placeholders / not device-verified |
| crunch (Sit-up) | bestSide | yes (synthetic) | yes | none | NEEDS PHONE TEST: the definition itself says its numbers are placeholders / not device-verified |
| dips (Dips) | bestSide | yes (synthetic) | yes | none | NEEDS PHONE TEST: the definition itself says its numbers are placeholders / not device-verified |


## 6. Onboarding sweep (item 7): `scripts/test-onboarding-sweep.js` (new)

It runs the literal shipped code (sliced out of `app/onboarding.tsx` and `lib/onboardingGoals.ts`; the screen cannot load in node) over:

- **The question list**: 320 combinations of goal x place x cardio x form confidence: never empty, no step twice, the order never changes (so back and forth is the same walk), goal steps only for lose/gain, equipment and cardio steps follow their answers. Back and forth over every screen while changing the goal: the index never leaves the list.
- **The plan and its words**: 20,160 combinations of goal (including none) x weight (70 to 400, skipped) x goal weight (skipped, equal, +/-1, 10, 50, 60) x sex x experience x pace (including 99 and -3): nothing throws, no "NaN", "undefined" or "Infinity", the date is in the next 26 weeks, the words agree with the direction, no number without a goal weight.
- **The starting rank**: 161,280 combinations: always Bronze or Silver I-IV, nothing entered = Bronze I, Silver only with real strength, more strength never ranks lower. 13/3/30 = Bronze III.
- **Editing from the Plan page**: every pencil (weight, age, height, experience, goal, place, days) with valid, empty and junk values, and 121 pairs of edits one after another.
- **Everything skipped**: 26 questions, the title says "Your goal is to gain – lbs", the info tiles show dashes, "Gaining 0 lbs is a realistic target!", Bronze I, a bodyweight workout.

Real bugs found (all proven BEFORE with the old code, fixed, and now covered by the sweep):

1. **Going back and changing the goal left a goal weight on the wrong side.** Example: "Build muscle" with goal 190 at 180 lbs, go back, pick "Lose fat": the plan said "Your goal is to lose 10 lbs by Mar 6" next to a goal of 190 lbs, and the realistic-target page said "Gaining 10 lbs is a realistic target!" for a weight-loss goal (the number was always the plain difference). Same after editing the weight or the goal from the Plan page. Fix: `reconcileGoalWeight` in `app/onboarding.tsx` drops a goal weight that points the wrong way (lose + above his weight, build muscle + below it); the page then shows the honest "– lbs" title. Applied when the goal is changed on the question screen, from the plan page pencils, and from the plan page's own edit messages.
2. **A typed weight of 0 made the goal date "NaN".** Before: `by undefined NaN` ("Lift at 90% clean form and get down to 0 lbs by undefined NaN."). Typed weight and age were stored as typed (0, 5, 5000 all accepted). Fix: `editPatch` only saves a weight from 70 to 400 (the ruler's own range) and an age from 13 to 85 (the wheel's range); anything else is ignored. And `computeGoalPlan` itself can no longer make a NaN date (`lib/onboardingGoals.ts`).
3. (Not a bug, checked) The strength capture, the rank and the form-confidence follow-up all behave across every combination.

Things I could not judge in this test (visual, for Window A, no change made):

- A typed weight or age outside the allowed range is simply not saved and the pencil sheet closes as if it had been. A short hint under the field ("70 to 400 lb", "13 to 85") would tell him why nothing changed.
- When the goal weight is dropped after a goal change, the Plan page title reads "Your goal is to lose – lbs"; whether that wording is what you want for that case is a design call.
- The realistic-target page (`giveRealisticTarget`) and the plan page were checked as text only: the layout with a 3-digit delta and with "– lbs" was not looked at.

## 7. Tests

New: `test-onboarding-sweep.js`, `test-voice-guard.js`, `audit-exercises.js` (a script, not a test). Extended: `test-rep-results.js` (12-19 is now a strict log; five new watch tests: settle dip gives no result, a real half press from a steady rack still gets one cross, a dip then the press is one movement, two presses back to back both get results, engine counting first). `scripts/old/repWatch-r15.ts` is a copy of last round's watch kept only so the replay can still show "Round 15" next to "Now". `scripts/lib/rep-truth.js` and `rep-replay.js` now measure a stroke from his rack (the middle of his readings), match a late result to the earlier press, and do not call a real press that the engine itself counted "standing still".

Full suite: 128 of 131 test files pass. The 3 that fail are not from this round: `test-camera-calm.js` and `test-workout-preview.js` (Window A's: the first compares HEAD with the disk and HEAD already holds the calm camera; the second reads an old temp path) and `test-rep-feedback.js` (a speed comparison, 782 ms vs 768 ms; passes on rerun). Type check: 29 errors before and after, none new.

## 8. What only native code can fix

- The engine's start-position check rejects a press that starts with the arms overhead (the one stroke right after Go at 16:53:36: `[SETTLE] rejected - candidate=49.392 required>=57.900`). Native.
- The arm number is logged only 2.5 times a second between presses; while a stroke is in progress it is 10 times a second only inside the engine's rep. Logging it at 10 Hz all the time would make every replay (and the app's own "back at the rack" check) exact. Native, next build.
- The two presses back to back that the engine counts as one (16:54:40.3 and 40.9): the real fix is the engine finishing a rep without waiting for the arms to settle below the shoulders (startMin / exitConfirmFrames); the screen's backup count covers it now.
- Still pending from earlier: the `[ATTEMPT-DROPPED]` log line.

## Test on your phone (one pass)

1. Shoulder press, 8 presses, some back to back with no pause, some slow: every press one check, nothing while you stand holding the rack (try 5 seconds still, the arm number can drift), no cross in the middle of a press.
2. Two or three deliberate half presses from a steady rack (arms at your shoulders, push up only a third), then rest: one "Go higher" each.
3. Open Audio settings, pick a voice, restart the app: no red error at the bottom of the screen.
4. Onboarding: pick "Build muscle", set a goal weight, go back, switch to "Lose fat": the goal weight resets; on the Plan page type a weight of 0 in the pencil: nothing changes.

Also: please merge `work-b` into your `gym app` folder before the next test. The test on 12-19 ran on round 14 (`e1ea1a9`), not on round 15.

## For you to delete (I never delete)

`.scratch\` and `test-delete.txt`.


---

# Round 17 (2026-12-21): result gaps, "Show full body", rank retune, goal weight, phone checklist, native fixes, logic sweeps, crash reporter

Written for Ari, in simple words. Branch `work-b`. I merged `origin/overnight-build` (251b599) first. Two files I had lying around untracked (`AGENTS.md` and `.agents/skills/apple-hig-rn/`) blocked that merge because they are now in the repo; I MOVED them (not deleted) to `.scratch\pre-merge\`. I wrote nothing into `C:\Users\arize\gym app`; I only read its logs.

## 0. The log: there is no new one

`C:\Users\arize\gym app\logs\latest.log` is still the 2026-12-19 test (the file is byte for byte the same as `scripts\fixtures\shoulder-press-2026-12-19.log.txt`; no newer log exists in any folder on this computer). Your notes from today (a counted rep with no result, missed reps, "Go higher" on the way up) are from a test whose log is not here, so I could not replay THAT run. What I did instead: (a) found every place in the code where a counted rep can end with no result and closed all of them, (b) re-ran the replay of every real log. Please copy today's `latest.log` into `gym-app-b\scripts\fixtures\` (or tell me it is saved) and I will replay it.

## 1. Camera

**A rep counted with no check or X: two real holes found and closed**

1. The Coach (`lib/guideCoach.ts`) hid the result of a COUNTED rep when "Movement Match" was low (it thought you were not doing the exercise) or when the rep went "far below the path". The number went up, nothing showed. A counted rep now ALWAYS gets its check or X. Only a stroke the engine did NOT count can still be hidden (walking, reaching).
2. When Vision lost you for a moment, or you were "out of position" (walking to the phone), `formcheck.tsx` counted the rep but showed nothing. Now: a rep counted while Vision briefly lost you is judged normally; a press while you really are out of position is not judged AND is taken off the number, so the number can never go up without a result.

**Proof (replay of every real log)**: `scripts\test-camera-r17.js`. On all 16 shoulder press logs the number of results is at least the number of reps the engine counted (12-19: 11 counted, 12 results; 11-28: 7 counted, 11 results because the screen also counted stuck presses). Round 16's strict test (`test-rep-results.js`) still passes on all 5 strict logs: one result per rep, nothing while standing still, nothing mid-rep going up, "Go higher" only when the arms are back down (worst lag 199 ms for a cross, 560 ms for a check).

**"Missed reps completely" and "Go higher while still going up"**: I cannot replay today's run (see 0). On the logs I have, the cases that cause these are covered by round 16 and its tests (back-to-back presses, settle dips, drift). The back-to-back case that the engine itself counted as ONE rep is fixed natively in section 5 (needs the next build).

**"Show full body" and the confidence number**

- New Guide line **"Show full body"** (3 words). It is used instead of "Move back" / "Step back further" / "Move phone back" / "Body in view" for any exercise whose camera setup needs the ankles in view (26 of 56: all squats, lunges, push-ups, deadlifts, jumping jack, leg curl ...). The list comes from each exercise's own definition, not a hand list. Shoulder press, curls, rows and the like keep their old lines ("Move back" ...).
- The reason the number never moved in your squat test: during setup the Guide's step cap (35) was calculated and logged ("confidence cap 35") but never applied to the number. Now, while a setup line like "Show full body", "Move back" or "Step back further" is on screen, the number cannot read above 35 (it glides down). It is free again on "Hold still". During the set the same line caps it at 35 too (other camera lines still cap at 55).
- `lib/setupGuide.ts` (`capSetupMeter`, `setupLineIsProblem`), `lib/guideCoach.ts` (`needsFullBody`, `fullBodyFor`), `app/formcheck.tsx`.

**The red uncaught error**: the only one in the 12-19 log is `Uncaught (in promise ...) Calling the 'speak' function has failed` at 16:53:36 (a saved voice that is not installed). Round 16 fixed it (never send a voice the phone does not have; clears the bad saved one). `test-voice-guard.js` passes. It cannot be seen on the phone from here: if it still shows after you merge, send the log lines around it. There is no second `speak` call that can send an unknown voice (checked: only `speak()` and the settings preview, which uses the phone's own list).

## 2. Starting rank retuned

Before: the earlier questions (experience, form guess, training time) were worth up to 11 of 23 points and the real numbers only 12, so a few good answers pushed normal numbers into Silver. Now the questions only nudge (0 to 4 points together), the real strength numbers decide (0 to 12), and Silver needs at least 6 of the 12 strength points AND a total of 10. "Stronger than N% of new lifters" now rises with every rank step (5, 14, 24, 34, 46, 57, 67, 76: PLACEHOLDER numbers, there is no real population data) and always matches the rank shown (tested: 3000 users).

| # | Input | Before (round 16) | After | Stronger than |
|---|---|---|---|---|
| 1 | Your case: Intermediate, 1-2 yrs training, 10 push-ups, 10 pull-ups, 40 squats, no deadlift | Silver I (46%) | **Bronze II** | 14% |
| 2 | Total beginner, everything 0 | Bronze I (12%) | Bronze I | 5% |
| 3 | Skipped the whole strength test, Beginner | Bronze I (12%) | Bronze I | 5% |
| 4 | Beginner, 5 push-ups, 0 pull-ups, 15 squats | Bronze II (22%) | Bronze I | 5% |
| 5 | Beginner, 13 push-ups, 3 pull-ups, 30 squats | Bronze III (30%) | Bronze II | 14% |
| 6 | Some experience, 20 push-ups, 5 pull-ups, 30 squats, deadlift 1x bodyweight | Bronze IV (38%) | Bronze II | 14% |
| 7 | Intermediate, 25 push-ups, 8 pull-ups, 30 squats, deadlift 1.5x bodyweight | Silver II (54%) | Bronze IV | 34% |
| 8 | Intermediate, 40 push-ups, 15 pull-ups, 50 squats, deadlift 1.5x | Silver II (54%) | Silver II | 57% |
| 9 | Advanced, 40 push-ups, 15 pull-ups, 50 squats, deadlift 2x, 5-10 yrs, good form | Silver IV (70%) | Silver IV | 76% |
| 10 | Advanced, only 2 push-ups entered | Bronze I (12%) | Bronze I | 5% |

`scripts\rank-table.js` prints this table (it compares the working file against 251b599). The cut-offs (`RANK_CUTOFFS` in `computeRank`) are placeholders set from reasoning: say if row 7 should already be Silver and I will move one number. If you change a number, the sweep tests tell you what moved.

## 3. Goal weight

- New `resolveGoal()` in `lib/onboardingGoals.ts` is the one place that decides the direction (lose / gain / keep) and the goal weight. His own goal weight is used when it is on the right side of his weight (below for lose, above for gain, and at least 70 lb). If he skipped it, left it equal to his weight, or it points the wrong way, the plan uses a modest default: lose 7% of his weight (5 to 20 lb), gain 5% (4 to 15 lb). Recomp ("keep") holds his weight.
- The plan, the title ("Your goal is to lose 14 lbs by Mar 3"), the date, the "Losing X lbs is a realistic target!" sentence and the Target tile all read it, so the title always has a real number. The only case left with "– lbs" is when he gave no weight at all (there is nothing to base a number on).
- `computeGoalPlan` now also returns `direction`, `goalWeight`, and `goalWeightGuessed`.
- Window A: I did not touch the wheel or the title text; only `planReadyNoNumber` (now true only without a weight), the Target tile condition, and `realisticTargetSentence`. If you want the guessed goal weight to be shown differently (for example greyed "suggested"), `goalWeightGuessed` is there for it.
- Tests: 3000 users: lose goal always below, gain always above, never a zero change, date 1 to 26 weeks, direction word right.

## 4. Phone test plan

`docs\camera-test-checklist.md`: 56 rows (every camera exercise), 7 sessions grouped by equipment and phone spot, pass bar at the top, exact stand and phone-placement text for each row, tick boxes for 3 sets (set 3 in different light or room), and a recommended order (the 5 FIRST TEST exercises and the popular ones first). Generated from the definitions by `.scratch\gen-checklist.js`, which fails if any exercise is missing.

## 5. Native fixes (NOT built, not run: Chat Claude builds)

All in `modules/athlt-camera/ios/ExerciseEngine.swift`. I re-read the whole diff for syntax and types.

1. **Back-to-back presses counted as one.** With the start-position gate a rep only finishes when the elbows are back level with the shoulders. Pressing again at once never gets there, so two presses became one (12-19 at 16:54:40.3 and :40.9). New: after the peak, once the arm number has been above the exit line for 3 frames (arms came back down) and then drops under the enter line again (the next press begins), the first press is counted then (the normal checks, the phantom guard and the quality gates still apply to it), and the next frame starts the new rep. Log line: `[REP-REPRESS]`. New state: `repRecoverFrames`, `repRecoveredAboveExit` (reset at every rep entry).
2. **Arms overhead at the start.** I could not find a bug here. What I found: with the arms overhead the engine logs `[SETTLE] rejected ... not a genuine starting position` and waits. It is right to wait: arms coming down from overhead is not a press, and counting it would give a false rep (an earlier round's report found exactly that case). As soon as the arms are lowered to the rack the engine settles and the next press counts (12-19: "resynced on first real rep attempt", rep #1 counted). So the only change is a clearer log line when the arm number is under the enter line ("arms overhead? lower them to the shoulders and the first press counts"). If you remember a press that did NOT count after an overhead start, tell me when and I will look.
3. **Main metric at 10 per second all the time.** The `[METRIC]` line was written at 3 per second (every 0.33 s) outside reps; it is now every 0.1 s (`lastFrameLogTime` check). Inside a rep `[REP-TRACE]` was already per frame. The log gets about 3x bigger outside reps.

How I checked #1 without a phone: `scripts\sim-repress.js` replays the arm-number stream of each real log through the new rule. On 12-19 it adds 2 counts, and the first is exactly the back-to-back press at 16:54:41.0; the second (16:54:43.6) is inside the jumpy pumping run at 16:54:42.8-47 (the engine counted that run as one rep, there were about 5 presses). On other logs it adds 0 to 4 counts. This is only an approximation (the gate reading is not in the logs, so I could not check "elbows above the shoulders"), so **the real proof is a phone test: 8 presses back to back, expect 8 counts and `[REP-REPRESS]` lines**.

**What I am not sure about (please have Chat Claude read these first):**
- The Swift compiled only in my head. The two risky spots: the new `let rePress = ...` / `if rePress {` block (types: `angle`, `effectiveExitThreshold`, `effectiveEnterThreshold` are Double, `def.exitConfirmFrames` is Int), and `overheadNote` in `logSettleRejection`.
- In the re-press path I set `exitConfirmCount = def.exitConfirmFrames` so the normal "confirm" check passes in that same frame; if you see a rep counted one frame late that is why.
- Wobbles: a dip under the enter line after 3 frames above the exit line now starts a second rep. Real second presses are what that is for; a very big wobble (about 8 degrees below the enter line) would also count. The phantom guard still stops small ones.
- 10 Hz logging doubles the work done per second inside `onDebugLog` (a React Native bridge call). If the camera feels slower, set 0.1 back to 0.2.

## 6. Logic sweeps (3000 pretend users, same ones every run: `scripts\test-logic-sweep.js`)

All pass now. Real bugs found and fixed, in order of importance:

1. **A new user never got a real plan.** Nothing turned the onboarding answers into the plan the app runs. The "Your plan is ready" page is a design; `createPlan()` was never called anywhere, and the profile it needs was never saved, so a new user always got the starter template (and the Profile tab's "apply plan" had nothing to apply). Fixed: `finishOnboarding` now builds the plan from the answers (`lib/planFromAnswers.ts`), except when this sign-in just brought his plan down from the cloud.
2. **Injuries, session length and equipment were ignored.** The injuries question promises "we'll avoid exercises that could aggravate these", the session-length question "we'll build your plan around it", the home/gym equipment questions "we'll build around it". The generator read none of them. Now: injuries remove the exercises that load that body part (Knees, Shoulders, Lower back, Wrists, Neck, Hips: lists in `INJURY_AVOID`, plain coaching judgement, NOT medical advice: please look at the lists), the session length sets how many exercises a session holds (about one exercise per 4 minutes at 3 sets; the 10-exercise cap means 75+ min sessions run about 40 min by my timing model), home equipment and "gym is missing" answers decide what equipment exists.
3. **What comes back after sign out and sign in.** Before: only the plan, the workout history and the streak. NOT restored: the onboarding answers (never even stored on the phone), the weight log, profile details (age, height, units, days, pinned), the name, the place, saved workouts, progress photos (they went up but never came back down). Fixed with `lib/cloudSnapshot.ts`: one blob inside the existing answers row (no database change needed), pushed at sign-up and a few seconds after each weight or profile change, restored on sign-in; photos come down in the background (matched by time, as "front" photos because the cloud does not store the pose). Removing a photo now also removes its cloud copy (or it would come back).
4. **Delete Account left things on the phone.** The list of keys it cleared was missing `formpal_progress_photos` (the photo list), `formpal_saved_workouts`, `formpal_apple_health_choice`, `formpal_camera_tips_seen`, `formpal_last_signin`, the new answers key, and the weekly ring keys. It also never deleted the photo FILES. Now it clears every key that starts with "formpal" and deletes the photo files first. (28 keys found in the source; the test fails if a new one is ever added and not cleared.)

Known limits (not bugs I could fix here):
- Every injury selected at once still gives a workout, but a small one: 1 exercise at home, 2 at a gym.
- The Zustand stores (name, plan) stay as they were in memory until the app is reopened after a restore; the saved data is right.
- Rank after a restore is rebuilt from the workout history and the restored answers; the starting rank itself is computed from answers (restored) so it matches.
- Cloud pieces were tested with a fake phone and a fake cloud blob, not against the real Supabase.

## 7. Crash reporter (Sentry free plan)

- `@sentry/react-native` 7.2.0 installed (the version Expo SDK 54 lists), Expo plugin added to `app.json`. **It has native code, so it goes in the next iOS build.**
- `lib/crashReporter.ts`: does nothing until a Sentry address (DSN) is set, and never in a development build. No name, email, screen picture, device name or typed text is sent (`lib/crashReportConfig.ts`, tested). The root layout is wrapped so a crash in the screens is caught.
- **What you do** (free, about 5 minutes): make a free account at sentry.io (Developer plan: 5,000 errors a month, free), create a project "React Native", copy its DSN, and add it as the GitHub secret `SENTRY_DSN`. The build workflow already passes it in (`EXPO_PUBLIC_SENTRY_DSN`) and has the source-map upload switched off (`SENTRY_DISABLE_AUTO_UPLOAD`), so no Sentry login token is needed. Without the secret the build still works and reporting stays off.
- Cost: nothing on the free plan. Nothing is sent until you add the secret.

## 8. Tests

New: `test-camera-r17.js`, `test-logic-sweep.js`; scripts `rank-table.js`, `sim-repress.js`. Updated for the new rules: `test-movement-match.js` (full-body lines, native checks at low match), `test-setup-guide.js` (the one allowed "show" line), `test-one-result.js`, `test-verdict-flow.js`, `test-confidence-truth.js` (a counted rep far below the path now gets its one result), `test-onboarding-sweep.js` / `test-strength-capture.js` (new ranks, wiring), `test-onboarding-round10.js` (no goal weight: a real number now), `test-camera-tips.js`.

Full suite (141 test files): 135 passed on the first full run; of the 6 that failed, 5 were my own expectations changed on purpose by the new rules (fixed and re-run: all pass) and 1 is a timing flake (`test-onboarding-speed.js`: a 23-24 ms blank on one screen change; it passed on one re-run and failed on the next, it does not touch anything I changed). Type check: 29 errors before and after, none new.

## 9. For you to do / decide

1. Merge `work-b` into your `gym app` folder before the next phone test, and **copy today's `latest.log` so I can replay it** (I could not find it).
2. Native build (Chat Claude): sections 5 and 7. Then test 8 back-to-back presses.
3. Sentry: the secret above.
4. Look at the injury lists (`INJURY_AVOID` in `lib/planFromAnswers.ts`) and the rank cut-offs (`RANK_CUTOFFS` in `app/onboarding.tsx`).
5. Window A (visual): the Target tile now shows the default goal weight when he skipped it; the "suggested" look is theirs to decide. The new "Show full body" line fits the pill (3 words).
6. To delete (I never delete): `.scratch\` and `test-delete.txt`.
