/* notifications/sound.js
   Notification beep, unread counter
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- notification sound ---------------- */

let audioCtx=null;

function noteUnread(){
  if(document.hidden || winState==="minimized" || !document.hasFocus()){
    unreadCount++;
    try{ postMeta(); }catch{}
    try{ navigator.vibrate && navigator.vibrate(18); }catch{}
  }
}

function beep(){
  noteUnread();
  if(S.muted) return;
  if(!(document.hidden || winState==="minimized" || !document.hasFocus())) return;
  try{
    audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)();
    if(audioCtx.state==="suspended") audioCtx.resume();
    const osc=audioCtx.createOscillator();
    const gain=audioCtx.createGain();
    osc.type="sine";
    osc.frequency.value=880;
    gain.gain.setValueAtTime(0.0001,audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12,audioCtx.currentTime+0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.28);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime+0.3);
  }catch{
    /* audio unavailable in this browser/context — ignore */
  }
}
