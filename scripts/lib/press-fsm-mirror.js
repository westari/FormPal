/**
 * scripts/lib/press-fsm-mirror.js
 *
 * A mirror of the native rep state machine (modules/athlt-camera/ios/ExerciseEngine.swift runStateMachine) for the shoulder presses, so a real device log can be
 * replayed with different START-POSITION GATE / CONFIRM FRAME settings. What it copies:
 *   - a rep is ENTERED when the arm number goes under the enter line (50);
 *   - it is COMPLETED when the start-position gate says the arms are back: the elbow went above the shoulder at some point (peak gate <= peakMax) AND is now back at
 *     the shoulder (gate >= startMin), held for exitConfirmFrames frames;
 *   - minRepInterval, and the phantom guards (movement past the enter line, minimum swing): a rep that fails them is "rejected", not counted.
 * What it cannot see: the gate number itself (the shoulder-to-elbow height) is not in the log for every frame. It is worked out from the arm number: the upper arm's
 * angle from straight up/down is m, so the elbow sits L * cos(m) above or below the shoulder. L = 0.23 fits every gate value the engine printed in the
 * 2026-11-27/28 logs (REP-GATE / REP-WAIT lines: 0.015 at 86.6, 0.022 at 84.8, 0.045 at 79.5, 0.052 at 77.2, -0.073 at 71.0, -0.094 at 63.7, -0.099 at 60.1).
 * Which side (above or below the shoulder) is known from the motion: the number is largest (about 90) when the upper arm is level, so every time it reaches a top
 * of 85 or more and turns back down by 1.5, the elbow has passed the shoulder's height and the side flips (overhead -> below on the way down; below -> above on
 * the way up into the next press). A rep starts overhead (the number is under 50 there), so the elbow starts ABOVE.
 * Frames: the log has the arm number about 10 times a second while a rep is in progress ([REP-TRACE], the engine's own rate) and 2.5 times a second otherwise.
 */
const L_ARM = 0.23;

function createPressFsm(cfg) {
  const c = Object.assign({ enter: 50, startMin: 0.015, peakMax: 0, confirm: 3, minRepInterval: 0.5, top: 84, rom: 55, phantomFrac: 0.18 }, cfg || {});
  let state = 'up', min = 999, gateMin = 999, confirm = 0, lastRep = -1e12, localMax = -1, side = -1, topVal = c.top, enterT = 0;
  const out = [];
  return {
    frame(t, m) {
      if (state === 'up') {
        topVal = Math.max(topVal, m);
        if (m < c.enter) { state = 'down'; min = m; gateMin = 999; confirm = 0; localMax = m; side = -1; enterT = t; }
        else return;
      }
      // in a rep
      if (m < min) min = m;
      // which side of the shoulder the elbow is on: ABOVE from the lockout until the arm has come down past level (the number reaches 88 or more, or tops out at
      // 82+ and turns back down by 2); BELOW from then on, until the next press takes it back up past level (the number tops out at 89+, the level, and turns down, or falls under 70)
      if (side < 0) {
        if (m > localMax) localMax = m;
        if (m >= 88 || (localMax >= 82 && m <= localMax - 2)) { side = 1; localMax = m; }
      } else {
        if (m > localMax) localMax = m;
        if ((localMax >= 89 && m <= localMax - 1.5) || m < 70) { side = -1; localMax = m; }   // up past level again: the next press
      }
      const gap = side * L_ARM * Math.cos(m * Math.PI / 180);
      if (gap < gateMin) gateMin = gap;
      if (!(gateMin <= c.peakMax && gap >= c.startMin)) { confirm = 0; return; }
      confirm++;
      if (confirm < c.confirm) return;
      confirm = 0;
      if ((t - lastRep) / 1000 < c.minRepInterval) { state = 'up'; return; }
      const movement = topVal - min, required = Math.max(Math.abs(topVal - c.rom) * c.phantomFrac, 0.01);
      const pastEntry = c.enter - min, requiredPastEntry = Math.max(Math.abs(c.enter - c.rom) * c.phantomFrac, 0.01);
      const minSwing = Math.abs(c.top - c.rom) * Math.max(c.phantomFrac, 0.3);
      state = 'up';
      if (!(movement >= required && pastEntry >= requiredPastEntry && movement >= minSwing)) { out.push({ t, kind: 'rejected', bottom: min, enterT }); return; }
      lastRep = t;
      out.push({ t, kind: 'rep', bottom: min, enterT, value: m });
      topVal = m;
    },
    reps() { return out; },
    state() { return state; },
  };
}

/** The arm-number frames of a log: [REP-TRACE] (the engine's own frames, in a rep) and [METRIC]; same-time duplicates dropped. */
function framesFromEvents(events) {
  const fr = [];
  for (const e of events) {
    const m = /^\[REP-TRACE\][^\n]*?angle=([-\d.]+)/.exec(e.line) || /^\[METRIC\][^\n]*? value=([-\d.]+)/.exec(e.line);
    if (!m) continue;
    const v = +m[1];
    if (fr.length && Math.abs(fr[fr.length - 1].t - e.t) < 3 && Math.abs(fr[fr.length - 1].v - v) < 1e-6) continue;
    fr.push({ t: e.t, v });
  }
  return fr;
}

function runPress(events, cfg) {
  const f = createPressFsm(cfg);
  for (const x of framesFromEvents(events)) f.frame(x.t, x.v);
  return f.reps();
}

module.exports = { createPressFsm, framesFromEvents, runPress, L_ARM };
