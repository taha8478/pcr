/* windows/helpers.js
   Window helpers: active window, focus, request close, snap-to */

import { wins } from "../core/state.js";
import { post, layout, raise, setState, closeWin } from "./layout.js";
import { applySnap } from "./snap.js";
import { ov } from "../core/ui-refs.js";
import { exitOverview } from "../ui/overview.js";

/* ---------- window helpers ---------- */
export function activeWin() {
  for (let i = 0; i < wins.length; i++) {
    if (wins[i].el.classList.contains("active")) return wins[i];
  }
  return null;
}
export function focusWin(w) {
  if (ov.on) {
    exitOverview(w);
    return;
  }
  if (w.state === "minimized") setState(w, "normal");
  else raise(w, true);
}
export function requestClose(w) {
  post(w, { t: "closereq" }); /* the chat leaves its room cleanly, then asks to be closed */
  setTimeout(function () {
    if (wins.indexOf(w) >= 0) closeWin(w);
  }, 1500);
}
export function snapTo(w, t) {
  if (w.state !== "normal") {
    w.state = "normal";
    post(w, { t: "setstate", state: "normal" });
    layout(w);
  }
  applySnap(w, t);
  raise(w, true);
}
