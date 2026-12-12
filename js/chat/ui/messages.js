/* ui/messages.js
   Rendering chat messages, keeping the view pinned to the newest message, the "jump to latest" button */

import { view } from "../core/view-state.js";
import { $, chat } from "../core/dom-refs.js";
import {
  linkify,
  esc,
  pcrFa,
  pcrLoc,
  now,
  replySnippet,
  langAttr,
  pickerHtml,
  bfootHtml,
} from "../core/utils.js";
import { avatarHtml } from "./roster-and-users.js";
import { notifyNew } from "../notifications/title-badge.js";
import { histSave } from "../history/encrypted-history.js";

export function msg(n, t, k = "message", self = false, replyTo = null, mid = null) {
  const d = document.createElement("div");
  const replyHtml =
    replyTo && replyTo.nick
      ? `<div class="replyq">↩ <b>${esc(replyTo.nick)}</b>: ${esc(replySnippet(replyTo.text))}</div>`
      : "";
  if (k === "message") {
    d.className = "msg bubble-row" + (self ? " self" : "");
    d.innerHTML = `<div class="bubble">${replyHtml}<div class="bhead">${avatarHtml(n)}<span class="bnick">${esc(n)}</span></div><div class="btext" dir="auto"${langAttr(t)}>${linkify(esc(t))}</div>${mid ? pickerHtml() : ""}${bfootHtml(mid)}</div>`;
    // replies/reactions target real chat lines only — tag with
    // mid/nick/text so a double-click/double-tap or a reaction click can
    // reference this message
    if (mid) {
      d.dataset.mid = mid;
      d.dataset.nick = n;
      d.dataset.text = t;
      d.tabIndex = 0;
    }
  } else {
    d.className = "msg";
    d.innerHTML = `<div class="tm">${now()}</div><div class="${k}"${langAttr(t)}>${replyHtml}${esc(t)}</div>`;
  }
  const nowD = new Date(),
    dk = nowD.toDateString();
  if (dk !== view.lastDayKey && !view.histRestoring) {
    view.lastDayKey = dk;
    const sep = document.createElement("div");
    sep.className = "daysep";
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const lbl = document.createElement("span");
    lbl.textContent =
      dk === new Date().toDateString()
        ? pcrFa()
          ? "امروز"
          : "Today"
        : dk === y.toDateString()
          ? pcrFa()
            ? "دیروز"
            : "Yesterday"
          : nowD.toLocaleDateString(pcrLoc(true));
    sep.appendChild(lbl);
    chat.appendChild(sep);
  }
  if (k === "message") {
    d.dataset.gnick = n;
    d.dataset.gt = String(Date.now());
    const pv = chat.lastElementChild;
    if (
      pv &&
      pv.classList.contains("bubble-row") &&
      pv.dataset.gnick === n &&
      pv.classList.contains("self") === !!self &&
      Date.now() - +pv.dataset.gt < 120000
    )
      d.classList.add("cont");
  }
  if (view.histRestoring) d.classList.add("old");
  chat.appendChild(d);
  if (self) view.pinned = true;
  else if (!view.pinned && k === "message") view.newCount++;
  stickBottom();
  if (k === "message" && !view.histRestoring) histSave(n, t, self, replyTo, mid);
  if (k === "message" && !self && !view.histRestoring) notifyNew(n, t);
}

/* keep the view pinned to the newest message only if the reader is already at the bottom */
export function stickBottom() {
  if (view.pinned) {
    chat.scrollTop = chat.scrollHeight;
    view.newCount = 0;
  }
  updateJump();
}
export function updateJump() {
  const b = $("jumpBtn");
  if (!b) return;
  b.classList.toggle("show", !view.pinned);
  $("jumpN").textContent = view.newCount ? " " + view.newCount + " new" : "";
}
