#!/usr/bin/env node
/**
 * scripts/measure-onb-pages.js
 * How long each onboarding design page takes from "start loading" to "fully drawn" (the page's own 'rendered' message, with the exact page code the app
 * injects), cold, in Chromium with the CPU slowed 4x (about a phone). This is what a page built ON ARRIVAL costs on screen. Writes
 * .scratch/onb-page-times.json (used by scripts/test-onboarding-speed.js) and prints a table.
 */
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const E = require('./lib/onboarding-extract.js').load();
const ROOT = path.join(__dirname, '..');
const PAGES = {
  giveVsWithout: 'plancomp.html', goalPace: 'goalpace.html', giveRealisticTarget: 'realistictarget.html', giveGoodHands: 'goodhandsv2.html', meetCue: 'meetcue.html',
  formConfidence: 'formconfidence.html', notAlone: 'notalone.html', startingPoint: 'startingpoint.html', strengthAssessment: 'strengthassesment.html',
  rankReveal: 'rankrevealreel.html', thankYou: 'goodhands.html', readyToBuild: 'readytobuild.html', generatePlan: 'generateplan.html', planReady: 'planisreadynow.html',
  trialTimeline: 'trialreminder.html', paywall: 'paywallv2.html', giftOffer: 'giftoffer.html', welcomeToFormPal: 'welcometoformpal.html', howFormPalWorks: 'formpalhowitworks.html',
  allowCamera: 'allowcamera.html', readyToTrain: 'readytotrain.html',
};
async function measure(browser, key, file) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 797 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.addInitScript(() => { window.__t0 = performance.now(); window.__drawn = 0; window.ReactNativeWebView = { postMessage: (m) => { if (m === 'rendered' && !window.__drawn) window.__drawn = performance.now(); } }; });
  await page.addInitScript(E.VIEWPORT_JS);
  const t0 = Date.now();
  await page.goto(pathToFileURL(path.join(ROOT, 'assets', 'app screens', file)).href, { waitUntil: 'load' });
  await page.evaluate(E.DC_PAGE_INJECT);
  await page.waitForFunction(() => window.__drawn > 0, null, { timeout: 20000 }).catch(() => {});
  const ms = Date.now() - t0;
  await ctx.close();
  return ms;
}
(async () => {
  const browser = await chromium.launch();
  const out = {};
  for (const [k, f] of Object.entries(PAGES)) {
    const runs = [];
    for (let i = 0; i < 2; i++) runs.push(await measure(browser, k, f));
    out[k] = Math.round(runs.reduce((a, b) => a + b) / runs.length);
    console.log(`${k.padEnd(20)} ${f.padEnd(26)} ${String(out[k]).padStart(5)} ms to fully drawn (cold, CPU x4)`);
  }
  await browser.close();
  fs.mkdirSync(path.join(ROOT, '.scratch'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, '.scratch', 'onb-page-times.json'), JSON.stringify(out, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
