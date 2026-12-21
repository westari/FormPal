/**
 * scripts/lib/rn-sim.js
 * A tiny React Native SIMULATOR for node tests: runs a real app screen (.tsx, transpiled on require) with React 19's own reconciler, against stand-ins for the
 * native parts (react-native, expo-*, react-native-webview...). It keeps the rendered tree as plain objects, so a test can find a button and press it, read
 * what is on screen (opacity all the way up the tree, Animated values included), and see every WebView: its page, when it was built, when it was torn down.
 *
 * The WebView stand-in behaves like a phone's: built -> loads for LOAD_MS (blank) -> posts 'rendered' DRAW_MS later (the page's own "fully drawn" signal).
 * Timers are real (the test waits), so a page that is built only when it is needed really is blank for LOAD_MS + DRAW_MS on screen.
 */
const path = require('path');
const fs = require('fs');
const Module = require('module');
const React = require('react');
const Reconciler = require('react-reconciler');
const ts = require('typescript');

const SIM = { LOAD_MS: 600, DRAW_MS: 250, webviews: [], log: [] };

// ── Animated stand-in: values you can read, animations that land at once (timing / spring jump to their end value on the next tick) ──
class AValue {
  constructor(v) { this._v = v; this._l = []; }
  setValue(v) { this._v = v; SIM.onChange && SIM.onChange(); }
  get value() { return this._v; }
  interpolate(cfg) { const self = this; return { get value() { const x = self.value, i = cfg.inputRange, o = cfg.outputRange; if (x <= i[0]) return o[0]; for (let k = 1; k < i.length; k++) if (x <= i[k]) return o[k - 1] + (o[k] - o[k - 1]) * (x - i[k - 1]) / (i[k] - i[k - 1]); return o[o.length - 1]; }, interpolate: AValue.prototype.interpolate }; }
  stopAnimation() {}
  addListener() { return 'l'; } removeListener() {} removeAllListeners() {}
}
const anim = (value, cfg) => ({ start(cb) { setTimeout(() => { if (cfg && cfg.toValue != null && value && value.setValue) value.setValue(cfg.toValue); cb && cb({ finished: true }); }, cfg && cfg.duration ? Math.min(cfg.duration, 30) : 10); }, stop() {} });
const Animated = {
  Value: AValue, ValueXY: class { constructor() { this.x = new AValue(0); this.y = new AValue(0); } },
  timing: anim, spring: anim, decay: anim,
  parallel: (list) => ({ start(cb) { let n = list.length; if (!n) { cb && cb({ finished: true }); return; } list.forEach((a) => a.start(() => { if (--n === 0) cb && cb({ finished: true }); })); }, stop() {} }),
  sequence: (list) => ({ start(cb) { let i = 0; const nx = () => { if (i >= list.length) { cb && cb({ finished: true }); return; } list[i++].start(nx); }; nx(); }, stop() {} }),
  loop: () => ({ start() {}, stop() {} }), delay: () => ({ start(cb) { cb && cb({ finished: true }); }, stop() {} }), stagger: (d, list) => Animated.parallel(list),
  subtract: (a, b) => ({ get value() { return num(a) - num(b); }, interpolate: AValue.prototype.interpolate }), divide: (a, b) => ({ get value() { return num(a) / num(b); }, interpolate: AValue.prototype.interpolate }), modulo: (a) => a, diffClamp: (a) => a,
  multiply: (a, b) => ({ get value() { return num(a) * num(b); } }), add: (a, b) => ({ get value() { return num(a) + num(b); } }),
  event: () => () => {}, createAnimatedComponent: (c) => c,
};
const num = (v) => (v && typeof v === 'object' && 'value' in v ? v.value : typeof v === 'number' ? v : 1);

// ── host components ──
const host = (name) => { const C = React.forwardRef((p, ref) => React.createElement(name, { ...p, ref })); C.displayName = name; return C; };
const View = host('View'), Text = host('Text'), ScrollView = host('ScrollView'), Image = host('Image'), TextInput = host('TextInput');
Image.resolveAssetSource = () => ({ width: 320, height: 320, uri: 'x' }); Image.prefetch = () => Promise.resolve(true);
const Pressable = React.forwardRef((p, ref) => React.createElement('Pressable', { ...p, ref, style: typeof p.style === 'function' ? p.style({ pressed: false }) : p.style, children: typeof p.children === 'function' ? p.children({ pressed: false }) : p.children }));
const TouchableOpacity = host('TouchableOpacity');
Animated.View = View; Animated.Text = Text; Animated.ScrollView = ScrollView; Animated.Image = Image;
const flat = (st) => (Array.isArray(st) ? Object.assign({}, ...st.map(flat)) : st || {});
const RN = {
  View, Text, ScrollView, Image, TextInput, Pressable, TouchableOpacity, TouchableWithoutFeedback: Pressable, KeyboardAvoidingView: View, Modal: View, ActivityIndicator: View, FlatList: View, SafeAreaView: View,
  StyleSheet: { create: (o) => o, absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, hairlineWidth: 0.5, flatten: flat },
  Animated, Easing: new Proxy({}, { get: () => (...a) => (x) => x }), Dimensions: { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), addEventListener: () => ({ remove() {} }) },
  Platform: { OS: 'ios', select: (o) => o.ios ?? o.default }, Alert: { alert() {} }, PanResponder: { create: (cfg) => { (SIM.pans = SIM.pans || []).push(cfg); return { panHandlers: {} }; } },
  InteractionManager: { runAfterInteractions: (f) => { const t = setTimeout(f, 0); return { cancel: () => clearTimeout(t) }; } },
  unstable_batchedUpdates: (f) => f(), useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), Keyboard: { addListener: () => ({ remove() {} }), dismiss() {} },
  AppState: { addEventListener: () => ({ remove() {} }), currentState: 'active' }, Linking: { openURL() {} }, Vibration: { vibrate() {} }, StatusBar: View, I18nManager: { isRTL: false },
};

// the WebView stand-in: loads, then reports drawn (via the page's own 'rendered' message)
let wvId = 0;
const srcKeyOf = (src) => (typeof src === 'string' ? src : src && src.html ? 'html:' + (/__REALISTIC|realistic/.test(src.html) ? 'realistictarget.html' : 'planisreadynow.html') + ':' + src.html.length : String(src));
const WebView = React.forwardRef(function WebViewSim(props, ref) {
  const me = React.useRef(null);
  const key = srcKeyOf(props.source);
  if (!me.current) me.current = { id: ++wvId, injected: [] };
  me.current.props = props;
  React.useImperativeHandle(ref, () => ({ injectJavaScript: (js) => { me.current.injected.push(js); }, reload() {} }), []);
  // a NEW page in this WebView (first build, or its source changed: the phone loads the new page in place) = a cold load
  React.useEffect(() => {
    const rec = { id: me.current.id, page: key.replace(/:\d+$/, ''), builtAt: Date.now(), loadedAt: 0, drawnAt: 0, gone: 0, reloadOf: me.current.rec ? me.current.rec.page : null };
    if (me.current.rec && !me.current.rec.gone) me.current.rec.gone = Date.now();
    rec.props = me.current.props; me.current.rec = rec; SIM.webviews.push(rec);
    const L = SIM.loadMsFor ? SIM.loadMsFor(rec.page) : SIM.LOAD_MS + SIM.DRAW_MS;
    const a = setTimeout(() => { rec.loadedAt = Date.now(); me.current.props.onLoadEnd && me.current.props.onLoadEnd(); }, Math.round(L * 0.75));
    const b = setTimeout(() => { rec.drawnAt = Date.now(); const h = me.current.props.onMessage; h && h({ nativeEvent: { data: 'rendered' } }); }, L);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [key]);
  React.useEffect(() => () => { if (me.current.rec && !me.current.rec.gone) me.current.rec.gone = Date.now(); }, []);
  if (me.current.rec) me.current.rec.props = props;
  return React.createElement('WebView', { ...props, __box: me.current });
});

const comp = (name) => { const C = (p) => React.createElement('View', { ...p, __comp: name }); C.displayName = name; return C; };
const MOCKS = {
  'react-native': RN,
  'react-native-webview': { WebView, default: WebView },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }), SafeAreaProvider: View, SafeAreaView: View },
  'expo-symbols': { SymbolView: comp('SymbolView') },
  'expo-blur': { BlurView: comp('BlurView') },
  'expo-linear-gradient': { LinearGradient: comp('LinearGradient') },
  'expo-video': { useVideoPlayer: () => ({ play() {}, pause() {}, addListener: () => ({ remove() {} }) }), VideoView: comp('VideoView') },
  'expo-image': { Image: comp('ExpoImage') },
  'expo-router': { useRouter: () => ({ replace() {}, push() {}, back() {} }), useFocusEffect: (f) => React.useEffect(f, []), router: { replace() {}, push() {} } },
  'expo-asset': { Asset: { loadAsync: () => Promise.resolve(), fromModule: (m) => ({ downloadAsync: () => Promise.resolve(), localUri: String(m), uri: String(m) }) } },
  'expo-file-system': { File: class { constructor(u) { this.u = u; } text() { return Promise.resolve(/realistic/.test(this.u) ? '<html>__REALISTIC_TARGET_TEXT__</html>' : '<html>{{HEADER}} {{SUBLINE}}</html>'); } } },
  'expo-haptics': { __esModule: true, ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Soft: 'soft', Rigid: 'rigid' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' }, impactAsync: () => Promise.resolve(), notificationAsync: () => Promise.resolve(), selectionAsync: () => Promise.resolve() },
  '@react-native-picker/picker': (() => { const P = comp('Picker'); P.Item = comp('PickerItem'); return { Picker: P }; })(),
  '@react-native-async-storage/async-storage': { default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve(), removeItem: () => Promise.resolve() }, __esModule: true },
  'react-native-svg': new Proxy({ __esModule: true }, { get: (t, k) => (k === '__esModule' ? true : comp('Svg' + String(k))) }),
  '@callstack/liquid-glass': { LiquidGlassView: comp('LiquidGlassView'), LiquidGlassContainerView: comp('LiquidGlassContainerView'), isLiquidGlassSupported: false },
  'expo-glass-effect': { GlassView: comp('GlassView'), isLiquidGlassAvailable: () => false },
  'expo-camera': { Camera: { requestCameraPermissionsAsync: () => Promise.resolve({ granted: true }) } },
  'expo-notifications': new Proxy({}, { get: () => () => Promise.resolve({}) }),
  'expo-status-bar': { StatusBar: comp('StatusBar') },
  'expo-constants': { default: { expoConfig: {} } },
  'react-native-reanimated': new Proxy({}, { get: () => () => ({}) }),
};

function deepStub(name) {
  const C = function StubComp(p) { return React.createElement('View', { ...p, __comp: name }); };
  return new Proxy(C, { get: (t, k) => (k === '__esModule' ? true : k === 'default' ? deepStub(name) : k === 'then' ? undefined : typeof k === 'symbol' ? undefined : /^[A-Z]/.test(String(k)) ? deepStub(name + '.' + String(k)) : (...a) => Promise.resolve(undefined)) });
}
function install() {
  const prev = Module._load;
  Module._load = function (request, parent, isMain) {
    if (MOCKS[request]) return MOCKS[request];
    if (request === 'react') return React;
    if (/\.(html)$/i.test(request)) return path.basename(request);
    if (/\.(png|jpe?g|webp|gif|mov|mp4|mp3|wav)$/i.test(request)) return { __asset: path.basename(request) };
    if (/constants\/api$/.test(request)) return { MYPAL_API_URL: 'x' };
    if (/supabase/.test(request)) return new Proxy({}, { get: () => new Proxy(() => ({}), { get: () => () => Promise.resolve({ data: null }) }) });
    // any other native package: a stand-in where every export is a harmless component / function
    if (!request.startsWith('.') && !path.isAbsolute(request) && !/^(react|react-reconciler|scheduler|typescript|zustand|fs|path|os|url|crypto|events|util|module)(\/|$)/.test(request)) return deepStub(request);
    return prev.apply(this, arguments);
  };
  const compile = (m, filename) => { const src = fs.readFileSync(filename, 'utf8'); const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: filename }).outputText; m._compile(out, filename); };
  require.extensions['.ts'] = compile; require.extensions['.tsx'] = compile;
  global.__DEV__ = true;
  global.requestAnimationFrame = global.requestAnimationFrame || ((f) => setTimeout(() => f(Date.now()), 16));
  global.cancelAnimationFrame = global.cancelAnimationFrame || ((t) => clearTimeout(t));
}

// ── the renderer: plain objects ──
function makeRenderer() {
  let prio = 32;
  const hc = {
    supportsMutation: true, supportsPersistence: false, supportsHydration: false, isPrimaryRenderer: true,
    createInstance: (type, props) => ({ type, props, children: [], parent: null }),
    createTextInstance: (text) => ({ type: '#text', text, children: [], parent: null }),
    appendInitialChild: (p, c) => { c.parent = p; p.children.push(c); }, appendChild: (p, c) => { c.parent = p; p.children.push(c); },
    appendChildToContainer: (ct, c) => { c.parent = ct; ct.children.push(c); },
    insertBefore: (p, c, b) => { c.parent = p; const i = p.children.indexOf(c); if (i >= 0) p.children.splice(i, 1); p.children.splice(p.children.indexOf(b), 0, c); },
    insertInContainerBefore: (p, c, b) => { c.parent = p; const i = p.children.indexOf(c); if (i >= 0) p.children.splice(i, 1); p.children.splice(p.children.indexOf(b), 0, c); },
    removeChild: (p, c) => { p.children.splice(p.children.indexOf(c), 1); c.parent = null; }, removeChildFromContainer: (p, c) => { p.children.splice(p.children.indexOf(c), 1); c.parent = null; },
    commitUpdate: (inst, type, oldP, newP) => { inst.props = newP; }, commitTextUpdate: (t, o, n) => { t.text = n; },
    finalizeInitialChildren: () => false, shouldSetTextContent: () => false, getRootHostContext: () => ({}), getChildHostContext: (c) => c,
    prepareForCommit: () => null, resetAfterCommit: () => { SIM.onCommit && SIM.onCommit(); }, getPublicInstance: (i) => i, clearContainer: (c) => { c.children = []; },
    now: Date.now, scheduleTimeout: setTimeout, cancelTimeout: clearTimeout, noTimeout: -1, scheduleMicrotask: queueMicrotask, supportsMicrotasks: true,
    getCurrentUpdatePriority: () => prio, setCurrentUpdatePriority: (p) => { prio = p; }, resolveUpdatePriority: () => prio || 32,
    getCurrentEventPriority: () => 32, getInstanceFromNode: () => null, beforeActiveInstanceBlur() {}, afterActiveInstanceBlur() {}, prepareScopeUpdate() {}, getInstanceFromScope: () => null,
    detachDeletedInstance() {}, hideInstance: (i) => { i.hidden = true; }, unhideInstance: (i) => { i.hidden = false; }, hideTextInstance() {}, unhideTextInstance() {}, resetTextContent() {}, commitMount() {},
    maySuspendCommit: () => false, preloadInstance: () => true, startSuspendingCommit() {}, suspendInstance() {}, waitForCommitToBeReady: () => null,
    NotPendingTransition: null, HostTransitionContext: React.createContext(null), resetFormInstance() {}, requestPostPaintCallback() {}, shouldAttemptEagerTransition: () => false,
    trackSchedulerEvent() {}, resolveEventType: () => null, resolveEventTimeStamp: () => -1.1,
  };
  const R = Reconciler(hc);
  const container = { type: 'ROOT', children: [], props: {} };
  const root = R.createContainer(container, 1, null, false, null, '', (e) => console.error(e), (e) => console.error(e), (e) => console.error(e), null);
  return {
    container,
    render: (el) => R.updateContainer(el, root, null, null),
    act: (f) => { if (R.flushSyncWork) { R.batchedUpdates ? R.batchedUpdates(f) : f(); R.flushSyncWork(); } else f(); },
  };
}

// ── reading the tree ──
const all = (n, out = []) => { out.push(n); (n.children || []).forEach((c) => all(c, out)); return out; };
const opacityOf = (n) => { const st = flat(n.props && n.props.style); return st.opacity == null ? 1 : num(st.opacity); };
const visible = (n) => { for (let x = n; x && x.type !== 'ROOT'; x = x.parent) { if (x.hidden || opacityOf(x) < 0.05) return false; } return true; };
const textOf = (n) => all(n).filter((x) => x.type === '#text').map((x) => x.text).join('');
const find = (root, pred) => all(root).filter(pred);
const pressables = (root) => find(root, (n) => (n.type === 'TouchableOpacity' || n.type === 'Pressable') && n.props && n.props.onPress);
function press(root, label) {
  const hits = pressables(root).filter((n) => visible(n) && textOf(n).trim() === label && !n.props.disabled);
  if (!hits.length) throw new Error('nothing visible to press: ' + label + ' | on screen: ' + pressables(root).filter(visible).map((n) => textOf(n).trim()).filter(Boolean).join(' / '));
  hits[hits.length - 1].props.onPress({});
}
// what each WebView on screen holds RIGHT NOW (a page swapped in place shows the new page only once it has loaded; until then it is that new page, not drawn)
const shownWebViews = (root) => find(root, (n) => n.type === 'WebView' && visible(n)).map((n) => n.props.__box.rec).filter(Boolean);
module.exports = { MOCKS, deepStub, SIM, install, makeRenderer, all, visible, textOf, find, pressables, press, shownWebViews, flat, num };
