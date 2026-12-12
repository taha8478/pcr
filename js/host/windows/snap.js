/* windows/snap.js
   Snap preview and snapping (left / right half, top = maximise) */

import { runtime } from "../core/runtime.js";
import { vw, vh, isMobile, layout, setState } from "./layout.js";
import { geo } from "./momentum.js";
import { scheduleSave } from "../core/saved-layout.js";

/* snap preview (drag a window to the left/right edge = half screen, to the top edge = maximize) */
const snapEl = document.getElementById("snapPrev");
export function snapTarget(e) {
  if (isMobile() || vw() < 1040) return null;
  if (e.clientY <= 6) return "max";
  if (e.clientX <= 16) return "l";
  if (e.clientX >= vw() - 16) return "r";
  return null;
}
function snapRect(t) {
  const g = 8;
  if (t === "max") return { x: g, y: g, w: vw() - 2 * g, h: vh() - 2 * g };
  if (t === "l") return { x: g, y: g, w: vw() / 2 - g - 4, h: vh() - 2 * g };
  return { x: vw() / 2 + 4, y: g, w: vw() / 2 - g - 4, h: vh() - 2 * g };
}
export function showSnap(t) {
  if (!t) {
    snapEl.classList.remove("on");
    return;
  }
  const r = snapRect(t);
  snapEl.style.zIndex = runtime.zTop + 1;
  snapEl.style.left = r.x + "px";
  snapEl.style.top = r.y + "px";
  snapEl.style.width = r.w + "px";
  snapEl.style.height = r.h + "px";
  snapEl.classList.add("on");
}
export function applySnap(w, t) {
  if (t === "max") {
    setState(w, "maximized");
    return;
  }
  if (!w.snap) w.restore = { w: w.n.w, h: w.n.h };
  w.snap = t;
  w.n.x = t === "l" ? 0 : vw() / 2;
  w.n.y = 0;
  w.n.w = vw() / 2;
  w.n.h = vh();
  geo(w);
  layout(w);
  scheduleSave();
}
