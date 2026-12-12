/* features/export-search.js
   Export the chat, search in the chat */

import { chat } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";

/* ---------------- export / search ---------------- */

export function exportChat() {
  const lines = [];
  chat.querySelectorAll(".msg").forEach(el => {
    const tm = el.querySelector(".tm")?.textContent || el.querySelector(".btime")?.textContent || "";
    let text;
    if (el.classList.contains("bubble-row")) {
      const nick = el.querySelector(".bnick")?.textContent || "";
      const body = el.querySelector(".btext")?.textContent || "";
      text = `${nick}: ${body}`;
    } else {
      text = el.querySelector(".sys, .err, .note, .pm, .me-action")?.textContent || "";
    }
    lines.push(`[${tm}] ${text}`);
  });
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `private-chat-${(S.room || "session").replace(/[^a-z0-9_-]/gi, "") || "session"}-${Date.now()}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  msg("system", "chat exported to a .txt file", "sys");
}

function clearSearchHighlights() {
  chat.querySelectorAll(".search-hit").forEach(el => el.classList.remove("search-hit"));
}

export function searchChat(term) {
  clearSearchHighlights();
  const q = String(term || "")
    .trim()
    .toLowerCase();
  if (!q) {
    msg("system", "usage: /search <term>", "err");
    return;
  }
  let count = 0,
    first = null;
  chat.querySelectorAll(".msg").forEach(el => {
    const textEl = el.querySelector(".btext") || el.querySelector(".sys, .err, .note, .pm, .me-action");
    const text = (textEl?.textContent || "").toLowerCase();
    if (text.includes(q)) {
      el.classList.add("search-hit");
      count++;
      if (!first) first = el;
    }
  });
  if (first) first.scrollIntoView({ block: "center" });
  msg(
    "system",
    count ? `found ${count} matching message(s) — highlighted below` : "no matching messages found",
    "sys"
  );
  clearTimeout(S.searchClearTimer);
  S.searchClearTimer = setTimeout(clearSearchHighlights, 6000);
}
