/* features/typing-indicator.js
   Typing indicator */

import { $, input } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { roomReady } from "../network/bootstrap-state.js";
import { network } from "../network/network-api.js";

/* ---------------- typing indicator ---------------- */

export function renderTyping() {
  const names = [...S.typingOthers.keys()];
  const line = $("typingLine");
  let txt = "";
  if (names.length === 1) txt = `${names[0]} is typing`;
  else if (names.length === 2) txt = `${names[0]} and ${names[1]} are typing`;
  else if (names.length > 2) txt = `${names.length} people are typing`;
  line.textContent = txt;
  if (txt) {
    const d = document.createElement("span");
    d.className = "tdots";
    d.innerHTML = "<i></i><i></i><i></i>";
    line.appendChild(d);
  }
}

export function noteTyping(nick) {
  if (!nick) return;
  if (S.typingOthers.has(nick)) clearTimeout(S.typingOthers.get(nick));
  const t = setTimeout(() => {
    S.typingOthers.delete(nick);
    renderTyping();
  }, 3000);
  S.typingOthers.set(nick, t);
  renderTyping();
}

export function clearTypingFor(nick) {
  if (S.typingOthers.has(nick)) {
    clearTimeout(S.typingOthers.get(nick));
    S.typingOthers.delete(nick);
    renderTyping();
  }
}

function sendTyping(state) {
  const packet = { type: "typing", nick: S.nick, state };
  if (roomReady()) {
    network.broadcast(packet).catch(() => {}); // one unified send path, role-agnostic
  }
}

export function stopTypingSelf() {
  clearTimeout(S.typingIdleTimer);
  if (S.typingSelf) {
    S.typingSelf = false;
    sendTyping(false);
  }
}

export function handleTypingSignal() {
  if (!roomReady()) return;
  const hasText = input.value.trim().length > 0;
  if (hasText) {
    if (!S.typingSelf) {
      S.typingSelf = true;
      sendTyping(true);
    }
    clearTimeout(S.typingIdleTimer);
    S.typingIdleTimer = setTimeout(stopTypingSelf, 2500);
  } else {
    stopTypingSelf();
  }
}
