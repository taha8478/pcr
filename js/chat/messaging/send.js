/* messaging/send.js
   Sending public messages */

import { MAX_MSG } from "../core/constants.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { roomReady, roomNotReadyMessage } from "../network/bootstrap-state.js";
import { aesEncryptJson } from "../crypto/e2ee.js";
import { rid } from "../crypto/auth-proof.js";
import { network } from "../network/network-api.js";
import { stopTypingSelf } from "../features/typing-indicator.js";
import { cancelReply } from "./reply.js";

/* ---------------- messaging (chat / me / dm) ---------------- */

export async function sendPublic(text, isMe) {
  text = text.slice(0, MAX_MSG);
  if (!S.roomKey) {
    msg("system", "end-to-end encryption isn't ready yet — try again in a moment", "err");
    return;
  }
  const replyTo = S.replyTo ? { nick: S.replyTo.nick, text: S.replyTo.text } : null;
  const mid = rid();

  let enc;
  try {
    enc = await aesEncryptJson(S.roomKey, { text, replyTo });
  } catch {
    msg("system", "could not encrypt this message", "err");
    return;
  }
  const packet = { type: isMe ? "me" : "chat", nick: S.nick, mid, iv: enc.iv, ciphertext: enc.ciphertext };

  // one unified public send path — network.broadcast() already
  // knows how to fan this out correctly whether we're Host or Peer, so
  // sendPublic() doesn't need its own role branch for delivery anymore.
  if (roomReady()) {
    try {
      await network.broadcast(packet);
      if (isMe) msg("system", `* ${S.nick} ${text}`, "me-action", false, replyTo);
      else msg(S.nick, text, "message", true, replyTo, mid);
      cancelReply();
      stopTypingSelf();
    } catch {
      msg("system", "message could not be sent", "err");
    }
  } else {
    msg("system", roomNotReadyMessage(), "err");
  }
}
