/* windows/momentum.js
   Momentum: windows glide on after release, squash at screen edges */

import { layout } from "./layout.js";

/* momentum: if a window is released while still moving, it glides on and slows down smoothly */
export const reduceMotion =
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export function geo(w) {
  /* smooth size/position change (minimize, restore, maximize, snap) */
  if (reduceMotion) return;
  w.el.classList.add("geo");
  clearTimeout(w.geoT);
  w.geoT = setTimeout(function () {
    w.el.classList.remove("geo");
  }, 380);
}
function bump(w, axis, v) {
  /* small squash when a gliding window hits the screen edge */
  if (reduceMotion || !w.el.animate) return;
  const sx = axis === "x" ? 0.972 : 1,
    sy = axis === "y" ? 0.972 : 1;
  w.el.style.transformOrigin = axis === "x" ? (v > 0 ? "100% 50%" : "0% 50%") : v > 0 ? "50% 100%" : "50% 0%";
  const an = w.el.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(" + sx + "," + sy + ")", offset: 0.35 },
      { transform: "scale(1)" },
    ],
    { duration: 420, easing: "cubic-bezier(.3,1.5,.5,1)" }
  );
  an.onfinish = function () {
    w.el.style.transformOrigin = "";
  };
}
export function stopInertia(w) {
  if (w.anim) {
    cancelAnimationFrame(w.anim);
    w.anim = 0;
  }
}
export function startInertia(w, p, vx, vy) {
  stopInertia(w);
  let TAU = 200,
    last = performance.now(); /* TAU: bigger = glides longer */
  function step(now) {
    const dt = Math.min(now - last, 40);
    last = now;
    const k = Math.exp(-dt / TAU);
    vx *= k;
    vy *= k;
    if (Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) {
      w.anim = 0;
      return;
    }
    const nx = p.x + vx * dt,
      ny = p.y + vy * dt;
    p.x = nx;
    p.y = ny;
    layout(w); /* layout clamps to the screen */
    if (p.x !== nx) {
      if (Math.abs(vx) > 0.3) {
        bump(w, "x", vx);
        vx = -vx * 0.3;
      } else vx = 0;
    } /* edge: squash + tiny rebound */
    if (p.y !== ny) {
      if (Math.abs(vy) > 0.3) {
        bump(w, "y", vy);
        vy = -vy * 0.3;
      } else vy = 0;
    }
    w.anim = requestAnimationFrame(step);
  }
  w.anim = requestAnimationFrame(step);
}
