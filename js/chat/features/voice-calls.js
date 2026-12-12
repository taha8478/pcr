/* features/voice-calls.js
   1:1 voice calls (signalling rides the encrypted DM channel) */

import { getIceConfig } from "../core/flags-and-ice-config.js";
import { MAX_MSG } from "../core/constants.js";
import { msg } from "../ui/messages.js";
import { findUser } from "../ui/roster-and-users.js";
import { packCode, unpackCode } from "../crypto/encoding-and-codes.js";
import { beep } from "../notifications/sound.js";
import { sendDm } from "../messaging/direct-messages.js";

/* ---- 1:1 voice calls. Signaling rides the existing end-to-end encrypted DM channel ---- */
export const CALL_PFX = "\u0001CALL:";
let call = null,
  pendingCall = null;
function callEndLocal(note) {
  if (call) {
    try {
      call.pc.close();
    } catch {}
    try {
      call.stream.getTracks().forEach(t => t.stop());
    } catch {}
    try {
      call.audio.remove();
    } catch {}
    call = null;
  }
  pendingCall = null;
  if (note) msg("system", note, "sys");
}
function callWaitIce(pc) {
  return new Promise(res => {
    if (pc.iceGatheringState === "complete") return res();
    const t = setTimeout(done, 5000);
    function done() {
      clearTimeout(t);
      pc.removeEventListener("icegatheringstatechange", chk);
      res();
    }
    function chk() {
      if (pc.iceGatheringState === "complete") done();
    }
    pc.addEventListener("icegatheringstatechange", chk);
  });
}
async function callSend(nick, obj) {
  const code = await packCode(obj),
    text = CALL_PFX + code;
  if (text.length > MAX_MSG) throw new Error("signal too large");
  await sendDm(nick, text);
}
async function callMake(nick) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  const pc = new RTCPeerConnection(getIceConfig());
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.style.display = "none";
  document.body.appendChild(audio);
  stream.getTracks().forEach(t => pc.addTrack(t, stream));
  pc.ontrack = e => {
    audio.srcObject = e.streams[0];
    audio.play().catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    if (!call || call.pc !== pc) return;
    const st = pc.connectionState;
    if (st === "connected") msg("system", "📞 call connected with " + nick + " — /hangup to end", "sys");
    else if (st === "failed") callEndLocal("call failed — no network path between you two");
    else if (st === "closed") callEndLocal("call ended");
  };
  call = { pc, stream, audio, nick };
  return pc;
}
export async function startCall(nick) {
  nick = String(nick || "").trim();
  if (!nick) {
    msg("system", "usage: /call <user>", "err");
    return;
  }
  if (call || pendingCall) {
    msg("system", "you are already in a call", "err");
    return;
  }
  if (!findUser(nick)) {
    msg("system", "user not found", "err");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    msg("system", "microphone is not available here", "err");
    return;
  }
  try {
    const pc = await callMake(nick);
    await pc.setLocalDescription(await pc.createOffer());
    await callWaitIce(pc);
    await callSend(nick, { k: "offer", sdp: pc.localDescription.sdp });
    msg("system", "📞 calling " + nick + "… they need to type /answer", "sys");
  } catch {
    callEndLocal("could not start the call (microphone blocked, or no direct connection to that user yet)");
  }
}
export async function answerCall() {
  if (!pendingCall) {
    msg("system", "no incoming call", "err");
    return;
  }
  const pc0 = pendingCall;
  pendingCall = null;
  try {
    const pc = await callMake(pc0.from);
    await pc.setRemoteDescription({ type: "offer", sdp: pc0.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await callWaitIce(pc);
    await callSend(pc0.from, { k: "answer", sdp: pc.localDescription.sdp });
  } catch {
    callEndLocal("could not answer the call");
  }
}
export function declineOrHangup() {
  if (pendingCall) {
    const f = pendingCall.from;
    pendingCall = null;
    callSend(f, { k: "decline" }).catch(() => {});
    msg("system", "call declined", "sys");
    return;
  }
  if (call) {
    const n = call.nick;
    callSend(n, { k: "hangup" }).catch(() => {});
    callEndLocal("call ended");
    return;
  }
  msg("system", "no active call", "err");
}
export function handleCallText(from, text) {
  if (!text.startsWith(CALL_PFX)) return false;
  (async () => {
    try {
      const o = await unpackCode(text.slice(CALL_PFX.length));
      if (!o || typeof o.k !== "string") return;
      const same = call && call.nick.toLowerCase() === from.toLowerCase();
      if (o.k === "offer" && typeof o.sdp === "string" && o.sdp.length < 8000) {
        if (call || pendingCall) {
          callSend(from, { k: "busy" }).catch(() => {});
          return;
        }
        pendingCall = { from, sdp: o.sdp };
        msg("system", "📞 incoming call from " + from + " — type /answer to accept or /decline", "sys");
        beep();
        setTimeout(() => {
          if (pendingCall && pendingCall.sdp === o.sdp) {
            pendingCall = null;
            msg("system", "missed call from " + from, "sys");
          }
        }, 45000);
      } else if (
        o.k === "answer" &&
        same &&
        typeof o.sdp === "string" &&
        o.sdp.length < 8000 &&
        !call.pc.remoteDescription
      ) {
        await call.pc.setRemoteDescription({ type: "answer", sdp: o.sdp });
      } else if (o.k === "busy" && same) callEndLocal(from + " is busy");
      else if (o.k === "decline" && same) callEndLocal(from + " declined the call");
      else if (o.k === "hangup") {
        if (same) callEndLocal(from + " ended the call");
        else if (pendingCall && pendingCall.from.toLowerCase() === from.toLowerCase()) {
          pendingCall = null;
          msg("system", "missed call from " + from, "sys");
        }
      }
    } catch {}
  })();
  return true;
}
