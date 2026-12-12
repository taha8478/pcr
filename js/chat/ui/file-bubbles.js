/* ui/file-bubbles.js
   File / voice-message bubbles: attachment HTML, progress placeholder, finalise / fail */

import { chat } from "../core/dom-refs.js";
import {
  SAFE_IMAGE_MIME,
  SAFE_VIDEO_MIME,
  SAFE_AUDIO_MIME,
  sanitizeMime,
  sanitizeFilename,
} from "../core/validation.js";
import { esc, replySnippet, humanSize, pickerHtml, bfootHtml } from "../core/utils.js";
import { stickBottom } from "./messages.js";
import { avatarHtml } from "./roster-and-users.js";

function attachmentHtml(mime, name, base64, size) {
  mime = sanitizeMime(mime);
  name = sanitizeFilename(name);
  let url = "";
  try {
    if (base64.length > 1500000) {
      const bin = atob(base64),
        u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      url = URL.createObjectURL(new Blob([u8], { type: mime }));
    } else url = `data:${mime};base64,${base64}`;
  } catch {
    url = "";
  }
  if (!url) return `<span class="err">file could not be loaded</span>`;
  if (SAFE_IMAGE_MIME.test(mime)) return `<img class="att-img" src="${esc(url)}" alt="${esc(name)}">`;
  if (SAFE_VIDEO_MIME.test(mime)) return `<video class="att-media" controls src="${esc(url)}"></video>`;
  if (SAFE_AUDIO_MIME.test(mime)) return `<audio class="att-media" controls src="${esc(url)}"></audio>`;
  return `<a class="att-file" href="${esc(url)}" download="${esc(name)}">📎 ${esc(name)} <span class="att-size">${esc(humanSize(size))}</span></a>`;
}

function fileBubbleShell(nick, self, mid, replyTo) {
  const d = document.createElement("div");
  d.className = "msg bubble-row" + (self ? " self" : "");
  const replyHtml =
    replyTo && replyTo.nick
      ? `<div class="replyq">↩ <b>${esc(replyTo.nick)}</b>: ${esc(replySnippet(replyTo.text))}</div>`
      : "";
  d.innerHTML = `<div class="bubble">${replyHtml}<div class="bhead">${avatarHtml(nick)}<span class="bnick">${esc(nick)}</span></div><div class="btext"></div>${mid ? pickerHtml() : ""}${bfootHtml(mid)}</div>`;
  if (mid) {
    d.dataset.mid = mid;
    d.dataset.nick = nick;
    d.tabIndex = 0;
  }
  chat.appendChild(d);
  stickBottom();
  return d;
}

// a file/voice transfer is shown as a live progress placeholder from the
// moment it starts, then morphed in place into the final attachment (or
// an error state) once it finishes — no duplicate message elements
export function renderFileProgress(nick, self, mid, replyTo, label) {
  const d = fileBubbleShell(nick, self, mid, replyTo);
  const btext = d.querySelector(".btext");
  btext.innerHTML = `<div class="xfer"><span class="xferstate">${esc(label)}</span><span class="xferpct">0%</span><div class="xferbar"><div class="xferbarfill" style="width:0%"></div></div><button type="button" class="xfercancel">cancel</button></div>`;
  if (mid) d.dataset.text = `[file] ${label}`;
  return d;
}

export function updateFileProgress(el, pct) {
  if (!el || !el.isConnected) return;
  const clamped = Math.max(0, Math.min(100, pct));
  const pctEl = el.querySelector(".xferpct");
  const fill = el.querySelector(".xferbarfill");
  if (pctEl) pctEl.textContent = Math.round(clamped) + "%";
  if (fill) fill.style.width = clamped + "%";
}

export function finalizeFileProgress(el, nick, base64, mime, name, size) {
  if (!el) return;
  const btext = el.querySelector(".btext");
  if (btext) btext.innerHTML = attachmentHtml(mime, name, base64, size);
  if (el.dataset.mid) el.dataset.text = `[file] ${sanitizeFilename(name)}`;
  stickBottom();
}

export function failFileProgress(el, reason) {
  if (!el) return;
  const btext = el.querySelector(".btext");
  if (btext) btext.innerHTML = `<span class="err">${esc(reason || "transfer failed")}</span>`;
  // no longer a valid target for a reply or a reaction
  delete el.dataset.mid;
  el.removeAttribute("tabindex");
  const picker = el.querySelector(".picker");
  if (picker) picker.remove();
  const react = el.querySelector(".react-btn");
  if (react) react.remove();
}

// kept as a thin convenience wrapper for any one-shot "we already have the
// whole file, just render it" case
function renderFileMessage(nick, base64, mime, name, size, self, replyTo, mid) {
  const d = fileBubbleShell(nick, self, mid, replyTo);
  d.querySelector(".btext").innerHTML = attachmentHtml(mime, name, base64, size);
  if (mid) d.dataset.text = `[file] ${sanitizeFilename(name)}`;
  stickBottom();
  return d;
}
