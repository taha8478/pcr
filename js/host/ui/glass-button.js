/* ui/glass-button.js
   Glass "new chat" button: ripple, pointer light, tilt, background parallax */

import { vw, vh, clamp } from "../windows/layout.js";
import { reduceMotion } from "../windows/momentum.js";
import { newWindow } from "../windows/window-factory.js";

/* ---------- glass button: ripple, light that follows the pointer, tilt ---------- */
const gb = document.getElementById("newChat");
gb.addEventListener("click", function (e) {
  const r = gb.getBoundingClientRect();
  const x = (e.clientX || 0) > 0 ? e.clientX - r.left : r.width / 2,
    y = (e.clientY || 0) > 0 ? e.clientY - r.top : r.height / 2;
  const rp = document.createElement("span");
  rp.className = "ripple";
  const sz = r.width * 2.2;
  rp.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + sz + "px;height:" + sz + "px";
  gb.appendChild(rp);
  setTimeout(function () {
    rp.remove();
  }, 750);
  newWindow();
});

const bgp = document.getElementById("bgp");
let tx = 0,
  ty = 0,
  cx = 0,
  cy = 0,
  parallaxOn = false;
function parallaxStep() {
  cx += (tx - cx) * 0.08;
  cy += (ty - cy) * 0.08;
  bgp.style.setProperty("--px", cx.toFixed(2) + "px");
  bgp.style.setProperty("--py", cy.toFixed(2) + "px");
  if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) requestAnimationFrame(parallaxStep);
  else parallaxOn = false;
}
if (!reduceMotion) {
  document.addEventListener(
    "pointermove",
    function (e) {
      if (e.pointerType === "touch") return;
      /* light + tilt on the glass button */
      const r = gb.getBoundingClientRect();
      const ccx = r.left + r.width / 2,
        ccy = r.top + r.height / 2;
      const dist = Math.hypot(e.clientX - ccx, e.clientY - ccy);
      const k = Math.max(0, 1 - dist / (r.width * 2.4));
      const nx = clamp((e.clientX - ccx) / (r.width / 2), -1.5, 1.5),
        ny = clamp((e.clientY - ccy) / (r.height / 2), -1.5, 1.5);
      gb.style.setProperty("--ry", (nx * 9 * k).toFixed(2) + "deg");
      gb.style.setProperty("--rx", (-ny * 9 * k).toFixed(2) + "deg");
      gb.style.setProperty("--mx", clamp(50 + nx * 38, 0, 100).toFixed(1) + "%");
      gb.style.setProperty("--my", clamp(50 + ny * 38, 0, 100).toFixed(1) + "%");
      /* background parallax */
      tx = -(e.clientX / vw() - 0.5) * 26;
      ty = -(e.clientY / vh() - 0.5) * 18;
      if (!parallaxOn) {
        parallaxOn = true;
        requestAnimationFrame(parallaxStep);
      }
    },
    { passive: true }
  );
  document.documentElement.addEventListener("pointerleave", function () {
    gb.style.setProperty("--rx", "0deg");
    gb.style.setProperty("--ry", "0deg");
    gb.style.setProperty("--mx", "25%");
    gb.style.setProperty("--my", "0%");
  });
}
