/* ui/window-state.js
   Window state machine (talks to the host page that owns the floating window) */

import { view } from "../core/view-state.js";
import { $, chat, input, appEl } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { updateJump } from "./messages.js";
import { doLeave } from "../features/leave.js";

/* ---------------- window state machine ---------------- */

export let winState = "normal";

/* This chat runs inside its own floating window frame; the host page owns
   position, size, stacking, minimize/maximize and closing. */
export const postHost = o => {
  try {
    parent.postMessage(Object.assign({ pcr: 1 }, o), "*");
  } catch {}
};

function setWinState(state) {
  postHost({ t: "req", state }); // host applies it, then confirms with "setstate"
}

export function postMeta() {
  try {
    postHost({
      t: "meta",
      conn: S.connState || "wait",
      nick: S.nick || "",
      role: S.role || "",
      unread: view.unreadCount,
    });
  } catch {}
}

window.addEventListener("message", e => {
  if (e.source !== parent) return;
  const d = e.data;
  if (!d || d.pcr !== 1) return;
  if (d.t === "setstate") {
    winState = d.state;
    document.documentElement.classList.toggle("minw", d.state === "minimized");
    if (d.state === "normal") {
      input.focus();
      view.unreadCount = 0;
      postMeta();
    }
  } else if (d.t === "mute") {
    S.muted = !!d.v;
  } else if (d.t === "closereq") {
    closeWindow();
  }
});
window.addEventListener(
  "pointerdown",
  () => {
    postHost({ t: "focus" });
    if (view.unreadCount) {
      view.unreadCount = 0;
      postMeta();
    }
  },
  true
);
window.addEventListener("focus", () => {
  postHost({ t: "focus" });
  if (view.unreadCount) {
    view.unreadCount = 0;
    postMeta();
  }
});

/* keyboard shortcuts are handled by the host page (Alt+N new chat, Alt+O overview, Alt+M minimize, Alt+1..9 switch) */
window.addEventListener("keydown", e => {
  if (e.altKey && !e.ctrlKey && !e.metaKey && /^(KeyN|KeyO|KeyM|Digit[1-9])$/.test(e.code)) {
    e.preventDefault();
    postHost({ t: "key", code: e.code });
  } else if (e.code === "Escape") {
    postHost({ t: "key", code: "Escape" });
  }
});
$("form").addEventListener(
  "submit",
  () => {
    view.pinned = true;
  },
  true
);

/* side panel: slide-in drawer in the narrow (phone) layout */
function toggleDrawer(force) {
  const on = typeof force === "boolean" ? force : !appEl.classList.contains("drawer");
  appEl.classList.toggle("drawer", on);
  $("btnSide").setAttribute("aria-expanded", String(on));
}
$("btnSide").addEventListener("click", e => {
  e.stopPropagation();
  toggleDrawer();
});
$("drawerDim").addEventListener("click", () => toggleDrawer(false));
window.addEventListener("keydown", e => {
  if (e.code === "Escape") toggleDrawer(false);
});

/* tell the host when the on-screen keyboard is probably open (so it can hide the bottom strip) */
let kbTimer = 0;
const isTextField = el => !!(el && el.matches && el.matches("input,textarea"));
window.addEventListener("focusin", e => {
  if (isTextField(e.target)) {
    clearTimeout(kbTimer);
    postHost({ t: "kb", on: true });
  }
});
window.addEventListener("focusout", () => {
  clearTimeout(kbTimer);
  kbTimer = setTimeout(() => postHost({ t: "kb", on: isTextField(document.activeElement) }), 180);
});
chat.addEventListener(
  "scroll",
  () => {
    view.pinned = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
    if (view.pinned) view.newCount = 0;
    updateJump();
  },
  { passive: true }
);
$("jumpBtn").addEventListener("click", () => {
  view.pinned = true;
  view.newCount = 0;
  chat.scrollTo({ top: chat.scrollHeight, behavior: "smooth" });
  updateJump();
});
postMeta();

export function closeWindow() {
  try {
    doLeave();
  } catch (err) {}
  setTimeout(() => postHost({ t: "close" }), 150);
}

export function toggleMin() {
  setWinState(winState === "minimized" ? "normal" : "minimized");
}

export function toggleMax() {
  setWinState(winState === "maximized" ? "normal" : "maximized");
}
