/* wiring/composer-controls.js
   Event wiring: attach, microphone, reply bar, input events, Enter key, unload */

import { $, input } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { closeAllConnections } from "../network/mesh-registry.js";
import { sendFile } from "../files/send-file.js";
import { mediaRecorder, startVoiceRecording, stopVoiceRecording } from "../media/voice-messages.js";
import { handleTypingSignal } from "../features/typing-indicator.js";
import { cancelReply } from "../messaging/reply.js";
import { cancelEdit } from "../messaging/edit-delete.js";

$("attachBtn").onclick = () => $("fileInput").click();
$("fileInput").addEventListener("change", () => {
  const f = $("fileInput").files && $("fileInput").files[0];
  $("fileInput").value = "";
  if (f) sendFile(f);
});

$("micBtn").onclick = () => {
  if (mediaRecorder && mediaRecorder.state === "recording") stopVoiceRecording();
  else startVoiceRecording();
};

$("replyBarCancel").onclick = () => {
  cancelReply();
  input.focus();
};

input.addEventListener("input", handleTypingSignal);

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 120) + "px";
});
input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !matchMedia("(pointer:coarse)").matches) {
    e.preventDefault();
    const f = $("form");
    if (f.requestSubmit) f.requestSubmit();
    else f.dispatchEvent(new Event("submit", { cancelable: true }));
    return;
  }
  if (e.key === "Escape" && S.editMid) {
    e.preventDefault();
    cancelEdit();
    return;
  }
  if (e.key === "Escape" && S.replyTo) {
    e.preventDefault();
    cancelReply();
  }
});

$("nick").addEventListener("keydown", e => {
  if (e.key === "Enter") $("hostBtn").click();
});

$("hostPassword").addEventListener("keydown", e => {
  if (e.key === "Enter") $("hostBtn").click();
});

$("guestPassword").addEventListener("keydown", e => {
  if (e.key === "Enter") $("verifyHost").click();
});

window.addEventListener("beforeunload", () => {
  S.closed = true;
  closeAllConnections();
});

window.addEventListener("resize", () => {
  /* layout is unit-driven; nothing to recompute */
});
window.addEventListener("orientationchange", () => {
  /* layout is unit-driven; nothing to recompute */
});
