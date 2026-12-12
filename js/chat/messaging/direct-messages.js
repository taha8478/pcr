/* messaging/direct-messages.js
   Private (DM) messages */

import { MAX_MSG } from "../core/constants.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { bootstrapReady, roomNotReadyMessage } from "../network/bootstrap-state.js";
import { findUser } from "../ui/roster-and-users.js";
import { findConnectedPeerByNick } from "../network/peer-lookup.js";
import { e2eeInfoDm, deriveSharedAesKey, aesEncryptJson } from "../crypto/e2ee.js";
import { rid } from "../crypto/auth-proof.js";
import { network } from "../network/network-api.js";
import { sendTo } from "../network/host.js";
import { CALL_PFX } from "../features/voice-calls.js";

export async function sendDm(toNick, text) {
  toNick = String(toNick || "").trim();
  text = String(text || "").slice(0, MAX_MSG);
  if (!toNick || !text) {
    msg("system", "usage: /msg <user> <message>", "err");
    return;
  }

  if (toNick.toLowerCase() === S.nick.toLowerCase()) {
    msg("system", "user not found", "err");
    return;
  }
  if (!S.roomEcdhKeyPair) {
    msg("system", "end-to-end encryption isn't ready yet — try again in a moment", "err");
    return;
  }

  const target = findUser(toNick);
  if (!target) {
    msg("system", "user not found", "err");
    return;
  }
  const targetId = String(target.id || "");
  const myId = S.role === "host" ? "host" : S.id;
  const pub = S.remoteEcdhKeys.get(targetId);
  if (!pub) {
    msg("system", "a secure channel with that user isn't ready yet — try again shortly", "err");
    return;
  }

  let enc;
  try {
    const key = await deriveSharedAesKey(S.roomEcdhKeyPair.privateKey, pub, e2eeInfoDm(myId, targetId));
    enc = await aesEncryptJson(key, { text });
  } catch {
    msg("system", "could not encrypt this message", "err");
    return;
  }

  const mid = rid();
  if (S.role === "host") {
    const targetPeer = findConnectedPeerByNick(toNick);
    if (!targetPeer) {
      msg("system", "user not found", "err");
      return;
    }
    sendTo(targetPeer, {
      type: "dm",
      from: S.nick,
      fromId: "host",
      to: targetPeer.nick,
      toId: targetPeer.id,
      mid,
      iv: enc.iv,
      ciphertext: enc.ciphertext,
    });
    if (!text.startsWith(CALL_PFX)) msg("system", `PM -> ${targetPeer.nick}: ${text}`, "pm");
  } else if (S.role === "peer" && bootstrapReady()) {
    // DM stays strictly A→B. network.sendDM() now handles "host" as
    // a target transparently (it's our bootstrap channel, not a mesh
    // entry), so this call site doesn't need to special-case it — if
    // it's not deliverable yet, kick off connecting (skipped for "host",
    // whose channel already exists or doesn't) and tell the user plainly
    // rather than pretending the message went out.
    const meshResult = network.sendDM(targetId, {
      type: "dm",
      from: S.nick,
      fromId: S.id,
      to: toNick,
      toId: targetId,
      mid,
      iv: enc.iv,
      ciphertext: enc.ciphertext,
    });
    if (meshResult.ok) {
      if (!text.startsWith(CALL_PFX)) msg("system", `PM -> ${toNick}: ${text}`, "pm");
    } else {
      if (targetId !== "host") network.connectPeer(targetId);
      msg(
        "system",
        `no direct connection to ${toNick} yet — connecting… try sending again in a moment`,
        "err"
      );
    }
  } else {
    msg("system", roomNotReadyMessage(), "err");
  }
}
