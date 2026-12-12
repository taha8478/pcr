/* messaging/reply.js
   Reply to a message */

import { $, input } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { esc, replySnippet } from "../core/utils.js";

/* ---------------- reply (double-click a message) ---------------- */

export function setReplyTarget(mid, nick, text) {
  if (!nick) return;
  S.replyTo = { mid, nick, text: replySnippet(text) };
  $("replyBarText").innerHTML = `replying to <b>${esc(nick)}</b>: ${esc(S.replyTo.text)}`;
  $("replyBar").classList.remove("hidden");
  input.focus();
}

export function cancelReply() {
  S.replyTo = null;
  $("replyBar").classList.add("hidden");
  $("replyBarText").innerHTML = "";
}
