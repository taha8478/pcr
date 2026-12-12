/* network/mesh-registry.js
   Connection teardown, mesh graph registry, reconnect back-off, who initiates a link */

import { MESH_STATE } from "../core/constants.js";
import { S } from "../core/state.js";
import { bootstrapLog } from "./bootstrap-state.js";
import { currentRoster, renderUsers } from "../ui/roster-and-users.js";
import { network } from "./network-api.js";

export function closeAllConnections() {
  for (const p of S.peers.values()) {
    try {
      p.dc?.close();
    } catch {}
    try {
      p.pc?.close();
    } catch {}
  }
  S.peers.clear();
  try {
    S.peerData?.close();
  } catch {}
  try {
    S.hostPc?.close();
  } catch {}
  // null these out (not just closed) so nothing left
  // over from the old session — a stray reconnect timer, a delayed
  // callback — can ever mistake a closed/replaced connection for a live
  // one via a truthy S.peerData/S.hostPc check.
  S.peerData = null;
  S.hostPc = null;
}

export function connectedCount() {
  return [...S.peers.values()].filter(p => p.connected).length;
}

/* ==================================================================
   NETWORK CORE (Stage A) — Direct Mesh data-plane API
   ==================================================================
   This module owns the mesh connection graph (S.mesh) and exposes the
   API the rest of the app migrates onto over the following stages:

     network.connectPeer(peerId)
     network.disconnectPeer(peerId)
     network.send(peerId, packet)
     network.broadcast(packet, options)
     network.sendDM(peerId, packet)
     network.getConnectedPeers()
     network.getConnectionState(peerId)
     network.handleIncoming(peerId, packet)
     network.handleSignaling(packet)

   Stage A built the scaffolding: connection-state bookkeeping,
   deterministic initiator/receiver assignment, and safe per-peer send
   with Promise.allSettled fan-out so one stuck peer can never block
   delivery to the others. Stage B added the real SDP/ICE exchange.
   Stage C wired chat/DM/reaction/typing/file/voice to broadcast/send
   directly over the mesh. Stage D removed the old Host-relay forwarding
   for that data-plane traffic from hostMessage(). A later cleanup pass
   unified sendPublic()/sendReaction()/sendTyping()/sendFile()'s control
   packets onto network.broadcast()/network.send() for both roles, and
   renamed the Host's old relay() to broadcastControl() to make its
   narrower, control-plane-only purpose explicit. What's left of
   S.peers / broadcastControl() / sendTo() is now exactly the control
   plane: the Host<->Peer bootstrap connection itself, registry/roster
   pushes, identity/key delivery, moderation, and per-recipient error
   replies — never a hop for another participant's chat/DM/file/
   reaction/typing. */

export function meshEntry(participantId) {
  return S.mesh.get(participantId) || null;
}

export function meshEnsureEntry(participantId) {
  let e = S.mesh.get(participantId);
  if (!e) {
    e = {
      participantId,
      pc: null,
      dc: null,
      state: MESH_STATE.NEW,
      initiator: false,
      attempt: null,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      sendQueue: [],
      reconnectAttempts: 0,
      reconnectTimer: null,
    };
    S.mesh.set(participantId, e);
  }
  return e;
}

export function meshTeardown(participantId) {
  const e = S.mesh.get(participantId);
  if (!e) return;
  // a departed/torn-down participant must not have a
  // pending reconnect timer fire later and resurrect a connection to
  // someone no longer in the room.
  if (e.reconnectTimer) {
    clearTimeout(e.reconnectTimer);
    e.reconnectTimer = null;
  }
  try {
    e.dc?.close();
  } catch {}
  try {
    e.pc?.close();
  } catch {}
  S.mesh.delete(participantId);
}

// tears down every direct mesh link and cancels every
// pending reconnect timer in one pass — used on leave/rejoin so no
// connection, timer, or in-flight signal from the old session can ever
// fire again once the room is left. meshTeardown() already handles the
// per-entry close+timer-cancel; this just applies it to everyone and
// clears the outgoing signal queue on top.
export function closeAllMeshConnections() {
  for (const id of [...S.mesh.keys()]) meshTeardown(id);
  S.mesh.clear();
  S.meshSignalQueue = [];
}

// small bounded-exponential-backoff auto-reconnect
// for a direct mesh link that dropped to FAILED/DISCONNECTED while the
// participant is still a member of the current roster. This only ever
// calls network.connectPeer(), which itself only ever talks to the Host
// for SDP/ICE signaling (mesh-offer/mesh-answer) — never for application
// data — and already guards against duplicate connections via its own
// CONNECTED/CONNECTING/SIGNALING check ().
const MESH_RECONNECT_BASE_MS = 1000;
const MESH_RECONNECT_MAX_MS = 8000;
const MESH_RECONNECT_MAX_ATTEMPTS = 5;

function scheduleMeshReconnect(participantId) {
  const e = meshEntry(participantId);
  if (!e) return;
  if (e.reconnectTimer) return; // already scheduled — don't stack timers
  if ((e.reconnectAttempts || 0) >= MESH_RECONNECT_MAX_ATTEMPTS) return; // give up quietly, stay FAILED/DISCONNECTED
  if (!currentRoster().some(u => u.id === participantId)) return; // not a current room member — never reconnect

  const attempt = (e.reconnectAttempts || 0) + 1;
  const delay = Math.min(MESH_RECONNECT_BASE_MS * Math.pow(2, attempt - 1), MESH_RECONNECT_MAX_MS);

  bootstrapLog("mesh-reconnect-scheduled", { role: S.role, target: participantId, attempt, delayMs: delay });

  e.reconnectTimer = setTimeout(() => {
    const cur = meshEntry(participantId);
    if (!cur) return; // torn down while waiting
    cur.reconnectTimer = null;
    // duplicate-reconnect protection — skip if something already
    // brought this link back (or is actively bringing it back)
    if (
      cur.state === MESH_STATE.CONNECTED ||
      cur.state === MESH_STATE.CONNECTING ||
      cur.state === MESH_STATE.SIGNALING
    )
      return;
    if (!currentRoster().some(u => u.id === participantId)) return; // left while we were waiting
    cur.reconnectAttempts = attempt;
    bootstrapLog("mesh-reconnect-attempt", { role: S.role, target: participantId, attempt });
    network.connectPeer(participantId);
  }, delay);
}

export function meshSetState(participantId, state) {
  const e = S.mesh.get(participantId);
  if (e) {
    e.state = state;
    e.lastActivity = Date.now();
  }
  // keep the ●/○/⚠/× indicators in the user list live —
  // renderUsers() is cheap (rebuilds a short list) and this only fires
  // on real state transitions, not per-packet.
  try {
    renderUsers();
  } catch {}
  if (state === MESH_STATE.FAILED || state === MESH_STATE.DISCONNECTED) {
    scheduleMeshReconnect(participantId);
  }
}

/* Deterministic connection ownership: given two participant IDs, the
   lexicographically smaller one is always the offer initiator. This is
   the rule documented in the migration spec () — it prevents both
   sides from independently starting an RTCPeerConnection toward each
   other and ending up with two redundant DataChannels for the same pair. */
export function isMeshInitiator(localId, remoteId) {
  return String(localId) < String(remoteId);
}

export function getConnectedPeers() {
  return [...S.mesh.values()].filter(e => e.state === MESH_STATE.CONNECTED).map(e => e.participantId);
}

export function getMeshConnectionState(participantId) {
  return meshEntry(participantId)?.state || MESH_STATE.CLOSED;
}

/* Registers (or refreshes) a mesh graph entry without creating an
   RTCPeerConnection yet, so UI/registry code can distinguish "known
   participant, not yet connected" from "direct channel is open".
   (Definition lives above, alongside meshTeardown/scheduleMeshReconnect,
   since those needed to be declared before meshSetState.) */
