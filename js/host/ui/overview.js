/* ui/overview.js
   Overview: every window shrunk into a grid */

import { host, wins } from "../core/state.js";
import { vw, vh, raise, setState } from "../windows/layout.js";
import { reduceMotion } from "../windows/momentum.js";
import { ov } from "../core/ui-refs.js";
import { closeCtx } from "./context-menu.js";
import { toggleHelp } from "./toolbar-and-shortcuts.js";

/* ---------- overview: every window shrunk into a grid ---------- */
const ovDim = document.getElementById("ovDim");
ovDim.addEventListener("click", function () {
  exitOverview();
});
function enterOverview() {
  if (!wins.length || ov.on) return;
  closeCtx();
  toggleHelp(false);
  ov.on = true;
  host.classList.add("overview");
  const n = wins.length,
    padX = 70,
    top = 96,
    bottom = vh() >= 600 ? 124 : 96;
  const W = Math.max(200, vw() - padX * 2),
    H = Math.max(160, vh() - top - bottom);
  const cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt((n * W) / H)))),
    rows = Math.ceil(n / cols);
  const cw = W / cols,
    ch = H / rows;
  wins.forEach(function (w, i) {
    const r = { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
    const maxS = w.state === "minimized" ? 1.5 : 1;
    const sc = Math.min(maxS, (cw - 36) / r.w, (ch - 56) / r.h);
    const col = i % cols,
      row = Math.floor(i / cols);
    const left = padX + col * cw + (cw - r.w * sc) / 2,
      topY = top + row * ch + (ch - 40 - r.h * sc) / 2;
    w.label.textContent = i + 1 + " · " + w.name;
    w.el.style.transformOrigin = "0 0";
    w.el.style.transition = reduceMotion ? "none" : "transform .4s cubic-bezier(.22,.9,.28,1)";
    w.el.style.setProperty("--inv", (1 / sc).toFixed(3));
    w.el.style.transform = "translate(" + (left - r.x) + "px," + (topY - r.y) + "px) scale(" + sc + ")";
  });
}
export function exitOverview(sel) {
  if (!ov.on) return;
  ov.on = false;
  host.classList.remove("overview");
  wins.forEach(function (w) {
    w.el.style.transform = "";
  });
  if (sel && sel.state === "minimized") {
    sel.el.style.transition = "";
  }
  setTimeout(function () {
    if (ov.on) return;
    wins.forEach(function (w) {
      w.el.style.transition = "";
      w.el.style.transformOrigin = "";
      w.el.style.removeProperty("--inv");
    });
  }, 440);
  if (sel) {
    if (sel.state === "minimized") setState(sel, "normal");
    else raise(sel, true);
  }
}
export function toggleOverview() {
  if (ov.on) exitOverview();
  else enterOverview();
}
