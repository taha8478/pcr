/* disabled/dialog-focus-trap.js — NOT LOADED by chat.html
   Accessibility: dialog focus management (inert background, Tab trap, Esc for QR overlays, focus restore).

   Why it is disabled: in the original single-file page this script sat after the code that copied the page into each
   chat window, so it never actually ran inside a chat window — only in the (hidden) host page, where it does nothing.
   Loading it for real would make the whole chat window (including its close / minimise / maximise buttons) inert while
   a dialog is open, which is a behaviour change. To try it, add <script src="js/chat/disabled/dialog-focus-trap.js"></script>
   at the end of chat.html. */
/* a11y: dialog focus management — inert background, Tab trap, Esc for QR overlays, focus restore */
(function(){
  var app=document.getElementById("app");
  var els=["qrScanOverlay","qrShowOverlay","permGate","modal"].map(function(i){return document.getElementById(i);}).filter(Boolean);
  var wasOpen={}, saved={}, current=null;
  function isOpen(el){ return !el.classList.contains("hide") && !el.classList.contains("hidden") && el.getClientRects().length>0; }
  function panel(el){ return el.querySelector(".card,.qrbox")||el; }
  function focusables(root){
    return Array.prototype.filter.call(root.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]'),function(n){
      return !n.disabled && n.getAttribute("tabindex")!=="-1" && n.type!=="hidden" && n.getClientRects().length>0;
    });
  }
  function sync(){
    var top=null, restore=null;
    els.forEach(function(el){
      var o=isOpen(el);
      if(o && !wasOpen[el.id]) saved[el.id]=document.activeElement;
      if(!o && wasOpen[el.id]){ restore=saved[el.id]; delete saved[el.id]; }
      wasOpen[el.id]=o;
      if(o && !top) top=el;
    });
    els.forEach(function(el){ el.inert = isOpen(el) && el!==top; });
    if(app) app.inert=!!top;
    try{
      if(top && top!==current){
        if(restore && restore.isConnected && top.contains(restore)) restore.focus({preventScroll:true});
        else if(!panel(top).contains(document.activeElement)) panel(top).focus({preventScroll:true});
      }else if(!top && current && restore && restore.isConnected && restore!==document.body){
        restore.focus({preventScroll:true});
      }
    }catch(e){}
    current=top;
  }
  if(window.MutationObserver){
    var mo=new MutationObserver(sync);
    els.forEach(function(el){ mo.observe(el,{attributes:true,attributeFilter:["class"]}); });
  }
  document.addEventListener("keydown",function(e){
    if(!current) return;
    if(e.key==="Escape" && /^qr/.test(current.id)){
      var c=current.querySelector(".qrclose"); if(c){ e.preventDefault(); c.click(); } return;
    }
    if(e.key!=="Tab") return;
    var p=panel(current), f=focusables(p), a=document.activeElement;
    if(!f.length){ e.preventDefault(); p.focus(); return; }
    var first=f[0], last=f[f.length-1];
    if(!p.contains(a) || a===p){ e.preventDefault(); (e.shiftKey?last:first).focus(); }
    else if(e.shiftKey && a===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && a===last){ e.preventDefault(); first.focus(); }
  },true);
  sync();
  addEventListener("load",sync);
})();
