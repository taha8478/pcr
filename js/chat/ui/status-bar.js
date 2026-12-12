/* ui/status-bar.js
   Status bar and system blocks */

import { $, sd, stext } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "./messages.js";
import { postMeta } from "./window-state.js";

export function sysBlock(lines) {
  for (const l of lines) msg("system", l, "sys");
}

export function status(k, t) {
  const prevState = S.connState;
  S.connState = k;
  const cd = $("cdot");
  if (cd) cd.className = "cdot " + k;
  if (k === "ok" && prevState !== "ok") {
    try {
      navigator.vibrate && navigator.vibrate(30);
    } catch {}
  }
  try {
    postMeta();
  } catch {}
  sd.className = k;
  sd.textContent = "● " + ({ ok: "connected", wait: "waiting", bad: "offline" }[k] || k);
  stext.textContent = t;
}
