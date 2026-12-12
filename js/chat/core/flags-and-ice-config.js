/* core/flags-and-ice-config.js
   localStorage flags, ICE configuration (IPv6-only, no STUN/TURN), revealing LAN IPs */

import { msg } from "../ui/messages.js";

/*
 * IPv6-only: no STUN, no TURN, no ICE servers of any kind. Every device
 * uses the IPv6 address it already has (public 2xxx/3xxx or ULA fdxx), so
 * nothing has to be discovered through a third party.
 */

export function loadFlag(k) {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
}
export function saveFlag(k, v) {
  try {
    localStorage.setItem(k, v ? "1" : "0");
  } catch {}
}
function loadFlagOn(k) {
  try {
    const v = localStorage.getItem(k);
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}
export function getIceConfig() {
  return { iceServers: [], iceCandidatePoolSize: 0 };
}

export function getGatherTimeout() {
  return 4000;
}

// Chrome/Firefox hide LAN IPs behind mDNS (.local) names until the page has
// media permission; those names only resolve on the same LAN. Asking for the
// microphone once exposes the real addresses (the stream is stopped at once).
export async function revealLocalIps() {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
    msg(
      "system",
      "this browser can't request media permission — your real IPv6 address stays hidden" +
        (window.isSecureContext
          ? ""
          : " (page isn't a secure context: open it as a local file, localhost or https)"),
      "err"
    );
    return false;
  }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    st.getTracks().forEach(t => t.stop());
    msg("system", "microphone permission granted — new connections will use your real IPv6 address", "note");
    return true;
  } catch {
    msg(
      "system",
      "microphone permission denied — your IPv6 address stays hidden behind a .local name, so connections will not work",
      "err"
    );
    return false;
  }
}
