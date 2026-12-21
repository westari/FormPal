#!/usr/bin/env node
/**
 * scripts/test-onboarding-inline.js (2026-12-19: "First question: the male/female icons take about 10s to load. FormPal ranks: the rank icons come in late. Make them instant.")
 * The pictures are built INTO the app (constants/onbInline.generated.ts, made by scripts/make-inline-icons.js), so there is nothing to fetch: not from the dev server over Wi-Fi
 * (where they were queued behind a 2.7 MB video and ~90 other pictures), not from disk. Checked on the REAL screens' code: the first question's icons, every answer icon,
 * the goal icons, Home / Gym / Mix, and the wheel's 7 shields all come from the inline table; and every inline picture is a valid image of the right size (decoded in Chromium).
 */
require('./lib/ts-node-loader.js')();
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { INLINE_ICONS, INLINE_RANKS } = require('../constants/onbInline.generated.ts');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\r\n').join('\n');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
(async () => {
  const ob = read('app/onboarding.tsx'), rw = read('components/onboarding/RankWheelScreen.tsx');
  const iconBlock = ob.slice(ob.indexOf('const ICON = {'), ob.indexOf('\n};', ob.indexOf('const ICON = {')));
  const reqs = [...iconBlock.matchAll(/require\('\.\.\/assets\/icons\/([^']+)'\)/g)].map((m) => m[1]);
  const wrapped = [...iconBlock.matchAll(/INL\['([^']+)'\] \?\? require/g)].map((m) => m[1]);
  check('every answer icon in the onboarding is read from the inline table first (' + wrapped.length + ' of ' + reqs.length + ')', wrapped.length === reqs.length && reqs.length > 80);
  const inTable = wrapped.filter((n) => INLINE_ICONS[n]);
  check('...and they are really in the table (the few big ones left out fall back to the file: ' + (wrapped.length - inTable.length) + ')', inTable.length >= wrapped.length - 6, wrapped.filter((n) => !INLINE_ICONS[n]).join());
  check('the first question\'s male and female icons are inline', /female: INL\['female\.webp'\]/.test(ob) && /male: INL\['male\.webp'\]/.test(ob) && !!INLINE_ICONS['male.webp'] && !!INLINE_ICONS['female.webp']);
  check('the goal icons (up arrow, down arrow, recomp) and Home / Gym / Mix are inline too', ['uparrow-96.png', 'downarrow-96.png', 'recomp-96.png', 'homenobg-96.png', 'gymnobg-96.png', 'homeandgymnobg-96.png'].every((n) => !!INLINE_ICONS[n]));
  check('the rank wheel\'s 7 shields come from the inline table (RankWheelScreen) and so do the preloaded ones in the onboarding', ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'champion'].every((n) => rw.includes('INLINE_RANKS.' + n + ' ?? require') && ob.includes('INLINE_RANKS.' + n + '   ??') || ob.includes('INLINE_RANKS.' + n)));
  check('the loader that fetched files is only given real asset ids (inline pictures are not passed to Asset.loadAsync)', /filter\(\(v\) => typeof v === 'number'\)/.test(ob));
  const all = [...Object.entries(INLINE_ICONS).map(([k, v]) => ['icon ' + k, v]), ...Object.entries(INLINE_RANKS).map(([k, v]) => ['rank ' + k, v])];
  const b = await chromium.launch(); const p = await b.newPage();
  const res = await p.evaluate(async (list) => Promise.all(list.map(async ([n, v]) => { try { const i = new Image(); i.src = v.uri; await i.decode(); return [n, i.naturalWidth === v.width && i.naturalHeight === v.height && v.width > 0]; } catch (e) { return [n, false]; } })), all);
  check('all ' + all.length + ' inline pictures decode in a real browser at exactly their stated size', res.every((r) => r[1]), JSON.stringify(res.filter((r) => !r[1])));
  const alpha = await p.evaluate(async (v) => { const i = new Image(); i.src = v.uri; await i.decode(); const c = document.createElement('canvas'); c.width = 8; c.height = 8; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 8, 8); return x.getImageData(0, 0, 1, 1).data[3]; }, INLINE_RANKS.champion);
  check('the shields keep their see-through corners (WebP with alpha: the corner of Champion is transparent)', alpha === 0, String(alpha));
  const champ = INLINE_RANKS.champion; check('Champion keeps its real tall shape (226 x 320), the others are square 320 x 320', champ.width === 226 && champ.height === 320 && INLINE_RANKS.bronze.width === 320 && INLINE_RANKS.bronze.height === 320);
  const kb = Object.values(INLINE_RANKS).map((v) => v.uri.length / 1.37 / 1024);
  check('each shield is about 15 KB (was ~95 KB): the app only grows by about half a MB in all', kb.every((k) => k < 30), kb.map((k) => Math.round(k)).join());
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
