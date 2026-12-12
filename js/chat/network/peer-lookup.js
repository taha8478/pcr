/* network/peer-lookup.js
   Find a connected peer by nickname, nickname uniqueness */

import { S } from "../core/state.js";

export function findConnectedPeerByNick(nick) {
  nick = String(nick || "")
    .trim()
    .toLowerCase();
  for (const p of S.peers.values()) {
    if (p.connected && p.nick.toLowerCase() === nick) return p;
  }
  return null;
}

export function nickTaken(nick, exceptId) {
  nick = String(nick || "")
    .trim()
    .toLowerCase();
  if (S.nick && S.nick.toLowerCase() === nick && exceptId !== "host") return true;
  for (const p of S.peers.values()) {
    if (p.connected && p.id !== exceptId && p.nick.toLowerCase() === nick) return true;
  }
  return false;
}
