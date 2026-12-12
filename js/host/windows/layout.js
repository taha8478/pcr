/* windows/layout.js
   Geometry helpers, layout of a window, raise / state changes, closing a window */

import { runtime } from "../core/runtime.js";
import { host, wins, BAR, DOCK } from "../core/state.js";
import { reduceMotion, geo, stopInertia } from "./momentum.js";
import { sfx } from "../audio/sounds.js";
import { scheduleSave } from "../core/saved-layout.js";
import { renderDock } from "../ui/dock.js";

export function vw() {
  return window.innerWidth;
}
export function vh() {
  return window.innerHeight;
}
export function isMobile() {
  return vw() <= 760;
}
export function clamp(v, a, b) {
  return Math.min(Math.max(v, a), Math.max(a, b));
}
export function busy(on) {
  host.classList.toggle("busy", on);
}
export function post(w, o) {
  try {
    o.pcr = 1;
    w.frame.contentWindow.postMessage(o, "*");
  } catch (e) {}
}

function fullscreen(w) {
  return w.state === "maximized" || (w.state === "normal" && isMobile());
}

function slotFree(w, x, y, mw) {
  return !wins.some(function (o) {
    return (
      o !== w &&
      o.state === "minimized" &&
      o.mini &&
      Math.abs(o.mini.y - y) < BAR + 4 &&
      Math.abs(o.mini.x - x) < mw
    );
  });
}
function miniSlot(w, mw) {
  let x = vw() - mw - 14,
    y;
  for (let k = 0; k < 40; k++) {
    y = vh() - BAR - DOCK - k * (BAR + 8);
    if (y < 0 || slotFree(w, x, y, mw)) break;
  }
  return { x: x, y: Math.max(0, y) };
}

export function layout(w) {
  const st = w.el.style,
    c = w.el.classList;
  const fs = fullscreen(w);
  c.toggle("max", fs);
  c.toggle("mini", w.state === "minimized");
  if (fs) {
    st.left = "0";
    st.top = "0";
    st.width = vw() + "px";
    st.height = vh() + "px";
    w.drag.style.left =
      (vw() <= 760 ? 122 : 74) + "px"; /* leave room for the panel button on narrow layouts */
    return;
  }
  if (w.state === "minimized") {
    const mw = Math.min(300, vw() - 28);
    if (!w.mini) w.mini = miniSlot(w, mw);
    w.mini.x = clamp(w.mini.x, 0, vw() - mw);
    w.mini.y = clamp(w.mini.y, 0, vh() - BAR);
    st.left = w.mini.x + "px";
    st.top = w.mini.y + "px";
    st.width = mw + "px";
    st.height = BAR + "px";
    w.drag.style.left = "74px";
    return;
  }
  const n = w.n;
  n.w = Math.min(n.w, vw());
  n.h = Math.min(n.h, vh());
  n.x = clamp(n.x, 100 - n.w, vw() - 100);
  n.y = clamp(n.y, 0, vh() - BAR);
  st.left = n.x + "px";
  st.top = n.y + "px";
  st.width = n.w + "px";
  st.height = n.h + "px";
  w.drag.style.left = (n.w <= 760 ? 122 : 74) + "px";
}

export function raise(w, focusFrame) {
  w.el.style.zIndex = ++runtime.zTop;
  wins.forEach(function (o) {
    o.el.classList.toggle("active", o === w);
  });
  if (w.state !== "minimized") w.unread = 0;
  renderDock();
  if (focusFrame) {
    try {
      w.frame.contentWindow.focus();
    } catch (e) {}
  }
}

export function setState(w, state) {
  if (w.state === state) return;
  stopInertia(w);
  w.state = state;
  geo(w);
  layout(w);
  raise(w, true);
  post(w, { t: "setstate", state: state });
  sfx(state === "minimized" ? "min" : "restore");
  scheduleSave();
}

export function closeWin(w) {
  const i = wins.indexOf(w);
  if (i < 0) return;
  stopInertia(w);
  wins.splice(i, 1);
  let top = null;
  wins.forEach(function (o) {
    if (!top || +o.el.style.zIndex > +top.el.style.zIndex) top = o;
  });
  wins.forEach(function (o) {
    o.el.classList.toggle("active", o === top);
  });
  host.classList.toggle("has-win", wins.length > 0);
  sfx("close");
  renderDock();
  scheduleSave();
  w.el.style.pointerEvents = "none";
  w.el.classList.remove("geo", "lifting");
  if (reduceMotion || !w.el.animate) {
    w.el.remove();
    return;
  }
  const r = w.el.getBoundingClientRect();
  const dx = vw() / 2 - (r.left + r.width / 2),
    dy = vh() / 2 - (r.top + r.height / 2);
  const an = w.el.animate(
    [
      { transform: "none", opacity: 1 },
      { transform: "translate(" + dx + "px," + dy + "px) scale(.14)", opacity: 0 },
    ],
    { duration: 280, easing: "cubic-bezier(.5,0,.75,.4)", fill: "forwards" }
  );
  an.onfinish = function () {
    w.el.remove();
  }; /* removing the frame destroys that chat's state */
}
