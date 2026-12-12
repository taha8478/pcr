/* ui/context-menu.js
   Right-click menu for windows and dock icons */

import { runtime } from "../core/runtime.js";
import { wins, PALETTE } from "../core/state.js";
import { vw, vh, isMobile, clamp, setState } from "../windows/layout.js";
import { ctxEl, helpEl, tbHelp } from "../core/ui-refs.js";
import { scheduleSave } from "../core/saved-layout.js";
import { requestClose, snapTo } from "../windows/helpers.js";
import { renderDock } from "./dock.js";
import { toggleHelp } from "./toolbar-and-shortcuts.js";

/* ---------- right-click menu ---------- */
export function closeCtx() {
  if (!runtime.ctxOpen) return;
  runtime.ctxOpen = false;
  ctxEl.classList.remove("on");
}
function ctxItem(label, fn, o) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ci" + (o && o.danger ? " danger" : "");
  b.textContent = label;
  if (o && o.disabled) b.disabled = true;
  b.addEventListener("click", function () {
    closeCtx();
    fn();
  });
  ctxEl.appendChild(b);
}
function ctxSep() {
  const d = document.createElement("div");
  d.className = "sep";
  ctxEl.appendChild(d);
}
export function openCtx(w, x, y) {
  closeCtx();
  toggleHelp(false);
  ctxEl.innerHTML = "";
  const inp = document.createElement("input");
  inp.className = "ctxin";
  inp.value = w.name;
  inp.maxLength = 24;
  inp.setAttribute("aria-label", "Window name");
  function commit() {
    const v = inp.value.trim().slice(0, 24);
    if (v && v !== w.name) {
      w.name = v;
      w.renamed = true;
      w.frame.title = v;
      renderDock();
      scheduleSave();
    }
  }
  inp.addEventListener("keydown", function (e) {
    e.stopPropagation();
    if (e.key === "Enter") {
      commit();
      closeCtx();
    } else if (e.key === "Escape") {
      closeCtx();
    }
  });
  inp.addEventListener("blur", commit);
  ctxEl.appendChild(inp);
  const sws = document.createElement("div");
  sws.className = "sws";
  PALETTE.forEach(function (c) {
    const sw = document.createElement("span");
    sw.className = "sw" + (c === w.color ? " cur" : "");
    sw.style.background = c;
    sw.addEventListener("click", function () {
      w.color = c;
      w.el.style.setProperty("--wc", c);
      renderDock();
      scheduleSave();
      closeCtx();
    });
    sws.appendChild(sw);
  });
  ctxEl.appendChild(sws);
  ctxSep();
  const noSnap = isMobile() || vw() < 1040;
  ctxItem(
    "Snap left",
    function () {
      snapTo(w, "l");
    },
    { disabled: noSnap }
  );
  ctxItem(
    "Snap right",
    function () {
      snapTo(w, "r");
    },
    { disabled: noSnap }
  );
  ctxItem(w.state === "maximized" ? "Restore" : "Maximize", function () {
    setState(w, w.state === "maximized" ? "normal" : "maximized");
  });
  ctxItem(w.state === "minimized" ? "Restore" : "Minimize", function () {
    setState(w, w.state === "minimized" ? "normal" : "minimized");
  });
  ctxSep();
  ctxItem(
    "Close others",
    function () {
      wins.slice().forEach(function (o) {
        if (o !== w) requestClose(o);
      });
    },
    { disabled: wins.length < 2 }
  );
  ctxItem("Close all", function () {
    wins.slice().forEach(requestClose);
  });
  ctxItem(
    "Close this window",
    function () {
      requestClose(w);
    },
    { danger: true }
  );
  ctxEl.style.left = "0px";
  ctxEl.style.top = "0px";
  ctxEl.classList.add("on");
  runtime.ctxOpen = true;
  const r = ctxEl.getBoundingClientRect();
  ctxEl.style.left = clamp(x, 6, vw() - r.width - 6) + "px";
  ctxEl.style.top = clamp(y - (y > vh() / 2 ? r.height : 0), 6, vh() - r.height - 6) + "px";
}
document.addEventListener(
  "pointerdown",
  function (e) {
    if (runtime.ctxOpen && !ctxEl.contains(e.target)) closeCtx();
    if (runtime.helpOpen && !helpEl.contains(e.target) && !tbHelp.contains(e.target)) toggleHelp(false);
  },
  true
);
window.addEventListener("blur", function () {
  closeCtx();
});
