/* ui/status-bar.js
   Status bar and system blocks
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

function sysBlock(lines){
  for(const l of lines) msg("system",l,"sys");
}

function status(k,t){
  const prevState=S.connState;
  S.connState=k;
  const cd=$("cdot"); if(cd) cd.className="cdot "+k;
  if(k==="ok" && prevState!=="ok"){ try{ navigator.vibrate && navigator.vibrate(30); }catch{} }
  try{ postMeta(); }catch{}
  sd.className=k;
  sd.textContent="● "+({ok:"connected",wait:"waiting",bad:"offline"}[k]||k);
  stext.textContent=t;
}
