#!/usr/bin/env node
/**
 * scripts/test-demo-resume.js  (Ari 2026-12-16: the workout screen's demo video had "Close" and "Resume" doing the same thing. Keep only "Resume".)
 * The real assets/app screens/instepdrawer.html in Chromium at phone size: only a "Resume" button, full width, tapping it closes the drawer.
 */
const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`); if (!ok) failed++; };
(async () => {
  const br = await chromium.launch();
  const pg = await (await br.newContext({ viewport: { width: 393, height: 700 }, deviceScaleFactor: 2 })).newPage();
  await pg.addInitScript('window.__posts=[];window.ReactNativeWebView={postMessage:function(m){window.__posts.push(m)}};');
  await pg.goto(pathToFileURL(path.join(__dirname, '..', 'assets', 'app screens', 'instepdrawer.html')).href);
  await pg.waitForTimeout(600);
  const m = await pg.evaluate(() => {
    const txt = [...document.querySelectorAll('.footer *')].map((e) => (e.textContent || '').trim()).filter(Boolean);
    const r = document.getElementById('resumeBtn'), f = document.querySelector('.footer');
    const rr = r.getBoundingClientRect(), fr = f.getBoundingClientRect();
    return { txt, closeBtn: !!document.getElementById('closeBtn'), resumeW: rr.width, footerW: fr.width, bodyText: document.body.innerText };
  });
  check('there is NO "Close" button any more, only "Resume"', !m.closeBtn && !/\bClose\b/.test(m.bodyText) && m.txt.length === 1 && m.txt[0] === 'Resume', JSON.stringify(m.txt));
  check('"Resume" fills the whole footer row (it was half of it, next to Close)', Math.abs(m.resumeW - m.footerW) <= 1, `${m.resumeW} of ${m.footerW}`);
  await pg.click('#resumeBtn'); await pg.waitForTimeout(100);
  check('tapping "Resume" closes the drawer and resumes the set (posts drawerClose)', (await pg.evaluate(() => window.__posts)).includes('drawerClose'));
  await pg.screenshot({ path: path.join(__dirname, '..', '.scratch', 'demo-drawer-resume.png') });
  await br.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
