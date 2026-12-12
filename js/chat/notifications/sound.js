/* notifications/sound.js
   Notification beep, unread counter */

import { view } from "../core/view-state.js";
import { S } from "../core/state.js";
import { winState, postMeta } from "../ui/window-state.js";

/* ---------------- notification sound ---------------- */

function noteUnread() {
  if (document.hidden || winState === "minimized" || !document.hasFocus()) {
    view.unreadCount++;
    try {
      postMeta();
    } catch {}
    try {
      navigator.vibrate && navigator.vibrate(18);
    } catch {}
  }
}

export function beep() {
  noteUnread();
  if (S.muted) return;
  if (!(document.hidden || winState === "minimized" || !document.hasFocus())) return;
  try {
    view.audioCtx = view.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (view.audioCtx.state === "suspended") view.audioCtx.resume();
    const osc = view.audioCtx.createOscillator();
    const gain = view.audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, view.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, view.audioCtx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, view.audioCtx.currentTime + 0.28);
    osc.connect(gain).connect(view.audioCtx.destination);
    osc.start();
    osc.stop(view.audioCtx.currentTime + 0.3);
  } catch {
    /* audio unavailable in this browser/context — ignore */
  }
}
