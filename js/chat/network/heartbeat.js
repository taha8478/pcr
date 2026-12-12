/* network/heartbeat.js
   Heartbeat, loss detection and rejoin assist */

import { $, sd } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { status } from "../ui/status-bar.js";
import { rid } from "../crypto/auth-proof.js";
import { getConnectedPeers } from "./mesh-registry.js";
import { sendTo } from "./host.js";
import { doLeave } from "../features/leave.js";

/* ---- heartbeat + loss detection + rejoin assist ---- */
const HB_EVERY = 15000,
  HB_DEAD = 45000;
const hbHost = { _lastPong: performance.now() };
let hbGrace = performance.now(),
  hbTimer = null;
function hbAlive(p) {
  return Math.max(p._lastPong || 0, hbGrace);
}
function hbBeat() {
  try {
    if (S.closed) return;
    const now = performance.now();
    if (S.role === "host") {
      for (const p of S.peers.values()) {
        if (!p.connected || p.dc?.readyState !== "open") continue;
        if (!p._lastPong) p._lastPong = now;
        if (now - hbAlive(p) > HB_DEAD) {
          msg("system", `${p.nick}: no response — connection dropped`, "note");
          try {
            p.dc.close();
          } catch {}
          continue;
        }
        const mid = rid();
        S.pingSent.set(mid, { t0: now, hb: true, p, nick: p.nick });
        try {
          sendTo(p, { type: "ping", mid });
        } catch {}
      }
    } else if (S.role === "peer" && S.peerData?.readyState === "open") {
      if (hbHost._dc !== S.peerData) {
        hbHost._dc = S.peerData;
        hbHost._lastPong = now;
      }
      if (now - hbAlive(hbHost) > HB_DEAD) {
        status("bad", "connection lost");
        try {
          S.peerData.close();
        } catch {}
        return;
      }
      const mid = rid();
      S.pingSent.set(mid, { t0: now, hb: true, p: hbHost, nick: "host" });
      try {
        S.peerData.send(JSON.stringify({ type: "ping", mid }));
      } catch {}
    }
    for (const [k, v] of S.pingSent) if (v.hb && now - v.t0 > HB_DEAD * 2) S.pingSent.delete(k);
  } catch {}
}
export function hbShowRtt() {
  if (S.connState !== "ok" || !sd) return;
  let r = null;
  if (S.role === "peer") r = hbHost._rtt;
  else if (S.role === "host") {
    const v = [...S.peers.values()].map(p => p._rtt).filter(x => typeof x === "number");
    if (v.length) r = Math.max(...v);
  }
  if (typeof r === "number") sd.textContent = "● connected · " + r + " ms";
}
function hbStart() {
  if (!hbTimer) hbTimer = setInterval(hbBeat, HB_EVERY);
}
export function hbAfterLoss() {
  setTimeout(() => {
    if (!(S.role === "peer" && !S.peerData && !S.kicked && !S.closed)) return;
    if (getConnectedPeers().length > 0) {
      try {
        status("wait", "host offline · peer-to-peer");
      } catch {}
      msg(
        "system",
        "host went offline — chat keeps working directly between the remaining members (same room key). New people can't join until a host opens a room again; type /rejoin to move to a new host room.",
        "note"
      );
    } else doCycle();
  }, 1500);
}
hbStart();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    hbGrace = performance.now();
    hbHost._lastPong = hbGrace;
    setTimeout(hbBeat, 300);
  }
});
window.addEventListener("online", () => {
  hbGrace = performance.now();
  setTimeout(hbBeat, 500);
});
window.addEventListener("offline", () => {
  try {
    status("wait", "network offline — waiting");
  } catch {}
});

export function doCycle() {
  const prevNick = S.nick,
    prevHostCode = S.hostCode,
    wasPeer = S.role === "peer";
  doLeave();
  $("nick").value = prevNick || "";
  if (wasPeer) {
    $("guestBtn").click();
    $("hostIn").value = prevHostCode || "";
  }
  msg("system", "ready to rejoin — reconnect using the same invite code", "sys");
}
