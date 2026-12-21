#!/usr/bin/env node
/**
 * scripts/measure-preview-open.js  (round 11, item 6: MEASURE the Edit sheet on the workout preview, do not guess)
 * Runs the REAL app/workout/index.tsx (transpiled from the source) with react-native-web in Chromium, 8 exercise cards, and times what React does when the
 * pencil is tapped: the whole commit (render + update) from the press handler to the end of the render pass. 6x slower CPU, 20 taps. Prints the numbers.
 * What it can and cannot say: it measures the JS / React work of opening (the thing a re-render of the screen costs the JS thread). It cannot measure the
 * phone's own drawing of the sliding sheet (a shadow and a rounded clip drawn again every frame); that part is checked by source (see the speed test).
 */
const fs = require('fs'), path = require('path');
const ts = require('typescript');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');

// ── a tiny bundler: the screen's own source is transpiled, everything else it imports is a small stand-in ──
const reactDomClient = fs.readFileSync(require.resolve('react-dom/umd/react-dom.production.min.js'), 'utf8');
function transpile(file) {
  const src = fs.readFileSync(file, 'utf8');
  return ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
}
console.log('(react-dom umd available:', reactDomClient.length > 1000, ')');
