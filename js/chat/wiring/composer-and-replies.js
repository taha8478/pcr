/* wiring/composer-and-replies.js
   Event wiring: send form, double-click / double-tap to reply */

import { $, chat, input } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { sendPublic } from "../messaging/send.js";
import { stopTypingSelf } from "../features/typing-indicator.js";
import { setReplyTarget, cancelReply } from "../messaging/reply.js";
import { doEdit } from "../messaging/edit-delete.js";
import { command } from "../commands/command-parser.js";

$("form").onsubmit = e => {
  e.preventDefault();
  const t = input.value;
  if (!t.trim()) return;
  input.value = "";
  input.style.height = "auto";
  if (S.editMid) {
    const em = S.editMid;
    S.editMid = null;
    input.placeholder = S.editPh || "";
    doEdit(em, t.trim());
    return;
  }

  if (command(t)) {
    cancelReply();
    stopTypingSelf();
    return;
  }
  sendPublic(t.trim(), false);
};

// double-click a chat message to reply to it
chat.addEventListener("dblclick", e => {
  if (e.target.closest("button, a, video, audio")) return;
  const el = e.target.closest(".msg");
  if (!el || !el.dataset.mid) return;
  setReplyTarget(el.dataset.mid, el.dataset.nick, el.dataset.text);
});

// double-tap on touch devices (dblclick doesn't fire reliably on mobile)
(function () {
  let lastTapEl = null,
    lastTapAt = 0;
  chat.addEventListener(
    "touchend",
    e => {
      if (e.target.closest("button, a, video, audio, .picker, .reaction")) return;
      const el = e.target.closest(".msg");
      if (!el || !el.dataset.mid) return;
      const t = Date.now();
      if (lastTapEl === el && t - lastTapAt < 350) {
        e.preventDefault();
        setReplyTarget(el.dataset.mid, el.dataset.nick, el.dataset.text);
        lastTapEl = null;
        lastTapAt = 0;
      } else {
        lastTapEl = el;
        lastTapAt = t;
      }
    },
    { passive: false }
  );
})();
