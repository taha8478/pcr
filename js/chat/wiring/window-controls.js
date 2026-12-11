/* wiring/window-controls.js
   Event wiring: close / minimise / maximise buttons
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

(function(){
  var armed=false, tm=null, btn=$("btnClose");
  btn.onclick=(e)=>{
    e.stopPropagation();
    var live=false;
    try{ live=(S.role==="host" ? [...S.peers.values()].some(p=>p.connected) : getConnectedPeers().length>0); }catch(_){}
    if(live && !armed){
      armed=true;
      btn.title="Click again to leave the room and close";
      btn.setAttribute("aria-label","Close — click again to confirm");
      msg("system","click Close again within 5 seconds to leave the room","note");
      clearTimeout(tm);
      tm=setTimeout(()=>{ armed=false; btn.title="Close this chat window"; btn.setAttribute("aria-label","Close"); },5000);
      return;
    }
    clearTimeout(tm); armed=false; closeWindow();
  };
})();
$("btnMin").onclick=(e)=>{ e.stopPropagation(); toggleMin(); };
$("btnMax").onclick=(e)=>{ e.stopPropagation(); toggleMax(); };
