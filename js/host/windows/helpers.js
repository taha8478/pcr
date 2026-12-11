/* windows/helpers.js
   Window helpers: active window, focus, request close, snap-to
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- window helpers ---------- */
function activeWin(){
  for(var i=0;i<wins.length;i++){ if(wins[i].el.classList.contains("active")) return wins[i]; }
  return null;
}
function focusWin(w){
  if(ov.on){ exitOverview(w); return; }
  if(w.state==="minimized") setState(w,"normal"); else raise(w,true);
}
function requestClose(w){
  post(w,{t:"closereq"});                    /* the chat leaves its room cleanly, then asks to be closed */
  setTimeout(function(){ if(wins.indexOf(w)>=0) closeWin(w); },1500);
}
function snapTo(w,t){
  if(w.state!=="normal"){ w.state="normal"; post(w,{t:"setstate",state:"normal"}); layout(w); }
  applySnap(w,t); raise(w,true);
}
