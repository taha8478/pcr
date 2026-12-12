/* network/bootstrap-state.js
   Bootstrap log, role, the "room is ready" gate, topic line */

import { $ } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { status } from "../ui/status-bar.js";
import { currentRoster } from "../ui/roster-and-users.js";
import { getConnectedPeers } from "./mesh-registry.js";
import { flushMeshSignalQueue } from "./mesh-signaling.js";
import { network } from "./network-api.js";

// small in-memory diagnostic trail for the
// Host<->Peer bootstrap connection only (Layer 1 — invite code / Peer
// Offer / confirmation code / WebRTC / DataChannel-open). Deliberately capped
// and deliberately narrow about what it accepts: only plain identifiers
// and state strings, never secrets. Never pass room keys, ECDH private
// material, passwords, proofs, or signatures into this — callers should
// only ever pass things like stage name, role, peer id, ICE/connection
// state, or e.name/e.message from a caught WebRTC error.
const BOOTSTRAP_LOG_MAX = 220; // bumped from 60 — per-candidate ICE events (one entry each) can otherwise push earlier stage/failure entries out of the trail within a single connection attempt
export function bootstrapLog(stage, extra) {
  const entry = { t: Date.now(), stage: String(stage || "") };
  if (extra && typeof extra === "object") {
    for (const k of Object.keys(extra)) {
      const v = extra[k];
      if (v == null) continue;
      // keep entries short and stringly-typed — this is a diagnostic
      // trail, not a place for arbitrary objects to end up serialized
      entry[k] = String(v).slice(0, 200);
    }
  }
  S.bootstrapLog.push(entry);
  if (S.bootstrapLog.length > BOOTSTRAP_LOG_MAX) S.bootstrapLog.shift();
}

export function setRole(x) {
  $("role").textContent = x;
}

// centralized readiness gate. A Peer's bootstrap
// DataChannel being "open" only means the transport exists — the room
// isn't actually usable until hello + room-key + roster have all landed
// (bootstrapState==="READY"). Every send path that needs "the room" to
// be usable should go through one of these two instead of re-deriving
// the condition itself.
export function bootstrapReady() {
  return S.role === "peer" && S.bootstrapState === "READY" && S.peerData?.readyState === "open";
}
// host gone but the direct peer-to-peer mesh is still up: the room keeps working for existing members
function hostLostMeshAlive() {
  return (
    S.role === "peer" &&
    S.bootstrapState === "CLOSED" &&
    !S.kicked &&
    !S.closed &&
    getConnectedPeers().length > 0
  );
}
export function roomReady() {
  return S.role === "host" || bootstrapReady() || hostLostMeshAlive();
}

// distinguish "the transport isn't even open" from
// "it's open but the room hasn't finished initializing" — the second
// one is transient and resolves itself in a moment, the first one
// isn't, and collapsing them into one message hides that.
export function roomNotReadyMessage() {
  if (S.role === "peer" && S.peerData?.readyState === "open" && S.bootstrapState !== "READY") {
    return "room is still initializing — try again in a moment";
  }
  return "not connected to the room yet";
}

// single place that decides OPEN -> READY. Called
// after each of the three prerequisites lands; only transitions to
// READY once all three are true and the DataChannel is still actually
// open. Never call this to move backwards out of READY — a later
// roster/room-key push re-arriving doesn't mean the room stopped being
// ready.
export function bootstrapMaybeReady() {
  if (S.role !== "peer") return;
  if (S.bootstrapState === "READY") return;
  if (S.peerData?.readyState !== "open") return;
  if (!(S.bootstrapHostHelloReady && S.bootstrapRoomKeyReady && S.bootstrapRosterReady)) return;
  S.bootstrapState = "READY";
  bootstrapLog("bootstrap-ready", { role: "peer" });
  status("ok", "connected to room");
  setPath("direct WebRTC path");
  msg("system", "room is ready", "sys");

  // mesh-signal was gated on bootstrapReady() () — any peer-key that
  // arrived before roster (and so before READY) will have tried to open
  // a mesh connection and had its signal queued instead of dropped
  // (). Flush those first so the original offer/answer goes
  // out, then also retry connectPeer() for every known participant —
  // network.connectPeer() already no-ops for anyone already
  // connected/connecting/signaling, so this is safe to call broadly and
  // catches anyone whose entry never got as far as an offer at all.
  flushMeshSignalQueue();
  for (const u of currentRoster()) {
    if (u.id && u.id !== "host" && u.id !== S.id) network.connectPeer(u.id);
  }
}
export function setPath(x) {
  $("path").textContent = x;
}
export function setTopicLine() {
  $("topicLine").textContent = S.topic
    ? "topic: " + S.topic
    : "no topic yet — the host can set one with /topic";
}
