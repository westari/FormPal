#!/usr/bin/env node
/**
 * scripts/test-metal-map.js  (round 14: "Bronze is flat brown and Silver flat grey. Give every rank colour a nice gradient, like real metal")
 * Every rank colour on the muscle map (the one shared drawing: the Progress tab, the after-workout screens, Create workout) is a polished-metal gradient: a bright edge,
 * the tier colour, a dark band, the colour again and a soft highlight. Checks the drawing for all 7 tiers (and that it is a real gradient, not one colour) and renders
 * them side by side: .scratch/metal-maps.png. Create workout's own map carries no rank (it shows the picked group in black), so it is unchanged.
 */
require('./lib/ts-node-loader.js')();
const B = require('../lib/bodyMapSvg.ts');
const { TIER_META } = require('../constants/tierPalette.ts');
const { chromium } = require('playwright');
const path = require('path');
let failed = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
const tiers = Object.keys(TIER_META);
const mk = (t) => { const o = {}; ['chest', 'shoulders', 'biceps', 'triceps', 'quads', 'abs', 'lats', 'glutes', 'hamstrings', 'calves', 'traps', 'forearms', 'lowerback', 'reardelts'].forEach((m) => { o[m] = { tier: t }; }); return o; };
(async () => {
  for (const t of tiers) {
    const svg = B.bodyMapOutlinedSvg(mk(t), 'front');
    const stops = B.tierGradientStops(t);
    const distinct = new Set(stops.map((s) => s.color)).size;
    check(`${t}: the ranked muscles are filled with a metal gradient (url(#mg-${t})) defined once with ${stops.length} stops, ${distinct} different colours, bright to dark`, svg.includes(`<linearGradient id="mg-${t}"`) && /fill="url\(#mg-/.test(svg) && stops.length === 6 && distinct >= 5 && !/fill="#[0-9a-f]{6}" data-m=/.test(svg), JSON.stringify(stops.map((s) => s.color)));
  }
  const lum = (h) => { const p = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; };
  check('Silver really sweeps from bright to dark (not flat grey): the lightest stop is at least 60 lighter than the darkest', (() => { const l = B.tierGradientStops('silver').map((s) => lum(s.color)); return Math.max(...l) - Math.min(...l) >= 110; })());
  check('Bronze too (not flat brown): a clear light-to-dark sweep', (() => { const l = B.tierGradientStops('bronze').map((s) => lum(s.color)); return Math.max(...l) - Math.min(...l) >= 90; })());
  check('unranked muscles stay the plain light grey (no gradient)', /fill="#E3E4EA"/.test(B.bodyMapOutlinedSvg({ chest: { tier: 'gold' } }, 'front')) && !B.bodyMapOutlinedSvg({}, 'front').includes('<defs>'));
  const pair = B.bodyMapPairSvg(['chest', 'quads'], { chest: { tier: 'silver' }, quads: { tier: 'silver' } });
  check('the after-workout pair picture uses the gradients too (one shared drawing)', pair.includes('id="mg-silver"') && /fill="url\(#mg-silver\)"/.test(pair));
  const html = '<body style="margin:0;background:#fff;display:flex;flex-wrap:wrap">' + tiers.map((t) => '<div style="width:170px;height:300px;text-align:center;font:11px sans-serif">' + t + B.bodyMapOutlinedSvg(mk(t), 'front').replace('height:100%', 'height:280px') + '</div>').join('') + '</body>';
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 320 }, deviceScaleFactor: 2 });
  await p.setContent(html);
  const painted = await p.evaluate(() => [...document.querySelectorAll('svg')].map((s) => { const el = s.querySelector('path[fill^="url(#mg-"]'); return el ? getComputedStyle(el).fill : null; }));
  check('in a real browser every ranked muscle paints from its gradient', painted.length === 7 && painted.every((f) => /url\("?#mg-/.test(f || '')), JSON.stringify(painted));
  await p.screenshot({ path: path.join(__dirname, '..', '.scratch', 'metal-maps.png') }); await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
