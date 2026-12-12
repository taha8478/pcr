/* ui/dock-autohide.js
   Auto-hide for the dock: while a window covers the dock's area, the dock slides down and fades out (icons fold away one
   after another). It comes back when the pointer touches the bottom edge of the screen or the dock itself, and whenever
   no open window is in its way (all minimized, windows moved up, overview). */

import { host, layer, wins } from "../core/state.js";
import { dockEl } from "../core/ui-refs.js";

const MARGIN = 10; // breathing room around the dock when testing for overlap
const LEAVE_DELAY = 650; // ms the dock stays after the pointer left it
const TOUCH_PEEK = 2800; // ms the dock stays after a tap on the bottom edge

/* thin invisible strip at the bottom centre of the screen; only active while the dock is tucked away */
const zone = document.createElement("div");
zone.id = "dockZone";
zone.setAttribute("aria-hidden", "true");
host.appendChild(zone);

let peeking = false;
let leaveTimer = 0;
let frame = 0;
let settleTimer = 0;

function intersects(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function windowCoversDock() {
  if (!dockEl.classList.contains("on")) return false;
  const w = dockEl.offsetWidth;
  const h = dockEl.offsetHeight;
  const area = {
    left: innerWidth / 2 - w / 2 - MARGIN,
    right: innerWidth / 2 + w / 2 + MARGIN,
    top: innerHeight - 14 - h - MARGIN, // the dock sits 14px above the bottom edge
    bottom: innerHeight,
  };
  return wins.some(win => win.state !== "minimized" && intersects(win.el.getBoundingClientRect(), area));
}

function update() {
  frame = 0;
  const covered = windowCoversDock() && !host.classList.contains("overview");
  const tucked = covered && !peeking;
  dockEl.classList.toggle("tucked", tucked);
  zone.classList.toggle("armed", tucked);
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(update);
  // windows animate when they open / restore, so measure once more when the animation is over
  clearTimeout(settleTimer);
  settleTimer = setTimeout(update, 520);
}

function peek(on, hold = LEAVE_DELAY) {
  clearTimeout(leaveTimer);
  if (on) {
    peeking = true;
    schedule();
  }
  if (!on || hold !== LEAVE_DELAY || !on) {
    leaveTimer = setTimeout(() => {
      peeking = false;
      schedule();
    }, hold);
  }
}

zone.addEventListener("pointerenter", () => peek(true));
zone.addEventListener("pointerleave", () => peek(false));
zone.addEventListener("click", () => {
  peek(true);
  peek(false, TOUCH_PEEK); // touch screens have no hover: a tap shows the dock for a moment
});
dockEl.addEventListener("pointerenter", () => peek(true));
dockEl.addEventListener("pointerleave", () => peek(false));
dockEl.addEventListener("focusin", () => peek(true));
dockEl.addEventListener("focusout", () => peek(false));

/* re-check whenever windows are added / moved / resized / changed state, the dock is re-rendered or overview toggles */
const observer = new MutationObserver(schedule);
observer.observe(layer, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["style", "class"],
});
observer.observe(dockEl, { childList: true });
observer.observe(host, { attributes: true, attributeFilter: ["class"] });
addEventListener("resize", schedule);

schedule();
