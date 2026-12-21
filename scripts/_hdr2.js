const path=require('path');
process.argv[2]='x';
// reuse test-train's openTab by copying essentials
require('./lib/ts-node-loader.js')();
global.__DEV__=false;
const Module=require('module');const orig=Module._load;Module._load=function(r){if(/constants\/api$/.test(r))return{MYPAL_API_URL:'x'};if(r==='expo-asset')return{Asset:{}};return orig.apply(this,arguments);};
const {chromium}=require('playwright');const {pathToFileURL}=require('url');
const train=require('../app/(tabs)/train.tsx');const {buildTrainData}=require('../lib/trainData.ts');const {athltSetDataJs}=require('../lib/dcLogicPatch.ts');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
const msgs=[];await p.exposeFunction('__post',d=>{try{msgs.push(JSON.parse(d))}catch{}});
await p.addInitScript(()=>{window.ReactNativeWebView={postMessage:d=>window.__post(d)}});await p.addInitScript(train.TRAIN_BEFORE);
const data={...buildTrainData(null,[],{top:62,bottom:34},new Date(2026,10,12,14)),insets:{top:62,bottom:34}};
await p.goto(pathToFileURL(path.join(__dirname,'..','assets','app screens','traintab.html')).href,{waitUntil:'commit'});
let pushed=false;const t0=Date.now();while(!msgs.some(m=>m.type==='ready')&&Date.now()-t0<20000){if(!pushed&&msgs.some(m=>m.type==='needData')){pushed=true;await p.evaluate(athltSetDataJs(data));}await p.waitForTimeout(50);}
await p.waitForTimeout(800);await p.screenshot({path:path.join(__dirname,'..','.scratch','hdr','train.png'),clip:{x:0,y:0,width:390,height:230}});
console.log(JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('div,span')].filter(e=>e.children.length===0&&/^(Train|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day.*|\w{3}, \w+ \d+)$/.test((e.textContent||'').trim())).map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return{t:e.textContent.trim(),x:r.left,y:r.top,h:r.height,fs:c.fontSize,fw:c.fontWeight,ff:c.fontFamily.split(',')[0],ls:c.letterSpacing,col:c.color}}).filter(o=>o.y<260))));
await b.close();})();
