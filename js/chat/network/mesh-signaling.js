/* network/mesh-signaling.js
   Peer↔peer signalling relayed through the host (mesh offers / answers) */

import { NETWORK_PROTOCOL_VERSION, MESH_STATE } from "../core/constants.js";
import { validatePacket } from "../core/validation.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { bootstrapLog, bootstrapReady } from "./bootstrap-state.js";
import { renderUsers } from "../ui/roster-and-users.js";
import { desc } from "./ipv6-filter.js";
import { newMeshPC, waitForIce } from "./peer-connection.js";
import { meshEntry, meshEnsureEntry, meshSetState } from "./mesh-registry.js";
import { network } from "./network-api.js";
import { sendTo } from "./host.js";
import { renderPeerList } from "./host-messages.js";

/* ---------------- real peer<->peer signaling, relayed via Host ----------------
   Bootstrapping the very first Host<->Peer connection uses manual codes
   (invite code / reply code / confirmation code / QR) because no live channel
   exists yet. But once a peer has an open DataChannel to the Host, that
   channel can carry live SDP relay for a *different* pair of peers who
   both already have their own Host channel — that's exactly the "A→Host,
   Host→B, B→Host, Host→A, signaling only" path from the migration spec.
   The Host never inspects or needs to understand the SDP; it only checks
   that the claimed sender matches the channel it arrived on and forwards
   it to the named recipient. Host<->Peer edges themselves are already a
   direct connection (the bootstrap one) and don't go through this path. */

// each connection attempt gets its own random id so a
// delayed mesh-offer/mesh-answer from an attempt we've since torn down
// and replaced can be recognized as stale and ignored, instead of
// possibly being applied to a newer, unrelated connection attempt.
export function meshSignalPacket(kind, toId, sdpDesc, attempt) {
  return {
    type: "mesh-signal",
    kind,
    from: S.id,
    to: toId,
    desc: sdpDesc,
    attempt,
    v: NETWORK_PROTOCOL_VERSION,
  };
}

// A peer's only live channel before the direct A<->B DataChannel exists
// is its own connection to the Host, so that's always the send path here.
//
// this used to silently DROP the packet when
// bootstrapReady() was false — e.g. a "peer-key" for a newly-joined
// participant can arrive (and trigger network.connectPeer(), which sets
// the mesh entry to SIGNALING/CONNECTING before its offer is even built)
// before our own room has finished reaching READY. The offer would never
// be sent, network.connectPeer() would then refuse to retry because the
// entry was already "CONNECTING", and the mesh link would be stuck
// forever. Now: queue the packet (flushed by flushMeshSignalQueue() the
// moment we reach READY) instead of dropping it, and any send that DOES
// throw immediately flips the target's mesh state to FAILED so the
// existing auto-reconnect (scheduleMeshReconnect) picks it back up
// instead of leaving it wedged in SIGNALING/CONNECTING.
export function sendMeshSignal(packet) {
  if (S.role !== "peer") return false;
  if (bootstrapReady()) {
    try {
      S.peerData.send(JSON.stringify(packet));
      return true;
    } catch (e) {
      bootstrapLog("mesh-signal-send-failed", {
        role: "peer",
        kind: packet?.kind,
        to: packet?.to,
        name: e?.name,
        message: e?.message,
      });
      if (packet?.to) meshSetState(packet.to, MESH_STATE.FAILED);
      return false;
    }
  }
  // Diagnostic-only note plus a queued retry — this must never fall back
  // to any other transport for the signal (no relay path exists or
  // should exist here), it just needs to be visible *why* the mesh
  // signal was held back instead of vanishing silently.
  bootstrapLog("mesh-signal-queued", {
    role: "peer",
    kind: packet?.kind,
    to: packet?.to,
    reason: "bootstrap-not-ready",
    bootstrapState: S.bootstrapState,
    readyState: S.peerData?.readyState || "none",
  });
  S.meshSignalQueue.push(packet);
  if (S.meshSignalQueue.length > 50) S.meshSignalQueue.shift(); // bounded — never grow unbounded if READY is never reached
  return false;
}

// sends every mesh-offer/mesh-answer that piled up while
// bootstrapReady() was false. Called once bootstrapMaybeReady() flips
// S.bootstrapState to READY. A packet that still can't be sent (send
// throws) marks that target FAILED so it becomes retryable through the
// normal auto-reconnect path instead of vanishing.
export function flushMeshSignalQueue() {
  if (!S.meshSignalQueue.length) return;
  const queued = S.meshSignalQueue;
  S.meshSignalQueue = [];
  for (const packet of queued) {
    if (!bootstrapReady()) {
      S.meshSignalQueue.push(packet);
      continue;
    }
    try {
      S.peerData.send(JSON.stringify(packet));
      bootstrapLog("mesh-signal-flushed", { role: "peer", kind: packet?.kind, to: packet?.to });
    } catch (e) {
      bootstrapLog("mesh-signal-flush-failed", {
        role: "peer",
        kind: packet?.kind,
        to: packet?.to,
        name: e?.name,
      });
      if (packet?.to) meshSetState(packet.to, MESH_STATE.FAILED);
    }
  }
}

// Host-side: pure signaling relay between two of its connected peers.
// Never touches application data, never stores the SDP, just forwards it
// to the named recipient after checking the sender wasn't spoofed.
// Hardened per even though this is only ever invoked from the
// "mesh-signal" case below, it re-checks the packet's own type before
// forwarding anything — so it can never become a general-purpose relay
// for chat/DM/file/voice/typing/reaction even if a future edit calls it
// from somewhere else by mistake.
export function hostRelayMeshSignal(fromPeer, m) {
  if (m.type !== "mesh-signal") return;
  if (m.from !== fromPeer.id) return;
  if (typeof m.to !== "string" || !m.to) return;
  const target = S.peers.get(m.to);
  if (!target) return;
  sendTo(target, m);
}

// Wires open/message/close handling for a direct peer<->peer DataChannel,
// whichever side created it. Incoming application packets on this channel
// go straight to network.handleIncoming — never back through the Host.
export function wireMeshChannel(peerId, dc) {
  dc.onopen = () => {
    meshSetState(peerId, MESH_STATE.CONNECTED);
    // a successful open means this link is healthy
    // again — reset the reconnect backoff and drop any pending timer so
    // a later drop starts counting from attempt 1, not where it left off.
    const e = meshEntry(peerId);
    const wasReconnect = !!(e && e.reconnectAttempts > 0);
    if (e) {
      if (wasReconnect)
        bootstrapLog("mesh-reconnect-success", {
          role: S.role,
          target: peerId,
          afterAttempts: e.reconnectAttempts,
        });
      e.reconnectAttempts = 0;
      if (e.reconnectTimer) {
        clearTimeout(e.reconnectTimer);
        e.reconnectTimer = null;
      }
    }
    try {
      renderPeerList();
    } catch {}
    try {
      renderUsers();
    } catch {}
  };
  dc.onmessage = e => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    if (!validatePacket(m)) return;
    network.handleIncoming(peerId, m);
  };
  dc.onclose = () => {
    meshSetState(peerId, MESH_STATE.DISCONNECTED);
    try {
      renderPeerList();
    } catch {}
    try {
      renderUsers();
    } catch {}
  };
}

// Peer-side: react to an SDP offer/answer relayed by the Host from
// another peer. Mirrors the non-trickle offer/answer pattern already used
// for the Host<->Peer bootstrap (full ICE gathered before sending) rather
// than introducing a separate trickle-candidate relay path.
export async function meshHandleSignal(m) {
  if (m.to !== S.id) return;
  if (typeof m.v === "number" && m.v !== NETWORK_PROTOCOL_VERSION) {
    // a mismatched mesh-signal version means the two clients
    // disagree on the direct-mesh wire format — refuse rather than
    // guessing, same as any other protocol-version mismatch in this app.
    msg(
      "system",
      `network protocol mismatch with a peer (mesh v${m.v} vs v${NETWORK_PROTOCOL_VERSION}) — direct connection refused`,
      "err"
    );
    meshSetState(m.from, MESH_STATE.FAILED);
    return;
  }
  if (m.kind === "mesh-offer") {
    const e = meshEnsureEntry(m.from);
    if (e.pc) {
      // only block a fresh offer if the existing
      // connection attempt is still genuinely live. A stale PC (closed/
      // failed/disconnected) must not permanently wedge future
      // reconnects just because this slot was once used — tear it down
      // and accept the new offer instead of returning forever.
      const pcState = e.pc.connectionState;
      const iceState = e.pc.iceConnectionState;
      const stale =
        pcState === "closed" ||
        pcState === "failed" ||
        iceState === "closed" ||
        iceState === "failed" ||
        iceState === "disconnected";
      if (!stale) return; // duplicate-connection prevention: already have a live one
      try {
        e.dc?.close();
      } catch {}
      try {
        e.pc?.close();
      } catch {}
      e.pc = null;
      e.dc = null;
      e.attempt = null;
    }
    e.initiator = false;
    e.attempt = m.attempt || null; // adopt the offering side's attempt id so our answer can be matched back to it
    meshSetState(m.from, MESH_STATE.CONNECTING);
    const pc = newMeshPC(m.from);
    e.pc = pc;
    pc.ondatachannel = ev => {
      e.dc = ev.channel;
      wireMeshChannel(m.from, e.dc);
    };
    try {
      await pc.setRemoteDescription(m.desc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIce(pc);
      sendMeshSignal(meshSignalPacket("mesh-answer", m.from, desc(pc.localDescription), e.attempt));
    } catch {
      meshSetState(m.from, MESH_STATE.FAILED);
    }
  } else if (m.kind === "mesh-answer") {
    const e = meshEntry(m.from);
    if (!e || !e.pc) return;
    if (e.attempt && m.attempt && e.attempt !== m.attempt) {
      return; // stale answer from a connection attempt we've since replaced — ignore it
    }
    try {
      await e.pc.setRemoteDescription(m.desc);
    } catch {
      meshSetState(m.from, MESH_STATE.FAILED);
    }
  }
}
