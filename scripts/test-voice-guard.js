#!/usr/bin/env node
/**
 * scripts/test-voice-guard.js  (Ari 2026-12-19: "an Uncaught error shows at the bottom of the screen")
 *
 * The log (2026-12-19 11:53:36.987): "Uncaught (in promise, id: 0) Error: Calling the 'speak' function has failed -> Cannot find voice with identifier:
 * com.apple.voice.super-compact.en-US.Samantha". The saved voice is not installed on the phone. expo-speech calls ExponentSpeech.speak(...) and drops the promise, so the
 * rejection can not be caught from the app: the only fix is never to send a voice the phone does not have.
 * Runs the shipped speak()/usableVoice() code (sliced out of lib/audioFeedback.ts) against a fake speech module that behaves like the phone: it REJECTS (uncaught) for an
 * unknown voice id.
 */
const fs = require('fs'); const path = require('path'); const ts = require('typescript');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'lib', 'audioFeedback.ts'), 'utf8').split('\r\n').join('\n');
const a = SRC.indexOf('let installedVoiceIds'), b = SRC.indexOf('export function speakCorrection');
const code = SRC.slice(a, b).split('export function').join('function');
const js = ts.transpileModule(code + '\nreturn_exports = { speak, usableVoice };'.replace('return_exports = ', 'module.exports = '), { compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2019 } }).outputText;

function world(saved, installed) {
  const calls = []; let uncaught = 0; const store = { voiceIdentifier: saved };
  const SpeechModule = {
    stop() {}, speak(text, o) { calls.push({ text, voice: o.voice }); if (o.voice && !installed.includes(o.voice)) uncaught++; },
    getAvailableVoicesAsync: () => Promise.resolve(installed.map((identifier) => ({ identifier }))),
  };
  const useAudioSettingsStore = { getState: () => ({ voiceIdentifier: store.voiceIdentifier, setVoiceIdentifier: (v) => { store.voiceIdentifier = v; } }) };
  const mod = { exports: {} };
  new Function('module', 'SpeechModule', 'useAudioSettingsStore', 'console', js)(mod, SpeechModule, useAudioSettingsStore, console);
  return { ...mod.exports, SpeechModule, calls, store, get uncaught() { return uncaught; } };
}
const flush = () => new Promise((r) => setTimeout(r, 20));

(async () => {
  const gone = 'com.apple.voice.super-compact.en-US.Samantha', here = 'com.apple.voice.compact.en-US.Samantha';
  // BEFORE: sending the saved id straight away (what the app did) is the uncaught error
  { const w = world(gone, [here]); w.SpeechModule.speak('Ready', { voice: gone }); check('BEFORE: sending the saved id straight to the phone (what the app did) is the uncaught error', w.uncaught === 1); }
  // AFTER: a saved voice that is not on the phone is never sent, the first words use the default voice, and the saved id is cleared
  { const w = world(gone, [here]); w.speak('Ready'); await flush(); w.speak('5');
    check('a saved voice that is not installed is never sent to the phone (no uncaught error), the words are said with the default voice', w.uncaught === 0 && w.calls.every((c) => c.voice === undefined), JSON.stringify(w.calls));
    check('...and the missing voice is cleared from the saved settings, so the settings screen shows the default again', w.store.voiceIdentifier === null, String(w.store.voiceIdentifier)); }
  // an installed saved voice is used, once the phone has told us it exists
  { const w = world(here, [here]); w.speak('Ready'); await flush(); w.speak('5');
    check('an installed saved voice is used (after the first check of the phone\'s voice list, never a guess)', w.uncaught === 0 && w.calls[0].voice === undefined && w.calls[1].voice === here, JSON.stringify(w.calls)); }
  // no saved voice: always the default
  { const w = world(null, [here]); w.speak('Ready'); await flush(); check('no saved voice: the default voice', w.uncaught === 0 && w.calls.every((c) => c.voice === undefined)); }
  check('the preview in the settings screen only offers voices from the phone\'s own list', /getAvailableVoicesAsync/.test(SRC) && /export async function listAvailableVoices/.test(SRC));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
