#!/usr/bin/env node
/**
 * scripts/test-feedback-race.js  (Ari 2026-12-16: "when a check or cross is still showing and he starts the next rep, that next rep gets nothing")
 *
 * The result badge (components/RepFeedback.tsx) calls onComplete when ITS animation ends, and app/formcheck.tsx answered with setFeedback(null). If the next rep's
 * result had been set a moment before the old badge's animation finished (reps come every 1.2-2 s, and a badge lives about 1.5-2 s), the old badge's end cleared the
 * NEW result before it was drawn: the next rep got nothing on screen, with a normal [COACH] line in the log. Now onComplete clears only ITS OWN result.
 * This replays that exact sequence with React's own state rules (a functional update sees the latest state).
 */
const fs = require('fs'); const path = require('path');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };
const fc = fs.readFileSync(path.join(__dirname, '..', 'app', 'formcheck.tsx'), 'utf8');

// a tiny model of useState: setFeedback(value | fn)
function model() { let state = null; return { get: () => state, set: (v) => { state = typeof v === 'function' ? v(state) : v; } }; }
// BEFORE: onComplete = () => setFeedback(null)
{
  const m = model();
  m.set({ seq: 1, good: true });                 // result 1 shown
  const onComplete1 = () => m.set(null);          // its badge's end
  m.set({ seq: 2, good: false });                 // result 2 arrives just before badge 1 ends (React has not run its effect yet)
  onComplete1();                                  // badge 1's animation ends
  check('BEFORE: the old badge ending cleared the NEW result (the next rep showed nothing)', m.get() === null);
}
// AFTER: onComplete clears only its own result
{
  const m = model();
  m.set({ seq: 1, good: true });
  const mine1 = 1; const onComplete1 = () => m.set((f) => (f && f.seq === mine1 ? null : f));
  m.set({ seq: 2, good: false });
  onComplete1();
  check('AFTER: the old badge ending leaves the new result alone', m.get() && m.get().seq === 2);
  const mine2 = 2; const onComplete2 = () => m.set((f) => (f && f.seq === mine2 ? null : f));
  onComplete2();
  check('...and the new result still clears itself when its own badge ends', m.get() === null);
}
check('app/formcheck.tsx uses it: onComplete={() => { const mine = feedback.seq; setFeedback((f) => (f && f.seq === mine ? null : f)); }}', fc.includes('const mine = feedback.seq; setFeedback((f) => (f && f.seq === mine ? null : f));') && !fc.includes('onComplete={() => setFeedback(null)}'));
check('every engine half-rep cross is a NEW stroke for the Coach (the "one verdict per 0.35 s" rule never hides the cross of the next rep)', fc.includes("pc.onPath && !!lines && backAtStart(val, lines), true); }"));
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
