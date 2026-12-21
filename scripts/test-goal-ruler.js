#!/usr/bin/env node
/**
 * scripts/test-goal-ruler.js (2026-12-19: "Goal weight wheel: if he chose LOSE weight, he can't pick a goal above his current weight (stop the wheel there and show a small cross hint). If he chose GAIN, he can't pick a goal below it.")
 * The real goal-weight ruler (WeightRulerSlider in app/onboarding.tsx) in the React Native simulator, dragged with the real pan code, with the same min / max the question gives it
 * (lose: max = current weight, gain: min = current weight). The drag is in pixels (TICK_GAP per pound), dragging LEFT raises the number.
 */
const React = require('react'); const S = require('./lib/rn-sim.js');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
S.install();
const { WeightRulerSlider } = require('../app/onboarding.tsx');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'onboarding.tsx'), 'utf8');
const TICK_GAP = +/const TICK_GAP\s*=\s*(\d+)/.exec(src)[1];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(kind, weight, goal, dragLb) {
  S.SIM.pans = []; const vals = [];
  const r = S.makeRenderer();
  const props = { value: goal, onChange: (v) => vals.push(v) };
  if (kind === 'lose') props.max = weight; else props.min = weight;
  r.render(React.createElement(WeightRulerSlider, props)); await sleep(40);
  const cfg = S.SIM.pans[S.SIM.pans.length - 1];
  cfg.onPanResponderGrant();
  const hint = () => { const h = S.find(r.container, (n) => n.props && n.props.testID === 'ruler-limit-hint')[0]; return { op: S.flat(h.props.style).opacity, text: S.textOf(h) }; };
  cfg.onPanResponderMove(null, { dx: -dragLb * TICK_GAP }); await sleep(40);
  const out = { last: vals[vals.length - 1], hint: hint() };
  cfg.onPanResponderRelease(null, { dx: -dragLb * TICK_GAP }); await sleep(20);
  out.released = vals[vals.length - 1];
  r.render(null); return out;
}
(async () => {
  let o = await run('lose', 180, 180, 15);
  check('LOSE (current 180): dragging up past 180 stops AT 180 and shows the red cross hint "Can\'t go above your current weight"', o.last === 180 && o.released === 180 && o.hint.op === 1 && /above/.test(o.hint.text) && /✕/.test(o.hint.text), JSON.stringify(o));
  o = await run('lose', 180, 180, -12);
  check('LOSE: dragging DOWN to 168 is allowed (no hint)', o.last === 168 && o.hint.op === 0, JSON.stringify(o));
  o = await run('gain', 150, 150, -20);
  check('GAIN (current 150): dragging down below 150 stops AT 150 and shows the hint "Can\'t go below your current weight"', o.last === 150 && o.released === 150 && o.hint.op === 1 && /below/.test(o.hint.text), JSON.stringify(o));
  o = await run('gain', 150, 150, 9);
  check('GAIN: dragging UP to 159 is allowed (no hint)', o.last === 159 && o.hint.op === 0, JSON.stringify(o));
  check('the question gives the ruler exactly those limits: lose = max the current weight, gain = min the current weight (recomp has no goal weight step at all)', /min=\{st\.id === 'goalWeight' && typeof answers\.mainGoal === 'string' && answers\.mainGoal\.startsWith\('Build muscle'\) \? answers\.weight : undefined\}/.test(src) && /max=\{st\.id === 'goalWeight' && typeof answers\.mainGoal === 'string' && isLoseGoal\(answers\.mainGoal\) \? answers\.weight : undefined\}/.test(src) && /id: 'goalWeight'[\s\S]{0,400}showIf: a => !isRecompGoal\(a\.mainGoal\)/.test(src));
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
