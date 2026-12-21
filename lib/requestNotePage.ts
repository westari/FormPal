/**
 * lib/requestNotePage.ts (round 16) Page side of "No camera coaching for this one yet. You can still log it." + the "Ask us to add it" button, for the design pages that
 * have their own "No exercises match that." line (Create workout, Log a session, the Train tab's add-exercise picker). The line's words are replaced (a text change in the
 * design's own element) and one button is added under it. A tap posts {type:'requestExercise', name} to the app (the typed search words) and the note turns into the thanks line.
 */
import { NO_COACHING_NOTE, REQUEST_BUTTON, REQUEST_THANKS } from './exerciseRequests';

/** `postExpr` is a page-side function expression that sends a message object to the app, e.g. "window.__dsPost". */
export const requestNoteJs = (postExpr: string) => String.raw`
(function(){
  if (window.__reqNote) return; window.__reqNote = 1;
  var NOTE = ${JSON.stringify(NO_COACHING_NOTE)}, BTN = ${JSON.stringify(REQUEST_BUTTON)}, THANKS = ${JSON.stringify(REQUEST_THANKS)}, OLD = 'No exercises match that.';
  var sent = {};
  function query(){ var i = document.querySelector('input[placeholder*="earch"]'); return i ? String(i.value || '').trim() : ''; }
  // one click handler on the WINDOW (not on the button): the page can rebuild its DOM (a copy of the button has no listener of its own), the window stays
  window.addEventListener('click', function(ev){ var t = ev.target; if (!t || !t.closest || !t.closest('[data-req-btn]')) return; ev.preventDefault(); ev.stopPropagation(); var qq = query(); sent[qq.toLowerCase()] = 1; var tries = 0; (function go(){ var f; try { f = (${postExpr}); } catch (x) {} if (typeof f === 'function') { try { f({ type: 'requestExercise', name: qq }); } catch (x) {} } else if (tries++ < 40) setTimeout(go, 50); })(); pass(); }, true);
  function pass(){
    var els = document.querySelectorAll('div');
    for (var k = 0; k < els.length; k++) {
      var e = els[k], t = (e.textContent || '').trim();
      if (e.children.length !== 0 || !(t === OLD || t === NOTE || t === THANKS)) continue;
      var q = query(), done = !!sent[q.toLowerCase()];
      var want = done ? THANKS : NOTE; if (e.textContent !== want) e.textContent = want;
      var b = e.nextElementSibling && e.nextElementSibling.hasAttribute('data-req-btn') ? e.nextElementSibling : null;
      if (done) { if (b) b.remove(); continue; }
      if (!b) {
        b = document.createElement('div'); b.setAttribute('data-req-btn', '1'); b.setAttribute('role', 'button');
        b.style.cssText = 'margin:12px auto 4px;height:40px;padding:0 18px;border-radius:999px;display:table;line-height:40px;text-align:center;cursor:pointer;background:#111114;color:#ffffff;font-size:14px;font-weight:700;';
        b.textContent = BTN;
        e.parentNode.insertBefore(b, e.nextSibling);
      }
    }
  }
  // (the script may run before the page has a body: it keeps looking, and re-checks on every change)
  (function start(){ if (!document.documentElement) { setTimeout(start, 50); return; } try { new MutationObserver(pass).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); } catch (x) {} pass(); })();
  setInterval(pass, 400);
})(); true;`;
