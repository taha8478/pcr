/* audio/sounds.js
   Very soft synthesised sounds (open, close, minimise …) */

import { runtime } from "../core/runtime.js";
import { wins } from "../core/state.js";
import { post } from "../windows/layout.js";
import { tbSnd } from "../core/ui-refs.js";

/* ---------- sounds (very soft, synthesized) ---------- */
let actx = null;
function audio() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
  } catch (e) {
    actx = null;
  }
  return actx;
}
function tone(f1, f2, dur, vol) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime,
    o = c.createOscillator(),
    g = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}
export function sfx(kind) {
  if (!runtime.soundOn) return;
  if (kind === "open") tone(420, 680, 0.18, 0.05);
  else if (kind === "close") tone(520, 280, 0.18, 0.045);
  else if (kind === "min") tone(520, 360, 0.11, 0.035);
  else if (kind === "restore") tone(360, 520, 0.11, 0.035);
}
function applySoundUI() {
  tbSnd.classList.toggle("off", !runtime.soundOn);
  document.getElementById("icBell").style.display = runtime.soundOn ? "" : "none";
  document.getElementById("icBellOff").style.display = runtime.soundOn ? "none" : "";
  tbSnd.title = runtime.soundOn ? "Sounds on" : "Sounds off";
}
function broadcastMute() {
  wins.forEach(function (w) {
    post(w, { t: "mute", v: !runtime.soundOn });
  });
}
tbSnd.addEventListener("click", function () {
  runtime.soundOn = !runtime.soundOn;
  try {
    localStorage.setItem("pcr_sound", runtime.soundOn ? "on" : "off");
  } catch (e) {}
  applySoundUI();
  broadcastMute();
  if (runtime.soundOn) tone(480, 640, 0.1, 0.04);
});
applySoundUI();
