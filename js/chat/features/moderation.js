/* features/moderation.js
   Topic and host-only moderation (kick, unban, flags) */

import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { status } from "../ui/status-bar.js";
import { setTopicLine } from "../network/bootstrap-state.js";
import { sendRoster } from "../ui/roster-and-users.js";
import { findConnectedPeerByNick } from "../network/peer-lookup.js";
import { connectedCount } from "../network/mesh-registry.js";
import { broadcastControl, sendTo } from "../network/host.js";
import { renderPeerList } from "../network/host-messages.js";

/* ---------------- topic ---------------- */

export function setTopic(text) {
  if (S.role !== "host") {
    msg("system", "permission denied: host only", "err");
    return;
  }
  S.topic = String(text || "").slice(0, 200);
  setTopicLine();
  broadcastControl({ type: "topic", topic: S.topic, by: S.nick }, "");
  msg("system", `topic changed to: ${S.topic || "(none)"}`, "sys");
}

/* ---------------- moderation (host only) ---------------- */

export function doKick(nick, reason, banAlso) {
  if (S.role !== "host") {
    msg("system", "permission denied: host only", "err");
    return;
  }
  const target = findConnectedPeerByNick(nick);
  if (!target) {
    msg("system", "user not found", "err");
    return;
  }

  if (banAlso) S.banned.add(target.nick.toLowerCase());

  sendTo(target, { type: "kick", reason: reason || (banAlso ? "banned" : "kicked") });
  target._kickedByHost = true;

  setTimeout(() => {
    try {
      target.dc?.close();
    } catch {}
    try {
      target.pc?.close();
    } catch {}
    S.peers.delete(target.id);
    sendRoster();
    renderPeerList();
    status(connectedCount() ? "ok" : "wait", `${connectedCount()} peer(s) connected`);
    msg(
      "system",
      `${target.nick} was ${banAlso ? "banned" : "kicked"}${reason ? " (" + reason + ")" : ""}`,
      "note"
    );
  }, 60);
}

export function doUnban(nick) {
  if (S.role !== "host") {
    msg("system", "permission denied: host only", "err");
    return;
  }
  const key = String(nick || "")
    .trim()
    .toLowerCase();
  if (!key || !S.banned.has(key)) {
    msg("system", "user not found", "err");
    return;
  }
  S.banned.delete(key);
  msg("system", `${nick} removed from ban list`, "sys");
}

export function setFlag(nick, flag, value) {
  if (S.role !== "host") {
    msg("system", "permission denied: host only", "err");
    return;
  }
  const target = findConnectedPeerByNick(nick);
  if (!target) {
    msg("system", "user not found", "err");
    return;
  }
  target[flag] = value;
  const wireType = value ? flag : "de" + flag;
  broadcastControl({ type: wireType, nick: target.nick, id: target.id }, "");
  sendRoster();
  const labels = { op: "operator", voice: "voice" };
  msg("system", `${target.nick} ${value ? "is now" : "is no longer"} ${labels[flag]}`, "sys");
}
