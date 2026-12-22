#!/usr/bin/env node
// Replays the arm-number stream ([REP-TRACE] 10 Hz inside a rep, [METRIC] outside) of each real shoulder press log through the NEW native "next press began" rule
// (ExerciseEngine.swift, 2026-12-21) to check it counts back-to-back presses and nothing extra. The start-position gate is not in the logs, so the rule is checked
// only inside a rep the engine had not finished (no engine [REP] yet).
const fs = require('fs'), path = require('path');
const ENTER = 50, EXIT = 58, CONFIRM = 3;
const out = [];
for (const f of fs.readdirSync(path.join(__dirname, 'fixtures')).filter((x) => /^shoulder-press-2026-1[12].*\.log\.txt$/.test(x)).sort()) {
  const lines = fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8').split(/\r?\n/);
  const pts = []; const reps = [];
  for (const l of lines) {
    const t = /^(\d\d):(\d\d):(\d\d\.\d+)/.exec(l); if (!t) continue; const ms = ((+t[1] * 60 + +t[2]) * 60 + +t[3]) * 1000;
    const m = /\[(?:REP-TRACE|METRIC)\] shoulderPress.*?(?:angle|value)=([-\d.]+)/.exec(l); if (m) pts.push([ms, parseFloat(m[1])]);
    if (/\[REP #\d+\]/.test(l)) reps.push(ms);
  }
  let inRep = false, rec = 0, recovered = false, extra = 0, presses = 0; const log = [];
  let ri = 0;
  for (const [ms, v] of pts) {
    while (ri < reps.length && reps[ri] <= ms) { if (inRep) { inRep = false; rec = 0; recovered = false; } ri++; }
    if (!inRep) { if (v < ENTER) { inRep = true; rec = 0; recovered = false; presses++; } continue; }
    if (v > EXIT) { rec++; if (rec >= CONFIRM) recovered = true; } else if (!recovered) rec = 0;
    if (recovered && v < ENTER) { extra++; log.push((ms / 1000).toFixed(1)); recovered = false; rec = 0; presses++; }
  }
  out.push(f.replace('shoulder-press-', '').replace('.log.txt', '').padEnd(12) + ' engine counted ' + reps.length + ' | entries seen ' + presses + ' | extra counts the new rule adds: ' + extra + ' ' + log.join(' '));
}
console.log(out.join('\n'));
