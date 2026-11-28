# Window A report (onboarding round, 2026-11-28)

Branch work-a. I ran git fetch and merged origin/overnight-build first. I did not touch the main-goal icons or the Save Your Progress design (Ari is making those).

## 1. Speed: FIXED at the root

### What was actually wrong
1. **Pages were thrown away and rebuilt.**
   - Every kind of screen (a question, a design page, the rank wheel...) was drawn by its own separate piece of the screen.
   - The old "load it early" pool sat in a different spot in each of those pieces. So every time the screen type changed, React threw the pre-loaded pages away and built them again from nothing.
   - Measured on one pass through the flow: "You're in good hands" was built **9 times**. "You're not alone" and "Time to set your starting point" were built **6 times** each.
   - Each rebuild is a blank screen while a 150-400 KB page loads.
2. **Most design pages were never loaded early at all.** Meet Cue, form confidence, plan comparison, goal pace, realistic target, thank you, the rank reveal and "building your plan" were all built only when you tapped into them.
3. **Nothing under the screens.** The onboarding had no background of its own. While a page was missing, you saw the app's dark navigator background (the black screens) or the page's empty white box (the white screens).
4. **A page was shown before it was drawn.** "Ready" meant "the page has some elements", not "fonts in, pictures decoded, final size set". That caused the icons coming in late, the zoom glitches and text changing after it appeared.
5. **Huge icons.** Home / Gym / Mix were 1024 x 1024 pictures (114-171 KB each) shown at 28 px. Decoding them is what made them 5 s late.
6. **Design page straight to design page reused one web view.** The old page stayed up while the new one loaded inside it. That is the "glitch" (for example "See my plan", glitch 2 s).

### What I changed
- **One "deck" holds every design page of the whole flow, always in the same place.**
  - A page starts loading about 4 screens before you reach it, hidden.
  - It reports when it is fully drawn.
  - It appears the instant it becomes the current screen.
  - Pages more than one step behind you are let go, so memory stays low.
  - Pages are started one at a time, not all at once.
- **A page loaded early is frozen until shown.** Its clock and all its animations are paused, so "building your plan" starts at 0 %, the rank reveal reel spins and the plan comparison chart draws when you actually see them, not while hidden.
- **A hidden page can never move the flow.** If it sends "continue" or "back", that is ignored.
- **If a page somehow isn't drawn yet, the page you were on stays on screen until it is.** You never get an empty screen.
- **"Drawn" now really means drawn:** final size set, tidied, fonts loaded, every picture decoded, two frames painted.
- **White under everything, always.** The black navigator background can never show again.
- **Every icon is pre-loaded at the exact size it's shown, from the first screen:**
  - all answer icons
  - Home / Gym / Mix
  - the 7 rank shields at the wheel's sizes
  - the FormPal logo on Save Your Progress
- **Home / Gym / Mix use new 96 x 96 copies** (8-10 KB), made from your originals. The originals are still in the folder.
- **The plan page is built once** (it used to load the plain file, then load again with your text).
- The after-purchase pages (gift offer, welcome, how it works, camera, ready to train) only start loading once you're on the paywall, so they don't slow down "building your plan".

### Before / after table (tap to fully on screen)
How this was measured:
- The REAL onboarding screen is run from the tap on Welcome to past the plan page, by a new React Native simulator (`scripts/lib/rn-sim.js`, test `scripts/test-onboarding-speed.js`).
- It is run on the last commit's code (before) and the new code (after). It waits 1 s on each screen like a quick person, then presses the real buttons.
- Each design page takes as long to load as it really does: measured in Chromium with the CPU slowed 4x (`scripts/measure-onb-pages.js`, 245-534 ms per page), plus 300 ms for the phone to create the web view.
- "Blank" = the longest time with nothing on screen (the black/white screens).
- Question-to-question rows are about 78 ms in both columns. That is the normal question fade, unchanged.

| Tap (where you were) | Next screen | BEFORE: on screen / blank | AFTER: on screen / blank |
|---|---|---|---|
| "Have you tried other workout apps?" | With FormPal vs without | 786 ms / 725 ms | 77 ms / 16 ms |
| "What's your goal weight?" | How fast (goal pace) | 746 ms / 684 ms | 78 ms / 16 ms |
| Goal pace | Realistic target | 664 ms / 602 ms | 77 ms / 16 ms |
| "What would you like to accomplish?" | You're in good hands | 640 ms / 579 ms | 77 ms / 16 ms |
| "Any injuries?" | Meet Cue | 831 ms / 767 ms | 80 ms / 16 ms |
| Meet Cue, Continue | How confident (form) | 718 ms / 655 ms | 79 ms / 16 ms |
| How confident | You're not alone | 669 ms / 607 ms | 78 ms / 16 ms |
| "What time of day?" (after the 1.9 s "Reviewing" bar) | Time to set your starting point | 718 ms / 637 ms | 50 ms / 0 ms |
| Starting point | FormPal has ranks (native) | 47 ms / 15 ms | 47 ms / 16 ms |
| Rank wheel | Let's set your rank | 47 ms / 16 ms | 16 ms / 0 ms |
| Let's set your rank (after the 1.9 s bar) | Rank reveal | 728 ms / 686 ms | 18 ms / 0 ms |
| Rank reveal ("See my plan") | Thank you for trusting us | 636 ms / 604 ms | 15 ms / 0 ms |
| Connect Apple Health | Ready to build | 593 ms / 561 ms | 16 ms / 0 ms |
| Ready to build | Building your plan | 702 ms / 670 ms | 15 ms / 0 ms |
| Building your plan | Plan ready | 46 ms / 16 ms | 15 ms / 0 ms |
| Plan ready | Save your progress (native) | 46 ms / 0 ms | 48 ms / 16 ms |

Pages built on one pass:
- **Before:** good hands 9x, not alone 6x, starting point 6x, ready to build 2x, plan ready 2x.
- **After:** every page exactly once.

Target was under 150 ms for every screen: every design page is now 15-80 ms after the tap, and nothing is ever blank for more than one frame (16 ms).

**Important, honest note:** on your phone the "before" waits were much longer (1-10 s) than this table, because a development build fetches every page and icon over Wi-Fi from the dev server on your PC. That's why Meet Cue and the rank icons took 10 s. The fix is the same either way: everything is now fetched and drawn well before you reach it. A real (non-dev) build loads from the phone itself and is faster still.

**Proof for the phone:** every design page now logs one line when it appears, for example:
- `[ONB-SPEED] state:thankYou: on screen 17ms after the switch (was already loaded and drawn)`.

Each of these lines should say "was already loaded and drawn" and show a small number (under ~50 ms). There's also `[ONB-SPEED] deck: N page(s) loaded: ...`, which shows what is pre-loaded at any moment.

## 2. Transitions: FIXED
- **No black or white fades:** there's white under everything now, and a page is never shown before it is drawn.
- **Every design page that is a question step** (plan comparison, goal pace, realistic target, good hands, Meet Cue, form confidence, not alone) **now moves with the same fade + slide as the normal questions.** It uses the exact same animation.
- The other pages (starting point, rank pages, thank you, ready to build, building your plan...) appear at once.

## 3. Wording: DONE
- **Main goal:** "Tone up · Lose fat & build muscle" is now **"Tone up · Recomp"**. The "Tone up" start is kept, because the app's goal logic reads it.
- **"How long per session" grey text:** "How long do you want each workout to be? We'll build your plan around it."
- **Rank reveal button:** "See my plan" (was "See my route").
- **"Thank you for trusting us":** the line under it now says "Connect Apple Health so FormPal can track your weight and workouts."

## 4. Meet Cue: FIXED
- The page is zoomed out (88 % at most, smaller on short phones), so the phone picture is smaller. Continue is fully on screen with room below it, and there is no scrolling.
- Tested on a 390 x 844 phone and on a small 667-tall phone. Screenshot: `.scratch/r13-meetcue.png`.

## 5. Plan ready "Your info": DONE
- **It now shows five tiles:**
  - **GOAL:** Build muscle / Lose fat / Recomp
  - **TRAINS AT:** Home / Gym / Mix of both
  - **DAYS / WEEK**
  - **EXPERIENCE**
  - **SESSION:** a full-width tile under the four
- No height, age or weight. Anything skipped shows "–".
- The goal and experience pencils open the app's picker. The other three have no pencil.
- After a change, the tile updates right away.
- Screenshot: `.scratch/r13-plan-info.png`.

## Tests
- **New:**
  - `test-onboarding-speed.js`: the whole flow, before and after.
  - `test-onboarding-r13.js`: Your info, wording, Meet Cue fit, the frozen hidden pages, "drawn" means drawn, no black, the shared transition, the icons.
  - `measure-onb-pages.js`: the real per-page load times.
  - `scripts/lib/rn-sim.js`: the simulator.
- **Updated to this round's changes:**
  - `test-onboarding-round10.js`: Your info is goal/where/days/experience/session now.
  - `test-onboarding-r8.js`: ready-to-build is loaded early by the deck.
  - `test-onboarding-smooth.js`: the plan page is built once.
- Full suite: 122 test files, 121 pass. The one failure is the old `test-rep-feedback-injection.js`, which needs a scratch file that no longer exists (not related to this round). TypeScript: no new errors (the one error left in onboarding.tsx, the `opaque` prop on the web view, was already there before this round).

## For your phone (one pass, start to finish)
1. Go through the whole onboarding. No page should show black or white first. Pages should appear instantly, including Meet Cue, form confidence, starting point, the rank reveal, thank you, ready to build, building your plan and plan ready.
2. Where do you train: the Home / Gym / Mix icons are there at once. Time of day: the icons are there at once. FormPal has ranks: the shields are there at once.
3. Design question pages slide in like the other questions.
4. Check the wording: Recomp, session length line, "See my plan", Apple Health line.
5. Meet Cue: Continue fully visible, nothing to scroll.
6. Plan ready: Your info shows goal, where, days, experience, session.
7. Send me the `[ONB-SPEED]` lines from logs/latest.log.

## Questions / notes for you
- **Age and height:** you said onboarding never asks height and age, but the question list still has "How old are you?" and "How tall are you?" (I went through both in the test). I only removed them from Plan ready, as asked. Tell me if those two questions should go too.
- A development build will always be slower than the real app, because pages and icons come from your PC over Wi-Fi. If anything still looks slow, check the `[ONB-SPEED]` line: "was already loaded and drawn" means the page itself was ready.
