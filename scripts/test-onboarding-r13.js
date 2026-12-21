#!/usr/bin/env node
/**
 * scripts/test-onboarding-r13.js  (Ari 2026-11-28, onboarding round)
 *   - Plan ready "Your info": goal, experience, where he trains, days per week, session length (no height, no age). "–" for anything skipped.
 *   - Wording: "Recomp", the session-length grey line, "See my plan" on the rank reveal, the Apple Health line on "Thank you for trusting us".
 *   - Meet Cue: zoomed out so the whole page, Continue included, fits on the screen with no scrolling.
 * Real design files + the page code that ships (sliced out of app/onboarding.tsx), in Chromium at phone size.
 * Screenshots: .scratch/r13-plan-info.png, .scratch/r13-meetcue.png, .scratch/r13-thankyou.png, .scratch/r13-reveal-cta.png
 */
require('./lib/ts-node-loader.js')(); global.__DEV__ = false;
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const X = require('./lib/onboarding-extract.js');
const E = X.load();
const { computeGoalPlan } = require('../lib/onboardingGoals.ts');
const ROOT = path.join(__dirname, '..');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const esc = (s) => JSON.stringify(s).slice(1, -1);
const SRC = X.SRC;
const ts = require('typescript');
const runTs = (code, names) => { const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText; return new Function('exports', js + '\nreturn {' + names.join(',') + '};')({}); };

async function dcPage(browser, file, { before = [], after = [], vh = 844, html } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: vh }, deviceScaleFactor: 2 });
  await page.addInitScript(() => { window.__posts = []; window.ReactNativeWebView = { postMessage: (m) => window.__posts.push(m) }; });
  await page.addInitScript(E.VIEWPORT_JS);
  for (const b of before) await page.addInitScript(b);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  let target = path.join(ROOT, 'assets', 'app screens', file);
  if (html) { target = path.join(ROOT, '.scratch', 'r13-' + file); fs.writeFileSync(target, html); }
  await page.goto(pathToFileURL(target).href, { waitUntil: 'load' });
  await page.waitForSelector('#dc-root', { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.evaluate(E.DC_PAGE_INJECT);
  for (const a of after) await page.evaluate(a);
  await page.waitForTimeout(1600);
  return page;
}

(async () => {
  const browser = await chromium.launch();
  // ── Plan ready: Your info ──
  const raw = fs.readFileSync(path.join(ROOT, 'assets', 'app screens', 'planisreadynow.html'), 'utf8');
  const planHtml = (a) => { const g = computeGoalPlan(a); return raw.replace('{{HEADER}}', esc(E.planReadyHeaderText(g, E.planReadyNoNumber(a)))).replace('{{SUBLINE}}', esc('Starting today')); };
  const info = (page) => page.evaluate(() => {
    const labels = [...document.querySelectorAll('#dc-root [data-pr-label]')].map((l) => [l.textContent.trim(), (l.nextElementSibling && l.nextElementSibling.textContent || '').trim()]);
    const texts = [...document.querySelectorAll('#dc-root div')].filter((d) => !d.children.length).map((d) => d.textContent.trim());
    const s = document.querySelector('[data-pr-session]');
    const pens = [...document.querySelectorAll('#dc-root [data-pr-label]')].map((l) => { const p = l.parentElement.firstElementChild.querySelectorAll('svg'); const pen = p[p.length - 1]; return [l.textContent.trim(), getComputedStyle(pen).visibility, pen.getAttribute('data-f')]; });
    return { labels, height: texts.includes('HEIGHT'), age: texts.includes('AGE'), weight: texts.includes('WEIGHT'), sessionFull: s ? Math.round(s.getBoundingClientRect().width) : 0, tileW: Math.round(document.querySelector('[data-pr-label]').parentElement.getBoundingClientRect().width), pens };
  });
  const full = { mainGoal: 'Lose fat & build muscle', experience: 'Some experience', trainingLocation: 'Gym', daysPerWeek: '4 days', duration: '45 min', weight: 180 };
  let p = await dcPage(browser, 'planisreadynow.html', { html: planHtml(full), after: [E.planReadyInject(full)] });
  let r = await info(p);
  console.log('      your info:', JSON.stringify(r.labels));
  check('Plan ready "Your info" has FOUR tiles: GOAL, TRAINS AT, DAYS / WEEK, EXPERIENCE, with his answers (no SESSION tile)', JSON.stringify(r.labels) === JSON.stringify([['GOAL', 'Lose fat & build muscle'], ['TRAINS AT', 'Gym'], ['DAYS / WEEK', '4 days'], ['EXPERIENCE', 'Some experience']]) && !r.session, JSON.stringify(r.labels));
  check('no HEIGHT, no AGE, no WEIGHT tile any more (onboarding never asks height or age)', !r.height && !r.age && !r.weight);
  check('no tile is left over: exactly 4 tiles in the grid', r.labels.length === 4);
  check('EVERY tile has a visible pencil that opens the picker for that answer (goal, where he trains, days a week, experience)', JSON.stringify(r.pens) === JSON.stringify([['GOAL', 'visible', 'mainGoal'], ['TRAINS AT', 'visible', 'trainingLocation'], ['DAYS / WEEK', 'visible', 'daysPerWeek'], ['EXPERIENCE', 'visible', 'experience']]), JSON.stringify(r.pens));
  const tap = await p.evaluate(() => { window.__posts.length = 0; const pen = document.querySelector('[data-f="mainGoal"]'); pen.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return window.__posts.slice(); });
  check('tapping the goal pencil asks the app for the goal picker (editinfo:mainGoal)', tap.includes('editinfo:mainGoal'), JSON.stringify(tap));
  const taps = await p.evaluate(() => ['trainingLocation', 'daysPerWeek', 'experience'].map((f) => { window.__posts.length = 0; document.querySelector('[data-f="' + f + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return window.__posts.filter((m) => /^editinfo/.test(m))[0]; }));
  check('the other three pencils ask for their own pickers too (trainingLocation, daysPerWeek, experience)', JSON.stringify(taps) === JSON.stringify(['editinfo:trainingLocation', 'editinfo:daysPerWeek', 'editinfo:experience']), JSON.stringify(taps));
  // an edit updates the tile (the app re-sends the values)
  const { planInfoValues } = runTs(X.slice('function planInfoValues', 'function planInfoTilesJs'), ['planInfoValues']);
  await p.evaluate(`window.__prInfo(${JSON.stringify(planInfoValues({ ...full, mainGoal: 'Lose fat · Lose weight' }))})`);
  r = await info(p);
  check('after he changes his goal, the tile shows it at once (window.__prInfo)', r.labels[0][1] === 'Lose fat', JSON.stringify(r.labels[0]));
  await p.evaluate(() => document.querySelector('[data-pr-field="info-goal"]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(ROOT, '.scratch', 'r13-plan-info.png') });
  await p.close();
  p = await dcPage(browser, 'planisreadynow.html', { html: planHtml({}), after: [E.planReadyInject({})] });
  r = await info(p);
  check('nothing answered: every tile shows "–"', r.labels.length === 4 && r.labels.every((l) => l[1] === '–'), JSON.stringify(r.labels));
  await p.close();

  // ── Wording ──
  check('main goal answers: up arrow = Gain weight, down arrow = Lose weight, recomp icon = "Lose fat & build muscle" (no "Tone up" label left)', /label: 'Build muscle · Gain weight',[^\n]*ICON\.goalUp/.test(SRC) && /label: 'Lose fat · Lose weight',[^\n]*ICON\.goalDown/.test(SRC) && /label: 'Lose fat & build muscle', sfSymbol: 'arrow\.triangle\.2\.circlepath', customIcon: ICON\.goalRecomp/.test(SRC) && !/label: 'Tone up/.test(SRC));
  check('session length grey line: "How long do you want each workout to be? We\'ll build your plan around it."', SRC.includes(`subtitle: "How long do you want each workout to be? We'll build your plan around it."`));
  {
    const thankJs = runTs(X.slice('function thankYouInject', '// The 4 pre-paywall pages'), ['thankYouInject']).thankYouInject();
    p = await dcPage(browser, 'goodhands.html', { after: [thankJs] });
    const t = await p.evaluate(() => [...document.querySelectorAll('#dc-root div')].filter((d) => !d.children.length).map((d) => d.textContent.trim()));
    check('"Thank you for trusting us" says what comes next: "Connect Apple Health so FormPal can track your weight and workouts."', t.includes('Connect Apple Health so FormPal can track your weight and workouts.') && t.includes('Thank you for trusting us'), JSON.stringify(t));
    await p.screenshot({ path: path.join(ROOT, '.scratch', 'r13-thankyou.png') });
    await p.close();
  }
  {
    p = await dcPage(browser, 'rankrevealreel.html', { before: ['window.__FORMPAL_RANK_KEY="bronze";window.__FORMPAL_RANK_LABEL="Bronze I";'] });
    await p.waitForTimeout(5200);
    const cta = await p.evaluate(() => [...new Set([...document.querySelectorAll('#dc-root *')].filter((d) => !d.children.length).map((d) => d.textContent.trim()).filter((x) => /^See my/.test(x)))]);
    check('the rank reveal\'s button says "See my plan" (not "See my route")', cta.length === 1 && cta[0] === 'See my plan', JSON.stringify(cta));
    await p.screenshot({ path: path.join(ROOT, '.scratch', 'r13-reveal-cta.png') });
    await p.close();
  }

  // ── Meet Cue (2026-12-16): normal-size title, text and Continue; the PHONE gives up the height; the demo plays once it is shown ──
  {
    const fitJs = (/const MEET_CUE_FIT_JS = '([^']+)'/.exec(SRC) || [])[1];
    const wired = /htmlKey === 'meetCue' \? MEET_CUE_FIT_JS/.test(SRC);
    const P2 = runTs(X.slice('const ONB_PAUSE_JS', 'const ONB_SCROLL_REPORT_JS'), ['ONB_PAUSE_JS', 'onbEarlyPauseJs']);
    const measureCue = (page) => page.evaluate(() => {
      const leaves = [...document.querySelectorAll('#dc-root div,#dc-root span')].filter((d) => !d.children.length);
      const t = leaves.find((d) => d.textContent.trim() === 'Meet') || leaves.find((d) => /^Meet/.test(d.textContent.trim()));
      const c = leaves.find((d) => d.textContent.trim() === 'Continue'); const btn = c.closest('div[style*="border-radius"]');
      const ph = [...document.querySelectorAll('#dc-root div')].find((d) => /border-radius: 44px 44px 0/.test(d.getAttribute('style') || ''));
      const rb = btn.getBoundingClientRect(), rp = ph.getBoundingClientRect();
      return { title: parseFloat(getComputedStyle(t).fontSize) * (parseFloat((/scale\(([^)]+)\)/.exec(document.getElementById('dc-root').style.transform) || [0, 1])[1])), btnH: Math.round(rb.height), btnW: Math.round(rb.width), cBottom: Math.round(rb.bottom), phoneW: Math.round(rp.width), phoneH: Math.round(rp.height), vh: innerHeight, scroll: document.documentElement.scrollHeight - innerHeight, scale: document.getElementById('dc-root').style.transform };
    });
    for (const vh of [793, 647]) {
      p = await dcPage(browser, 'meetcue.html', { vh, before: wired && fitJs ? [fitJs] : [] });
      const m = await measureCue(p);
      console.log('      meet cue', vh, JSON.stringify(m));
      check(`Meet Cue (screen ${vh} tall): NOT zoomed out (scale 1: title 30px+, Continue 56px tall and nearly full width), Continue on screen with nothing to scroll, the phone is what got smaller`, wired && /scale\(1\)/.test(m.scale) && m.title >= 28 && m.btnH >= 54 && m.btnW >= 330 && m.cBottom <= m.vh && m.scroll <= 30 && m.phoneH > 250, JSON.stringify(m));
      if (vh === 793) await p.screenshot({ path: path.join(ROOT, '.scratch', 'r13-meetcue.png') });
      await p.close();
    }
    // the demo (typing "My knee hurts...", Cue's reply, the plan card) plays when the page is SHOWN, not while it is loaded hidden
    p = await dcPage(browser, 'meetcue.html', { vh: 793, before: [P2.onbEarlyPauseJs(true), fitJs], after: [P2.ONB_PAUSE_JS] });
    const typed = () => p.evaluate(() => { const leaves = [...document.querySelectorAll('#dc-root div,#dc-root span')].filter((d) => !d.children.length).map((d) => d.textContent.trim()); return { ask: leaves.includes('Ask Cue anything'), typing: leaves.some((t) => /^My knee/.test(t) && t.length < 30 && t !== 'My knee hurts. Adjust my plan?'), me: leaves.includes('My knee hurts. Adjust my plan?'), reply: leaves.some((t) => /^Sorry about your knee/.test(t)), plan: leaves.some((t) => /Upper body|Preview workout/.test(t)) }; });
    await p.waitForTimeout(6000);   // far longer than the whole demo takes (about 9 s from its start)
    const hidden = await typed();
    await p.evaluate('window.__onbPause(false)');
    await p.waitForTimeout(1800);
    const early = await typed();
    await p.waitForTimeout(8500);
    const done = await typed();
    check('Meet Cue loaded ahead (hidden) has NOT played: still at "Ask Cue anything", nothing sent, no reply', hidden.ask && !hidden.me && !hidden.reply && !hidden.plan, JSON.stringify(hidden));
    check('...and the moment it is shown the demo starts: the message is being typed', early.typing || early.me, JSON.stringify(early));
    check('...and plays through: message sent, Cue replies, the workout card appears', done.me && done.reply && done.plan, JSON.stringify(done));
    await p.screenshot({ path: path.join(ROOT, '.scratch', 'r13-meetcue-played.png') });
    await p.close();
  }

  // ── Speed, page side: a page loaded AHEAD (hidden) is frozen until shown; "rendered" means fully drawn ──
  {
    const P = runTs(X.slice('const ONB_PAUSE_JS', 'const ONB_SCROLL_REPORT_JS'), ['ONB_PAUSE_JS', 'onbEarlyPauseJs']);
    // "building your plan": a 9 s requestAnimationFrame timeline. Loaded hidden for 3 s, it must still be at 0 % when shown, then run.
    p = await dcPage(browser, 'generateplan.html', { before: [P.onbEarlyPauseJs(true)], after: [P.ONB_PAUSE_JS] });
    const pct = () => p.evaluate(() => { const t = [...document.querySelectorAll('#dc-root *')].filter((d) => !d.children.length).map((d) => d.textContent.trim()).find((x) => /^\d+%$/.test(x)); return t ? parseInt(t, 10) : null; });
    await p.waitForTimeout(3000);
    const hiddenPct = await pct();
    await p.evaluate('window.__onbPause(false)');
    await p.waitForTimeout(1500);
    const shownPct = await pct();
    check('a page loaded ahead is FROZEN while hidden: "building your plan" is still at 0 % after 4.6 s loaded hidden, and starts counting the moment it is shown', hiddenPct === 0 && shownPct > 0 && shownPct < 60, JSON.stringify({ hiddenPct, shownPct }));
    await p.close();
    // same page, never hidden (the old way: built on arrival): it starts counting at once (proves the test can see the difference)
    p = await dcPage(browser, 'generateplan.html', {});
    await p.waitForTimeout(1500);
    check('(control) loaded normally it counts straight away', (await pct()) > 0);
    await p.close();
    // the rank reveal's reel does not spin while hidden; once shown it spins and lands
    p = await dcPage(browser, 'rankrevealreel.html', { before: [P.onbEarlyPauseJs(true), 'window.__FORMPAL_RANK_KEY="bronze";window.__FORMPAL_RANK_LABEL="Bronze I";'], after: [P.ONB_PAUSE_JS] });
    const col = () => p.evaluate(() => { const c = [...document.querySelectorAll('#dc-root div')].find((d) => /translateY/.test(d.style.transform || '')); return c ? c.style.transform : null; });
    const c1 = await col(); await p.waitForTimeout(2500); const c2 = await col();
    await p.evaluate('window.__onbPause(false)');
    await p.waitForTimeout(800); const c3 = await col();
    await p.waitForTimeout(5000);
    // landed = the CTA has risen in (it only appears once the reel lands on his rank)
    const landed = await p.evaluate(() => { const b = [...document.querySelectorAll('#dc-root div')].find((d) => d.children.length === 1 && d.textContent.trim() === 'See my plan'); let o = 1; for (let x = b; x && x.id !== 'dc-root'; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity); return o > 0.9; });
    check('the rank reveal reel stands still while loaded hidden, then spins and lands on his rank once shown', c1 === c2 && c3 !== c2 && landed, JSON.stringify({ c1, c2, c3, landed }));
    await p.screenshot({ path: path.join(ROOT, '.scratch', 'r13-reveal-after-freeze.png') });
    await p.close();
    // "rendered" = fully drawn: at the moment it is posted the page is at its final size, fonts are in and every picture is decoded
    for (const f of ['goodhandsv2.html', 'planisreadynow.html', 'allowcamera.html']) {
      p = await (async () => {
        const page = await browser.newPage({ viewport: { width: 390, height: 797 }, deviceScaleFactor: 2 });
        await page.addInitScript(() => { window.__at = null; window.ReactNativeWebView = { postMessage: (m) => { if (m === 'rendered' && !window.__at) { const imgs = [...document.querySelectorAll('#dc-root img')]; window.__at = { imgs: imgs.length, decoded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length, fonts: document.fonts.status, scale: document.getElementById('dc-root').style.transform }; } } }; });
        await page.addInitScript(E.VIEWPORT_JS);
        await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
        await page.goto(pathToFileURL(path.join(ROOT, 'assets', 'app screens', f)).href, { waitUntil: 'load' });
        await page.evaluate(E.DC_PAGE_INJECT);
        await page.waitForFunction(() => window.__at, null, { timeout: 8000 });
        return page;
      })();
      const at = await p.evaluate(() => window.__at);
      check(`"${f}" reports drawn only when it IS drawn: final size set, fonts loaded, all ${at.imgs} pictures decoded`, /scale\(/.test(at.scale) && at.fonts === 'loaded' && at.decoded === at.imgs, JSON.stringify(at));
      await p.close();
    }
  }
  // ── Transitions and pictures (source of app/onboarding.tsx) ──
  check('no black anywhere: the whole onboarding sits on one white view, under every screen and every page (the navigator\'s dark background can never show)', /<View style=\{\{ flex: 1, backgroundColor: '#ffffff' \}\}>\s*<OnbImageWarmer \/>\s*\{nativeEl\}\s*<OnbWebDeck/.test(SRC));
  check('a design page that is a question step moves with the SAME transition as the questions (the shared fade + slide), and other pages appear at once (no fade of their own)', /enterAnim=\{\{ opacity: fadeAnim, translateX: slideAnim \}\}/.test(SRC) && /enterAnim=\{sp\.isStep \? enterAnim : undefined\}/.test(SRC) && /if \(inPool\) containerFade\.setValue\(poolActive && drawn \? 1 : 0\)/.test(SRC));
  check('pictures are loaded ahead at the size they are shown: every answer icon (32), the Home / Gym / Mix icons (28), the 7 rank shields (the wheel\'s sizes) and the FormPal logo (132)', /\.\.\.Object\.values\(ICON\)\.map\(\(src\) => \(\{ src, w: 32, h: 32/.test(SRC) && /\.\.\.BUBBLES\.map\(\(b\) => \(\{ src: b\.customIcon, w: 28, h: 28/.test(SRC) && /RANK_SHIELD_LIST\.map\(\(src, i\) => \(\{ src, w: SHIELD_SIZES\[i\]/.test(SRC) && /src: FORMPAL_LOGO, w: 132, h: 132/.test(SRC));
  {
    const pngWH = (f) => { const b = fs.readFileSync(path.join(ROOT, 'assets', 'icons', f)); return [b.readUInt32BE(16), b.readUInt32BE(20), b.length]; };
    const small = ['homenobg-96.png', 'gymnobg-96.png', 'homeandgymnobg-96.png'].map(pngWH);
    check('Home / Gym / Mix use small 96 x 96 copies (8-10 KB) instead of the 1024 x 1024 originals (114-171 KB) that were slow to decode', small.every(([w, h, n]) => w === 96 && h === 96 && n < 15000) && /homeNoBg: INL\['homenobg-96\.png'\] \?\? require\('\.\.\/assets\/icons\/homenobg-96\.png'\)/.test(SRC), JSON.stringify(small));
  }
  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
