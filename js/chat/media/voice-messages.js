/* media/voice-messages.js
   Recording and sending voice messages */

import { view } from "../core/view-state.js";
import { $ } from "../core/dom-refs.js";
import { msg } from "../ui/messages.js";
import { roomReady, roomNotReadyMessage } from "../network/bootstrap-state.js";
import { sendFile } from "../files/send-file.js";

/* ---------------- voice messages ---------------- */

const MAX_RECORD_SECONDS = 120;
export let mediaRecorder = null,
  mediaChunks = [],
  mediaStream = null,
  recordStartTime = 0;

export function stopMediaStream() {
  if (mediaStream) {
    mediaStream.getTracks().forEach(t => t.stop());
    mediaStream = null;
  }
}

export function setMicUI(active, label) {
  const btn = $("micBtn");
  if (active) {
    btn.classList.add("recording");
    btn.title = "recording… click to stop";
    btn.textContent = label || "⏹ 0s";
  } else {
    btn.classList.remove("recording");
    btn.title = "record a voice message";
    btn.textContent = "🎙";
  }
}

function updateRecordTimer() {
  const secs = Math.floor((Date.now() - recordStartTime) / 1000);
  setMicUI(true, `⏹ ${secs}s`);
  if (secs >= MAX_RECORD_SECONDS) stopVoiceRecording();
}

export async function startVoiceRecording() {
  if (!(navigator.mediaDevices && window.MediaRecorder)) {
    msg("system", "voice recording isn't supported in this browser", "err");
    return;
  }
  if (!roomReady()) {
    msg("system", roomNotReadyMessage(), "err");
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    msg("system", "microphone access was denied or unavailable", "err");
    return;
  }
  let mimeType = "";
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg"]) {
    if (window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(t)) {
      mimeType = t;
      break;
    }
  }
  try {
    mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
  } catch {
    msg("system", "could not start the recorder", "err");
    stopMediaStream();
    return;
  }
  mediaChunks = [];
  mediaRecorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) mediaChunks.push(e.data);
  };
  mediaRecorder.onstop = () => {
    stopMediaStream();
    const blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType || mimeType || "audio/webm" });
    mediaChunks = [];
    mediaRecorder = null;
    if (blob.size === 0) {
      msg("system", "recording was empty — nothing sent", "err");
      return;
    }
    const ext = blob.type.includes("ogg") ? "ogg" : "webm";
    let file;
    try {
      file = new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type });
    } catch {
      file = blob;
      file.name = `voice-${Date.now()}.${ext}`;
    }
    sendFile(file);
  };
  mediaRecorder.start();
  recordStartTime = Date.now();
  setMicUI(true);
  view.recordTimerInterval = setInterval(updateRecordTimer, 500);
}

export function stopVoiceRecording() {
  if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
  clearInterval(view.recordTimerInterval);
  view.recordTimerInterval = null;
  setMicUI(false);
}
