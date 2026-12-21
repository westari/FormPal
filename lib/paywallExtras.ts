/**
 * lib/paywallExtras.ts (round 16) Page side extras for the paywall (Ari's design file, only TEXT changes and two taps are wired):
 *  - under "Live Form Analysis" the line says "Live camera coaching on N exercises. We're always working on adding more." (N = the real count) and a link under it:
 *    "Wondering if your exercises are in there? See all N" (tap: posts "cameralist", the app opens the grouped list)
 *  - "Terms" and "Privacy Policy" open the real pages (posts "openurl:<url>")
 */
import { cameraCoachingLine, cameraListLinkText } from './cameraExerciseList';
import { cameraExerciseCount } from '../constants/cameraExercises';
import { PRIVACY_URL, TERMS_URL } from '../constants/legal';

export function paywallExtrasJs(count: number = cameraExerciseCount()): string {
  return `(function(){
  if (window.__pwExtras) return; window.__pwExtras = 1;
  var LINE = ${JSON.stringify(cameraCoachingLine(count))}, LINK = ${JSON.stringify(cameraListLinkText(count))};
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  function leaf(t){ var d=document.querySelectorAll('#dc-root div,#dc-root a,#dc-root span'); for(var i=0;i<d.length;i++){ if(d[i].children.length===0 && (d[i].textContent||'').trim()===t) return d[i]; } return null; }
  function pass(){
    var sub = document.querySelector('[data-pw-cam]') || leaf('See what to fix on every rep.');
    if (sub) {
      sub.setAttribute('data-pw-cam','1');
      if (sub.textContent !== LINE) sub.textContent = LINE;
      if (!sub.parentNode.querySelector('[data-pw-camlink]')) {
        var a = document.createElement('div'); a.setAttribute('data-pw-camlink','1'); a.setAttribute('role','button');
        var cs = getComputedStyle(sub);
        a.style.cssText = 'padding-top:5px;font-size:'+cs.fontSize+';line-height:'+cs.lineHeight+';font-weight:600;color:#2E7DFF;cursor:pointer;text-decoration:underline;text-underline-offset:2px;';
        a.textContent = LINK;
        a.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); post('cameralist'); }, true);
        sub.parentNode.insertBefore(a, sub.nextSibling);
      }
    }
    var t = leaf('Terms'), p = leaf('Privacy Policy');
    [[t, ${JSON.stringify(TERMS_URL)}], [p, ${JSON.stringify(PRIVACY_URL)}]].forEach(function(x){
      var el = x[0]; if (!el || el.__pwUrl) return; el.__pwUrl = 1;
      el.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); post('openurl:' + x[1]); }, true);
    });
  }
  try { new MutationObserver(function(){ pass(); }).observe(document.documentElement, { childList: true, subtree: true }); } catch(e){}
  [0,200,600,1500].forEach(function(d){ setTimeout(pass,d); }); pass();
})(); true;`;
}
