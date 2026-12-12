/* ui/clipboard.js
   Copy-to-clipboard helpers (with the host-page fallback) */

import { msg } from "./messages.js";
import { postHost } from "./window-state.js";

function legacyCopy(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function hostCopy(text) {
  // ask the page that holds this window to copy for us
  return new Promise(resolve => {
    const id = Math.random().toString(36).slice(2);
    const onMsg = e => {
      if (e.source !== parent) return;
      const d = e.data;
      if (d && d.pcr === 1 && d.t === "copied" && d.id === id) {
        clearTimeout(tm);
        window.removeEventListener("message", onMsg);
        resolve(!!d.ok);
      }
    };
    const tm = setTimeout(() => {
      window.removeEventListener("message", onMsg);
      resolve(false);
    }, 1500);
    window.addEventListener("message", onMsg);
    postHost({ t: "copy", id, text });
  });
}

export async function copyText(text, el, original) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {}
  if (!ok) ok = legacyCopy(text);
  if (!ok) ok = await hostCopy(text);
  if (ok) {
    el.textContent = "copied";
    setTimeout(() => (el.textContent = original), 1000);
  } else {
    msg(
      "system",
      "clipboard access failed — copy the code manually (type /perms to check permissions)",
      "err"
    );
  }
}
