/* ui/toolbar-and-shortcuts.js
   Toolbar, help card, keyboard shortcuts, Back button
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- toolbar, help, shortcuts ---------- */
function toggleHelp(on){
  helpOpen=(typeof on==="boolean")?on:!helpOpen;
  helpEl.classList.toggle("on",helpOpen);
}
/* Back: close a menu, leave overview, or minimize the active window and show the one behind it (or the home screen) */
function goBack(){
  if(ctxOpen){ closeCtx(); return; }
  if(helpOpen){ toggleHelp(false); return; }
  if(ov.on){ exitOverview(); return; }
  var a=activeWin();
  if(!a) return;
  if(a.state==="maximized" && !isMobile()){ setState(a,"normal"); return; }
  if(a.state!=="minimized") setState(a,"minimized");
  var next=null;
  wins.forEach(function(o){
    if(o===a || o.state==="minimized") return;
    if(!next || (+o.el.style.zIndex)>(+next.el.style.zIndex)) next=o;
  });
  if(next) raise(next,true);
}
document.getElementById("backBtn").addEventListener("click",goBack);
tbNew.addEventListener("click",function(){ newWindow(); });
tbOv.addEventListener("click",toggleOverview);
tbHelp.addEventListener("click",function(){ closeCtx(); toggleHelp(); });

function handleKey(code){
  if(code==="Escape"){
    if(ctxOpen) closeCtx(); else if(helpOpen) toggleHelp(false); else if(ov.on) exitOverview();
    return;
  }
  if(code==="KeyN") newWindow();
  else if(code==="KeyO") toggleOverview();
  else if(code==="KeyM"){
    var a=activeWin();
    if(a) setState(a,a.state==="minimized"?"normal":"minimized");
  }else if(/^Digit[1-9]$/.test(code)){
    var w=wins[+code.slice(5)-1];
    if(w) focusWin(w);
  }
}
document.addEventListener("keydown",function(e){
  if(e.altKey && !e.ctrlKey && !e.metaKey && /^(KeyN|KeyO|KeyM|Digit[1-9])$/.test(e.code)){
    e.preventDefault(); handleKey(e.code);
  }else if(e.code==="Escape"){
    handleKey("Escape");
  }
});
