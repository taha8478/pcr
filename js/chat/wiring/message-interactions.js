/* wiring/message-interactions.js
   Event wiring: reactions, transfer cancel, closing pickers */

import { chat } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { failFileProgress } from "../ui/file-bubbles.js";
import { sendReaction, togglePicker, closeAllPickers } from "../ui/reactions.js";

// reactions: react-btn opens the emoji picker, emoji-opt sends a reaction,
// clicking an existing reaction pill toggles it for you too
chat.addEventListener("click", e => {
  const cancelBtn = e.target.closest(".xfercancel");
  if (cancelBtn) {
    const row = cancelBtn.closest(".msg");
    const xid = row?.dataset.xferId;
    if (xid) {
      if (row.classList.contains("self")) {
        const t = S.outgoingTransfers.get(xid);
        if (t) t.cancelled = true; // the sendFile loop notices this on its next iteration
      } else {
        const t = S.incomingFiles.get(xid);
        S.incomingFiles.delete(xid);
        if (t) clearTimeout(t.timeoutId);
        failFileProgress(row, "transfer cancelled");
      }
    }
    return;
  }

  const reactBtn = e.target.closest(".react-btn");
  if (reactBtn) {
    togglePicker(reactBtn);
    return;
  }

  const emojiOpt = e.target.closest(".emoji-opt");
  if (emojiOpt) {
    const mid = emojiOpt.closest(".msg")?.dataset.mid;
    if (mid) sendReaction(mid, emojiOpt.dataset.emoji);
    closeAllPickers();
    return;
  }

  const pill = e.target.closest(".reaction");
  if (pill) {
    const mid = pill.closest(".msg")?.dataset.mid;
    if (mid) sendReaction(mid, pill.dataset.emoji);
    return;
  }
});

document.addEventListener("click", e => {
  if (!e.target.closest(".picker") && !e.target.closest(".react-btn")) closeAllPickers();
});
