/* a11y/dialog-focus-trap.js
   Dialog accessibility for the chat window:
   - while a dialog is open the content behind it (#work, #status) becomes inert, so neither Tab nor screen readers reach it;
   - the title bar (#bar: close / minimise / maximise) stays usable, the dialogs start below it;
   - Tab / Shift+Tab are kept inside the top-most dialog, Esc closes the QR overlays;
   - focus moves into a dialog when it opens and goes back to where it was when it closes.

   (In the original single file this script never ran inside chat windows; this is a rewritten, working version.) */

const DIALOG_IDS = ["qrScanOverlay", "qrShowOverlay", "permGate", "modal"]; // later entries sit lower in the stack
const BACKGROUND_IDS = ["work", "status"]; // everything except the title bar

const dialogs = DIALOG_IDS.map(id => document.getElementById(id)).filter(Boolean);
const background = BACKGROUND_IDS.map(id => document.getElementById(id)).filter(Boolean);
const wasOpen = new Map();
const focusBefore = new Map();
let current = null;

const isOpen = el =>
  !el.classList.contains("hide") && !el.classList.contains("hidden") && el.getClientRects().length > 0;
const panelOf = el => el.querySelector(".card, .qrbox") || el;

function focusables(root) {
  const selector = "a[href], button, input, select, textarea, summary, [tabindex]";
  return [...root.querySelectorAll(selector)].filter(
    n =>
      !n.disabled &&
      n.getAttribute("tabindex") !== "-1" &&
      n.type !== "hidden" &&
      n.getClientRects().length > 0
  );
}

function sync() {
  let top = null;
  let restore = null;

  for (const el of dialogs) {
    const open = isOpen(el);
    if (open && !wasOpen.get(el.id)) focusBefore.set(el.id, document.activeElement);
    if (!open && wasOpen.get(el.id)) {
      restore = focusBefore.get(el.id);
      focusBefore.delete(el.id);
    }
    wasOpen.set(el.id, open);
    if (open && !top) top = el;
  }

  for (const el of dialogs) el.inert = isOpen(el) && el !== top; // dialogs under the top one
  for (const el of background) el.inert = !!top; // the page behind

  try {
    if (top && top !== current) {
      if (restore && restore.isConnected && top.contains(restore)) restore.focus({ preventScroll: true });
      else if (!panelOf(top).contains(document.activeElement)) panelOf(top).focus({ preventScroll: true });
    } else if (!top && current && restore && restore.isConnected && restore !== document.body) {
      restore.focus({ preventScroll: true });
    }
  } catch {
    /* focusing is best-effort */
  }

  current = top;
}

if (window.MutationObserver) {
  const observer = new MutationObserver(sync);
  for (const el of dialogs) observer.observe(el, { attributes: true, attributeFilter: ["class"] });
}

document.addEventListener(
  "keydown",
  e => {
    if (!current) return;

    if (e.key === "Escape" && current.id.startsWith("qr")) {
      const closeBtn = current.querySelector(".qrclose");
      if (closeBtn) {
        e.preventDefault();
        closeBtn.click();
      }
      return;
    }
    if (e.key !== "Tab") return;

    const panel = panelOf(current);
    const items = focusables(panel);
    const active = document.activeElement;
    if (!items.length) {
      e.preventDefault();
      panel.focus();
      return;
    }

    const first = items[0];
    const last = items[items.length - 1];
    if (!panel.contains(active) || active === panel) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  },
  true
);

sync();
addEventListener("load", sync);
