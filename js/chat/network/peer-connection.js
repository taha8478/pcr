/* network/peer-connection.js
   RTCPeerConnection factories, IPv6 status notes, waiting for ICE gathering */

import { getIceConfig, getGatherTimeout } from "../core/flags-and-ice-config.js";
import { MESH_STATE } from "../core/constants.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { sysBlock, status } from "../ui/status-bar.js";
import { bootstrapLog, setPath } from "./bootstrap-state.js";
import {
  getBootstrapIceStats,
  initBootstrapDiag,
  buildBootstrapDiagnosticReport,
  setModalBootstrapStatus,
  renderBootstrapDiagnostics,
} from "../diagnostics/ice-diagnostics.js";
import { connectedCount, meshSetState } from "./mesh-registry.js";

export function newPC(diagMeta) {
  const pc = new RTCPeerConnection(getIceConfig());
  const diag = diagMeta ? initBootstrapDiag(pc, diagMeta) : null;

  pc.onicecandidate = e => {
    if (e.candidate) setPath("gathering ICE candidates…");
  };

  pc.oniceconnectionstatechange = () => {
    const s = pc.iceConnectionState;
    bootstrapLog("ice-connection-state", { role: S.role, pid: diag?.pid, iceConnectionState: s });
    renderBootstrapDiagnostics();
    if (s === "checking") {
      setPath("checking direct network path…");
      status("wait", "checking direct connection");
      setModalBootstrapStatus("checking direct network path…", "");
    } else if (s === "connected" || s === "completed") {
      setPath("direct WebRTC path");
      status("ok", S.role === "host" ? `${connectedCount()} peer(s) connected` : "direct connection to host");
      setModalBootstrapStatus("direct connection established ✓", "ok");
      // grab a stats sample right now rather than waiting up
      // to 1.5s for the next poll tick — the selected pair is typically
      // known right around this transition, and the poller may stop
      // itself (DataChannel opening) before its next scheduled tick.
      if (diag && S.bootstrapDiag === diag) {
        getBootstrapIceStats(pc).then(stats => {
          if (S.bootstrapDiag === diag) {
            diag.lastStats = stats;
            renderBootstrapDiagnostics();
          }
        });
      }
    } else if (s === "disconnected") {
      setPath("connection temporarily disconnected");
      status("wait", "connection interrupted");
      setModalBootstrapStatus("connection temporarily interrupted — attempting to recover…", "");
    } else if (s === "failed") {
      setPath("direct path failed");
      status("bad", "Host↔Peer ICE connection failed");
      bootstrapLog("BOOTSTRAP-ICE-FAILURE", {
        role: S.role,
        pid: diag?.pid,
        iceConnectionState: pc.iceConnectionState,
        connectionState: pc.connectionState,
        iceGatheringState: pc.iceGatheringState,
      });
      msg(
        "system",
        "Host↔Peer ICE connection failed. Check Bootstrap Diagnostics (left sidebar) to see which ICE candidate types were available and whether a candidate pair was selected — that tells you whether it's a NAT/firewall issue, a missing candidate type, or something else, instead of guessing.",
        "err"
      );
      sysBlock(buildBootstrapDiagnosticReport().split("\n"));
      setModalBootstrapStatus(
        'ICE connection failed — no direct WebRTC path could be established. Open Bootstrap Diagnostics in the sidebar (or use "copy diagnostics") to see why.',
        "err"
      );
      msg(
        "system",
        "tip: type /nettest to check this device's IPv6 — both sides need a usable IPv6 address (public, or private fdxx on the same network)",
        "note"
      );
    } else if (s === "closed") {
      setPath("closed");
    }
  };

  pc.onconnectionstatechange = () => {
    bootstrapLog("connection-state", { role: S.role, pid: diag?.pid, connectionState: pc.connectionState });
    renderBootstrapDiagnostics();
    if (pc.connectionState === "failed") {
      status("bad", "Host↔Peer ICE connection failed");
    }
  };

  return pc;
}

// newPC() above drives the single global
// connection status bar / setPath() text — that's correct for the one
// primary Host<->Peer bootstrap connection, but a mesh peer<->peer
// connection is just one of potentially several concurrent links and
// must NOT be allowed to overwrite that shared UI state (a single mesh
// peer failing would otherwise make the whole app look disconnected).
// This factory wires ICE/connection-state changes into the per-peer
// S.mesh entry instead, via meshSetState(), which only updates that
// peer's own status glyph in the user list.
export function newMeshPC(participantId) {
  const pc = new RTCPeerConnection(getIceConfig());

  pc.oniceconnectionstatechange = () => {
    const s = pc.iceConnectionState;
    if (s === "checking") meshSetState(participantId, MESH_STATE.CONNECTING);
    else if (s === "disconnected") meshSetState(participantId, MESH_STATE.DISCONNECTED);
    else if (s === "failed") {
      bootstrapLog("mesh-connection-failed", { role: S.role, target: participantId, iceConnectionState: s });
      meshSetState(participantId, MESH_STATE.FAILED);
    } else if (s === "closed") meshSetState(participantId, MESH_STATE.CLOSED);
    // "connected"/"completed" is intentionally left to dc.onopen in
    // wireMeshChannel() — that's the more precise signal that the
    // DataChannel is actually usable, not just that ICE succeeded.
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") {
      bootstrapLog("mesh-connection-failed", {
        role: S.role,
        target: participantId,
        connectionState: pc.connectionState,
      });
      meshSetState(participantId, MESH_STATE.FAILED);
    }
  };

  return pc;
}

export const ICE_CAND_RE = /^(?:a=)?candidate:\S+ \d+ \S+ \d+ (\S+) \d+ typ /;
export function ipv6IsGlobal(a) {
  a = String(a || "").toLowerCase();
  return a.includes(":") && /^(?:[23]|f[cd])/.test(a); // public or ULA
}
function sdpHasGlobalIpv6(sdp) {
  for (const line of String(sdp || "").split(/\r?\n/)) {
    const m = ICE_CAND_RE.exec(line);
    if (m && ipv6IsGlobal(m[1])) return true;
  }
  return false;
}
function sdpHasMdnsHost(sdp) {
  return /^a=candidate:\S+ \d+ \S+ \d+ \S+\.local \d+ typ /m.test(String(sdp || ""));
}
// Tells the user, once per bootstrap attempt, whether this device offered a public IPv6 address.
export function noteIpv6Status(pc) {
  try {
    const sdp = (pc.localDescription && pc.localDescription.sdp) || "";
    if (sdpHasGlobalIpv6(sdp)) {
      msg("system", "IPv6 address found — a direct link is possible if the other side has IPv6 too", "note");
    } else if (sdpHasMdnsHost(sdp)) {
      msg(
        "system",
        "your addresses are hidden behind .local names, so IPv6 can't be used — allow microphone access (reveal real local IP) and try again",
        "note"
      );
    } else {
      msg(
        "system",
        "no usable IPv6 address on this network — this app only works over IPv6, so turn IPv6 on in your router (or ask your ISP) and try again",
        "note"
      );
    }
  } catch {}
}

export async function waitForIce(pc, timeout = getGatherTimeout()) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise(resolve => {
    let done = false,
      grace = null,
      gotV6 = false;
    const finish = timedOut => {
      if (done) return;
      done = true;
      pc.removeEventListener("icegatheringstatechange", onState);
      pc.removeEventListener("icecandidate", onCand);
      clearTimeout(timer);
      clearTimeout(grace);
      if (timedOut) {
        bootstrapLog("ice-gathering-timeout", { role: S.role, iceGatheringState: pc.iceGatheringState });
        msg("system", "ICE gathering timed out; continuing with currently gathered candidates", "note");
      }
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === "complete") finish(false);
    };
    // an IPv6 candidate is enough for a direct link: stop waiting shortly after it shows up
    const onCand = e => {
      if (gotV6 || !e.candidate) return;
      const m = ICE_CAND_RE.exec(e.candidate.candidate || "");
      if (m && ipv6IsGlobal(m[1])) {
        gotV6 = true;
        bootstrapLog("ipv6-candidate-found", { role: S.role });
        clearTimeout(grace);
        grace = setTimeout(() => finish(false), 500);
      }
    };
    const timer = setTimeout(() => finish(true), timeout);
    pc.addEventListener("icegatheringstatechange", onState);
    pc.addEventListener("icecandidate", onCand);
  });
}
