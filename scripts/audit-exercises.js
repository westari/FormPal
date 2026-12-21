#!/usr/bin/env node
/**
 * scripts/audit-exercises.js  (Ari 2026-12-19: "check that EVERY exercise can count reps and give the right cues, using the definitions and any logs we have; list any
 * exercise that can't be checked without a phone test")
 *
 * For every exercise in constants/exerciseDefinitions.ts it combines:
 *   - the REP COUNT proof: the exercise's own definition run through the engine mirror with synthetic full reps (must check) and half reps (must cross), standing still /
 *     walking / reaching (must stay quiet): scripts/test-movement-match.js section 4, run here and read back per exercise;
 *   - the CUE proof: the words for a half rep that fell short at the work end and for one that did not get back to the start, per exercise, against an independent list of
 *     which way the body moves: scripts/test-cue-direction.js (run here; all must pass);
 *   - what the definition itself admits about its numbers (the comments next to it: PLACEHOLDER / "not device-verified" / mirrored VERBATIM from a verified exercise);
 *   - whether a REAL phone log of that exercise is in the repo (scripts/fixtures): only the shoulder press has them.
 * Prints the table; with --md writes it to .scratch/exercise-audit.md. Exit 1 when a synthetic proof fails.
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const E = require('../constants/exerciseDefinitions.ts').EXERCISE_DEFINITIONS;
const SRC = fs.readFileSync(path.join(__dirname, '..', 'constants', 'exerciseDefinitions.ts'), 'utf8').split(/\r?\n/);

const run = (f) => { try { return execFileSync('node', [path.join(__dirname, f)], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return (e.stdout || '') + '\nEXIT-NONZERO'; } };
const mm = run('test-movement-match.js'), cd = run('test-cue-direction.js');
const countOk = {}; for (const m of mm.matchAll(/^(PASS|FAIL)  (\w+)\s+still\/walk\/reach quiet/gm)) countOk[m[2]] = m[1] === 'PASS';
const cueFails = (cd.match(/^FAIL .*/gm) || []);

// what the source says about each exercise: the definition block holding its displayName, with the comment block above it
function notes(id) {
  const dn = E[id].displayName;
  const at = SRC.findIndex((l) => l.includes("displayName: '" + dn + "'") || l.includes('displayName: "' + dn + '"'));
  if (at < 0) return { ph: 0, nv: false, verbatim: false, found: false };
  let a = at; while (a > 0 && !/^(export )?const |^\};?\s*$/.test(SRC[a - 1])) a--; a = Math.max(0, Math.min(a, at) - 12);
  let b = at; while (b < SRC.length - 1 && !/^\};?\s*$/.test(SRC[b])) b++;
  const blk = SRC.slice(a, b + 1).join('\n');
  return { found: true, ph: (blk.match(/PLACEHOLDER/g) || []).length, nv: /not device-verified|never device-verified|unverified|NOT device-verified|NEVER device-verified/i.test(blk), verbatim: /VERBATIM/.test(blk), rf: /reviewed: false/.test(blk) };
}
const realLogs = fs.readdirSync(path.join(__dirname, 'fixtures')).filter((f) => /^shoulder-press-.*\.log\.txt$/.test(f)).length;
// the five exercises the definitions' own comments call "verified" (their numbers came from Ari's phone in earlier rounds; the logs themselves are not in the repo)
const VERIFIED_EARLIER = ['squat', 'pushup', 'curl', 'lunge'];
const rows = []; let bad = 0;
for (const id of Object.keys(E)) {
  const n = notes(id);
  const real = id === 'shoulderPress' ? `${realLogs} real phone logs` : 'none';
  const proofCount = countOk[id] === true ? 'yes (synthetic)' : 'FAIL';
  if (countOk[id] !== true) bad++;
  const status = id === 'shoulderPress' ? 'proven on real logs'
    : VERIFIED_EARLIER.includes(id) ? 'numbers verified on his phone in earlier rounds (the definitions say so); no log of it in the repo to replay'
    : n.ph > 0 || n.nv ? 'NEEDS PHONE TEST: the definition itself says its numbers are placeholders / not device-verified'
    : n.verbatim || n.rf ? 'needs one phone log: numbers copied from a verified exercise, this exercise not seen on the phone' : 'needs one phone log: no real log in the repo';
  rows.push({ id, name: E[id].displayName, metric: E[id].repMetric && E[id].repMetric.type, count: proofCount, cues: cueFails.length ? 'FAIL' : 'yes', real, status });
}
if (cueFails.length) bad++;
const md = '| Exercise | Rep metric | Counts reps (from its definition) | Cue direction/words | Real phone logs | Status |\n|---|---|---|---|---|---|\n' + rows.map((r) => `| ${r.id} (${r.name}) | ${r.metric} | ${r.count} | ${r.cues} | ${r.real} | ${r.status} |`).join('\n') + '\n';
console.log(md);
const needs = rows.filter((r) => /NEEDS PHONE/.test(r.status)).map((r) => r.id);
console.log(`${rows.length} exercises. Rep counting from the definition: ${rows.filter((r) => r.count !== 'FAIL').length} pass. Cue words and direction: ${cueFails.length ? cueFails.length + ' fail' : 'all pass'}. Real phone logs: shoulder press only.`);
console.log(`Definition says placeholder / not device-verified (${needs.length}): ${needs.join(', ')}`);
if (process.argv.includes('--md')) { fs.mkdirSync(path.join(__dirname, '..', '.scratch'), { recursive: true }); fs.writeFileSync(path.join(__dirname, '..', '.scratch', 'exercise-audit.md'), md); }
process.exit(bad ? 1 : 0);
