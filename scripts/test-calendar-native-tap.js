#!/usr/bin/env node
/**
 * scripts/test-calendar-native-tap.js (round 15) The calendar's date tap is native: once the page has said where the date block is, a touch area sits over it and
 * a tap there opens the calendar by itself (no page -> app message), a second tap closes it. Run in the React Native simulator with the real CalendarSheet.
 */
const Module = require('module'); const React = require('react'); const S = require('./lib/rn-sim.js');
let failed = 0; const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  -> ' + d : ''}`); if (!ok) failed++; };
S.MOCKS['expo-symbols'] = { SymbolView: () => null };
S.install(); const prev = Module._load;
Module._load = function (r) { if (/\/LiquidGlass$/.test(r)) return { __esModule: true, default: (p) => React.createElement('View', p) }; return prev.apply(this, arguments); };
const Cal = require('../components/CalendarSheet.tsx').default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const states = []; const ref = React.createRef();
  const r = S.makeRenderer();
  r.render(React.createElement(Cal, { ref, timestamps: [Date.now()], onOpenChange: (o) => states.push(o) })); await sleep(50);
  check('before the page has told where the date is: no touch area yet (the page\'s own tap is the fallback)', !S.find(r.container, (n) => n.props && n.props.testID === 'calendar-hit').length);
  ref.current.prime({ top: 170, cx: 250, rect: { left: 20, top: 120, width: 230, height: 48 } }); await sleep(50);
  const hit = S.find(r.container, (n) => n.props && n.props.testID === 'calendar-hit')[0];
  check('after it: a touch area exactly over the date block (left 20, top 120, 230 x 48)', !!hit && hit.props.style.left === 20 && hit.props.style.top === 120 && hit.props.style.width === 230 && hit.props.style.height === 48, JSON.stringify(hit && hit.props.style));
  hit.props.onPress({}); await sleep(30);
  check('a tap on it opens the calendar by itself', JSON.stringify(states) === '[true]' && ref.current.isOpen(), JSON.stringify(states));
  S.find(r.container, (n) => n.props && n.props.testID === 'calendar-hit')[0].props.onPress({}); await sleep(30);
  check('a second tap closes it', JSON.stringify(states) === '[true,false]' && !ref.current.isOpen(), JSON.stringify(states));
  const root = r.container.children[0];
  check('the touch area works while the calendar is closed: the wrapper lets touches through to its children (box-none), the card only takes touches when open', root.props.pointerEvents === 'box-none' && S.find(r.container, (n) => n.props && n.props.testID === 'calendar-drop')[0].props.pointerEvents === 'none');
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
