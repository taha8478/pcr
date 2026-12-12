/* windows/drag-and-resize.js
   Dragging by the title bar and resizing by the edges */

import { MIN_W, MIN_H } from "../core/state.js";
import { vw, vh, isMobile, clamp, busy, layout, raise, setState } from "./layout.js";
import { reduceMotion, stopInertia, startInertia } from "./momentum.js";
import { snapTarget, showSnap, applySnap } from "./snap.js";
import { scheduleSave } from "../core/saved-layout.js";

export function wireDrag(w) {
  const d = w.drag;
  d.addEventListener("dblclick", function () {
    if (isMobile()) return;
    setState(w, w.state === "maximized" ? "normal" : "maximized");
  });
  d.addEventListener("pointerdown", function (e) {
    if (e.button !== 0) return;
    raise(w, true);
    const mini = w.state === "minimized";
    if (!mini && !(w.state === "normal" && !isMobile())) return;
    stopInertia(w);
    w.el.classList.remove("geo");
    if (!mini && w.snap && w.restore) {
      /* dragging a snapped window pulls it back to its old size */
      const f = (e.clientX - w.n.x) / w.n.w;
      w.n.w = w.restore.w;
      w.n.h = w.restore.h;
      w.n.x = e.clientX - f * w.n.w;
      w.snap = null;
      layout(w);
    }
    const p = mini ? w.mini : w.n;
    let sx = e.clientX,
      sy = e.clientY,
      ox = p.x,
      oy = p.y,
      moved = false,
      trail = [],
      snapT = null;
    d.setPointerCapture(e.pointerId);
    function mv(ev) {
      const dx = ev.clientX - sx,
        dy = ev.clientY - sy;
      if (!moved) {
        if (Math.abs(dx) + Math.abs(dy) < 5) return;
        moved = true;
        busy(true);
        w.el.classList.add("lifting");
      }
      p.x = ox + dx;
      p.y = oy + dy;
      layout(w);
      if (!mini) {
        snapT = snapTarget(ev);
        showSnap(snapT);
      }
      const t = performance.now();
      trail.push({ t: t, x: ev.clientX, y: ev.clientY });
      while (trail.length > 2 && t - trail[0].t > 100) trail.shift();
    }
    function up() {
      d.removeEventListener("pointermove", mv);
      d.removeEventListener("pointerup", up);
      d.removeEventListener("pointercancel", up);
      busy(false);
      scheduleSave();
      w.el.classList.remove("lifting");
      showSnap(null);
      if (!moved && mini) {
        setState(w, "normal");
        return;
      } /* a plain click on the small bar restores it */
      if (snapT) {
        applySnap(w, snapT);
        return;
      }
      if (moved && !reduceMotion && trail.length > 1) {
        const a = trail[0],
          b = trail[trail.length - 1],
          dt = b.t - a.t;
        /* only glide if the pointer was still moving at the moment of release */
        if (dt > 0 && performance.now() - b.t < 60) {
          let vx = (b.x - a.x) / dt,
            vy = (b.y - a.y) / dt;
          const sp = Math.hypot(vx, vy),
            MAX = 3.5;
          if (sp > MAX) {
            vx *= MAX / sp;
            vy *= MAX / sp;
          }
          if (sp > 0.15) startInertia(w, p, vx, vy);
        }
      }
    }
    d.addEventListener("pointermove", mv);
    d.addEventListener("pointerup", up);
    d.addEventListener("pointercancel", up);
  });
}

export function wireResize(w, h, dir) {
  h.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || w.state !== "normal" || isMobile()) return;
    e.preventDefault();
    e.stopPropagation();
    stopInertia(w);
    w.snap = null;
    w.el.classList.remove("geo");
    raise(w, true);
    const sx = e.clientX,
      sy = e.clientY;
    const o = { x: w.n.x, y: w.n.y, w: w.n.w, h: w.n.h };
    const maxW = vw(),
      maxH = vh();
    h.setPointerCapture(e.pointerId);
    busy(true);
    function mv(ev) {
      const dx = ev.clientX - sx,
        dy = ev.clientY - sy;
      let x = o.x,
        y = o.y,
        ww = o.w,
        hh = o.h;
      if (dir.indexOf("e") >= 0) ww = clamp(o.w + dx, MIN_W, maxW);
      if (dir.indexOf("s") >= 0) hh = clamp(o.h + dy, MIN_H, maxH);
      if (dir.indexOf("w") >= 0) {
        ww = clamp(o.w - dx, MIN_W, maxW);
        x = o.x + (o.w - ww);
      }
      if (dir.indexOf("n") >= 0) {
        hh = clamp(o.h - dy, MIN_H, maxH);
        y = o.y + (o.h - hh);
      }
      if (dir.indexOf("n") >= 0 && y < 0) {
        hh = Math.max(MIN_H, hh + y);
        y = 0;
      }
      if (dir.indexOf("w") >= 0 && x < 0) {
        ww = Math.max(MIN_W, ww + x);
        x = 0;
      }
      w.n.x = x;
      w.n.y = y;
      w.n.w = ww;
      w.n.h = hh;
      layout(w);
    }
    function up() {
      h.removeEventListener("pointermove", mv);
      h.removeEventListener("pointerup", up);
      h.removeEventListener("pointercancel", up);
      busy(false);
      scheduleSave();
    }
    h.addEventListener("pointermove", mv);
    h.addEventListener("pointerup", up);
    h.addEventListener("pointercancel", up);
  });
}
