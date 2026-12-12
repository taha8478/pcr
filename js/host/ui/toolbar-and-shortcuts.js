/* ui/toolbar-and-shortcuts.js
   Toolbar, help card, keyboard shortcuts, Back button */

import { runtime } from "../core/runtime.js";
import { wins } from "../core/state.js";
import { isMobile, raise, setState } from "../windows/layout.js";
import { newWindow } from "../windows/window-factory.js";
import { helpEl, tbNew, tbOv, tbHelp, ov } from "../core/ui-refs.js";
import { activeWin, focusWin } from "../windows/helpers.js";
import { closeCtx } from "./context-menu.js";
import { exitOverview, toggleOverview } from "./overview.js";

/* ---------- toolbar, help, shortcuts ---------- */
export function toggleHelp(on) {
  runtime.helpOpen = typeof on === "boolean" ? on : !runtime.helpOpen;
  helpEl.classList.toggle("on", runtime.helpOpen);
}
/* Back: close a menu, leave overview, or minimize the active window and show the one behind it (or the home screen) */
function goBack() {
  if (runtime.ctxOpen) {
    closeCtx();
    return;
  }
  if (runtime.helpOpen) {
    toggleHelp(false);
    return;
  }
  if (ov.on) {
    exitOverview();
    return;
  }
  const a = activeWin();
  if (!a) return;
  if (a.state === "maximized" && !isMobile()) {
    setState(a, "normal");
    return;
  }
  if (a.state !== "minimized") setState(a, "minimized");
  let next = null;
  wins.forEach(function (o) {
    if (o === a || o.state === "minimized") return;
    if (!next || +o.el.style.zIndex > +next.el.style.zIndex) next = o;
  });
  if (next) raise(next, true);
}
document.getElementById("backBtn").addEventListener("click", goBack);
tbNew.addEventListener("click", function () {
  newWindow();
});
tbOv.addEventListener("click", toggleOverview);
tbHelp.addEventListener("click", function () {
  closeCtx();
  toggleHelp();
});

export function handleKey(code) {
  if (code === "Escape") {
    if (runtime.ctxOpen) closeCtx();
    else if (runtime.helpOpen) toggleHelp(false);
    else if (ov.on) exitOverview();
    return;
  }
  if (code === "KeyN") newWindow();
  else if (code === "KeyO") toggleOverview();
  else if (code === "KeyM") {
    const a = activeWin();
    if (a) setState(a, a.state === "minimized" ? "normal" : "minimized");
  } else if (/^Digit[1-9]$/.test(code)) {
    const w = wins[+code.slice(5) - 1];
    if (w) focusWin(w);
  }
}
document.addEventListener("keydown", function (e) {
  if (e.altKey && !e.ctrlKey && !e.metaKey && /^(KeyN|KeyO|KeyM|Digit[1-9])$/.test(e.code)) {
    e.preventDefault();
    handleKey(e.code);
  } else if (e.code === "Escape") {
    handleKey("Escape");
  }
});
