# Window A report (round 14, 2026-12-16)

Branch work-a. I ran git fetch and merged origin/overnight-build first.

## 1. Calendar still opens about half a second late: changed what the phone has to draw (NEEDS YOUR PHONE)

**What the `[CAL]` lines say:** 8 opens in your log, tap to first animation frame **43 to 93 ms**. Split up:
- the page tells the app: 29-82 ms (the bridge between the page and the app)
- the app starts the animation: **0-1 ms**
- to the next frame: 7-14 ms

So the app side is not where the half second goes. The animation is started 50-90 ms after your tap. What is left is the phone's own drawing of the first frames, and two things in the code made that heavy:

1. **It waited off-screen.** When closed, the card was parked 3000 pt above the screen. iOS drops a view that is that far off-screen, so the native Liquid Glass had to be built again on the first frame of every open. Now it waits ON screen at the arrow, scaled to a dot a thousandth of its size. You can't see it or touch it, but the glass stays alive. The first frame is just a scale change.
2. **A big blurred shadow was on the moving card.** The `0 18px 34px` shadow was redrawn on every frame of the grow. It is now its own still layer under the glass, drawn once and kept as a picture (`shouldRasterizeIOS`). The card only scales it.

I can't measure native frames here, so this is a fix for what the log points at, not a measured result. If it's still late, send me the new `[CAL] open:` lines. If `tap->message` is the big number (over about 150 ms), the delay is between the page and the app. If it's small, the phone's drawing is still the cost.

Tested: `test-calendar-drop.js` (waits as a dot, shadow is its own still layer, the grow still works) and `test-glass-same.js`.

## 2. Muscle maps: metal gradients on every rank colour: DONE
- Every rank colour is now a polished-metal gradient (a bright edge, the tier colour, a dark band, the colour again, a soft highlight on the far edge). Bronze, Silver, Gold, Platinum, Diamond, Master and Champion each have their own. Picture: `reports/metal-maps.png`.
- One drawing function feeds the Progress map and the after-workout map pictures, so both got it. Muscles without a rank stay the plain light grey.
- **Create Workout:** that map has no rank colours (it shows the group you picked in black), so there was nothing to put a gradient on. I left its look alone. If you want the picked group in a metal shade, tell me which.
- Tested: new `test-metal-map.js` (all 7 tiers, real gradients not one colour, Silver and Bronze really sweep light to dark, painted in a real browser), plus the muscle-rank tests.

## 3. Workout camera screen: calmer version: DONE
**Before / after picture: `reports/camera-before-after.png`** (left: before, middle: after, right: after with "more" tapped). It is the screen's own HUD code drawn on a 393 x 852 iPhone over a stand-in camera picture. The glass is imitated and the font is the browser's, so the shapes and sizes are the real ones but the material isn't.

Rule I used: what you need mid-set stays big and clear (the rep count, the Guide line, the Coach's check / X, Finish). Everything else gets smaller, quieter, or goes one tap away. No feature was removed.

| Change | Why |
|---|---|
| **Sound, flash and flip fold into ONE round "more" button while the set is running.** One tap opens the same three buttons; it closes by itself after 5 s, or with the X. While you're setting up, all three stay out in the open, as before. | Mid-set you almost never need them, but they were three always-on glass circles in the top corner. Now: back and one button. |
| **Set bars thinner: 18 pt to 10 pt**, and upcoming sets a bit dimmer | They are progress you glance at, not something to read. |
| **Timer pill smaller (91 x 31 to 78 x 26)**, smaller text, a little transparent | Same: a glance item. It moved up under the bars. |
| **Corner brackets thinner and fainter once the set is running** (arms 42 to 34 pt, 3 to 2 pt, 55 % white). Full strength while setting up. | They are for framing. Mid-set they were the loudest lines on screen. |
| **Confidence number and bar under the Guide quieter** (15 to 13 pt, fainter, bar 7 to 4 pt, smaller info icon). The Guide line itself is unchanged (17 pt). | The Guide line is what tells you what to do; the % is a detail. |
| **The frame starts 30 pt higher** (the bars and timer take less room) | More of the picture of you, less chrome. |
| **Rep count unchanged at 92 pt**, with a soft shadow so it reads on any picture | It's the one number you look at every rep. |
| Finish pill, the Guide, the check / X and the demo strip: unchanged | You need them. |

Tested:
- `test-camera-calm.js`: draws before and after, measures them (buttons 4 to 2, bars 18 to 10, timer, % size 15 to 13, count unchanged, setup unchanged).
- `test-camera-topbar.js`: the real top bar run in the simulator. Mid-set it is back + "more"; one tap shows sound / flash / flip; each still calls its own action; the three are back when the set ends.
- `test-camera-hud-layout.js` (six phone sizes, nothing overlaps) was updated for the new sizes and passes.
- NEEDS YOUR PHONE: how it feels over a real camera picture with real glass.

## 4. Onboarding: DONE
- **Main goal:** the answer is now **"Lose fat & build muscle"**. The app's goal logic matched the old text by its start. "Lose fat & build muscle" also starts with "Lose fat", so I made every check treat it as recomp first. Without that it would have been planned as plain weight loss.
- **Goal icons:** found them. Where I looked:
  - `C:\Users\arize\gym app\assets\icons\` (**found**: `uparrow.webp`, `downarrow.webp`, `recomp.webp`)
  - `C:\Users\arize\Downloads\` (**found**, identical files)
  - this repo's `assets\icons\` (not there yet)
  
  I copied them in (the originals are untouched) and made 96 x 96 copies for speed. Gain weight = up arrow, Lose weight = down arrow, Lose fat & build muscle = recomp.
- **Meet Cue** (your screenshot):
  - The title, text and Continue are back at normal size (the page is no longer zoomed out). Only the phone picture gives up the height it needs: 268 x 480 on a 793-tall screen, smaller on short phones.
  - The Cue animation wasn't playing because the page's typing demo runs on its own timers, and the page is loaded early and hidden, so it had finished before you saw it. It now waits and starts the moment the page is shown. I made a one-line change to the start of `meetcue.html` for this.
  - Pictures: `reports/meetcue-after.png`.
- **Plan ready heading:** it keeps "Your goal is to lose fat and build muscle", set as a small lead-in line, the goal big and blue on two balanced lines, and "starting today." quiet underneath. Picture: `reports/plan-heading-after.png`.
- **Plan ready "Your info":** four tiles (Goal, Trains at, Days / week, Experience). Session is gone. Every tile has a pencil that opens a clean picker (goal: the 3 answers; trains at: Home / Gym / Mix of both; days: 1-6 days; experience: the 4 levels), and the tile updates right away.
- **Save Your Progress:** plain white. Real logo and buttons kept. Apple is a black button with white text and the Email button is light grey, because white-on-white would be invisible. The e-mail form is light too.
- Tested: `test-onboarding-r13.js` (all of the above, including the real Meet Cue demo playing), `test-save-progress.js`, `test-round11.js`, and the older onboarding tests.

## Checks
- Full suite: 128 test files, 126 pass. The two that fail are old and not from this round: `test-rep-feedback-injection.js` (needs a scratch file that is gone) and `test-workout-preview.js` (needs a screenshot file that is not on disk). The suite also caught a real bug I fixed: the muscle-ranks page greyed out untrained muscles only if they had a plain colour, so gradient-filled ones would have stayed lit. TypeScript: no new errors (the ones left in `formcheck.tsx` and `onboarding.tsx` were already there before).

## For your phone
1. Calendar: tap the date. Send me the `[CAL] open:` lines.
2. Progress map: every rank colour looks like metal.
3. Do a workout: the top corner is back + one "more" button; tap it for sound / flash / flip. Compare how calm it feels.
4. Onboarding: main goal icons and wording, Meet Cue (size and the demo playing), plan heading, the four tiles with pencils, Save Your Progress white.

## Questions / notes
- Create Workout's map has no rank colours (see 2). Want the picked group in a metal shade?
- On the camera screen I didn't touch the demo strip at the bottom: it's a web page with its own design. Say if you want it quieter too.

## Blocked / for you to delete
- `rm scripts/measure-preview-open.js` (an empty stub from round 11; the hook blocks rm).
- `components/onboarding/GymBackground.tsx`, `SpaceBackground.tsx` and `RankRevealScreen.tsx` are not used by the app.
