/* ui/reactions.js
   Emoji reactions: apply, send, render, picker */

import { chat } from "../core/dom-refs.js";
import { REACTION_EMOJIS } from "../core/constants.js";
import { S } from "../core/state.js";
import { isSafeMid } from "../core/utils.js";
import { msg } from "./messages.js";
import { roomReady, roomNotReadyMessage } from "../network/bootstrap-state.js";
import { rid } from "../crypto/auth-proof.js";
import { network } from "../network/network-api.js";

/* ---------------- emoji reactions ---------------- */

export function applyReaction(m) {
  const mid = m && m.mid,
    emoji = m && m.emoji,
    nick = String((m && m.nick) || "");
  if (!isSafeMid(mid) || !REACTION_EMOJIS.includes(emoji) || !nick) return;
  // reaction is direct-only data-plane traffic (network.broadcast(),
  // never Host relay) — this dedup guards against ordinary duplicate
  // delivery (e.g. a retried/duplicated packet), not a dual relay path,
  // so a repeat delivery can't flip the toggle back off
  if (m.rid && isSafeMid(m.rid)) {
    if (S.seenReactionIds.has(m.rid)) return;
    S.seenReactionIds.add(m.rid);
  }
  let byEmoji = S.reactions.get(mid);
  if (!byEmoji) {
    byEmoji = new Map();
    S.reactions.set(mid, byEmoji);
  }
  let who = byEmoji.get(emoji);
  if (!who) {
    who = new Set();
    byEmoji.set(emoji, who);
  }
  if (who.has(nick)) who.delete(nick);
  else who.add(nick);
  if (who.size === 0) byEmoji.delete(emoji);
  if (byEmoji.size === 0) S.reactions.delete(mid);
  renderReactionsFor(mid);
}

export function sendReaction(mid, emoji) {
  if (!isSafeMid(mid) || !REACTION_EMOJIS.includes(emoji)) return;
  const packet = { type: "reaction", mid, emoji, nick: S.nick, rid: rid() };
  if (roomReady()) {
    applyReaction(packet);
    network.broadcast(packet).catch(() => {}); // one unified send path, role-agnostic
  } else {
    msg("system", roomNotReadyMessage(), "err");
  }
}

function renderReactionsFor(mid) {
  const row = chat.querySelector(`.msg[data-mid="${mid}"]`);
  const bubble = row?.querySelector(".bubble");
  if (!bubble) return;
  const bfoot = bubble.querySelector(".bfoot");
  let box = bubble.querySelector(".reactions");
  const byEmoji = S.reactions.get(mid);
  if (!byEmoji || byEmoji.size === 0) {
    if (box) box.remove();
    return;
  }
  if (!box) {
    box = document.createElement("div");
    box.className = "reactions";
    bubble.insertBefore(box, bfoot);
  }
  const prevCounts = box._prev || {},
    curCounts = {};
  box.innerHTML = "";
  for (const [emoji, who] of byEmoji) {
    const pill = document.createElement("span");
    curCounts[emoji] = who.size;
    pill.className =
      "reaction" + (who.has(S.nick) ? " mine" : "") + (prevCounts[emoji] !== who.size ? " pop" : "");
    pill.dataset.emoji = emoji;
    pill.title = [...who].join(", ");
    pill.textContent = `${emoji} ${who.size}`;
    box.appendChild(pill);
  }
  box._prev = curCounts;
}

export function togglePicker(btn) {
  const picker = btn.closest(".bubble")?.querySelector(".picker");
  if (!picker) return;
  const wasHidden = picker.classList.contains("hidden");
  closeAllPickers();
  if (wasHidden) picker.classList.remove("hidden");
}

export function closeAllPickers() {
  chat.querySelectorAll(".picker").forEach(p => p.classList.add("hidden"));
}
