/* features/user-settings.js
   Nickname change and bio / status */

import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { bootstrapReady, roomNotReadyMessage } from "../network/bootstrap-state.js";
import { sendRoster } from "../ui/roster-and-users.js";
import { nickTaken } from "../network/peer-lookup.js";
import { validNick } from "../crypto/auth-proof.js";
import { broadcastControl } from "../network/host.js";

/* ---------------- nick change ---------------- */

export function changeNick(next) {
  next = String(next || "").trim();
  if (!validNick(next)) {
    msg("system", "invalid nickname — use 1 to 32 characters", "err");
    return;
  }

  const old = S.nick;
  if (old === next) return;

  if (S.role === "host") {
    if (nickTaken(next, "host")) {
      msg("system", `nickname "${next}" is already in use in this room`, "err");
      return;
    }
    S.nick = next;
    broadcastControl({ type: "nick", id: "host", old, next }, "");
    sendRoster();
    msg("system", `${old} is now ${next}`, "sys");
  } else if (S.role === "peer" && bootstrapReady()) {
    S.peerData.send(JSON.stringify({ type: "nick", id: S.id, next }));
    // wait for host confirmation ("nick" broadcast with id===S.id) before applying locally
  } else {
    msg("system", roomNotReadyMessage(), "err");
  }
}

/* ---------------- bio / status ---------------- */

export function setBio(text) {
  text = String(text || "")
    .trim()
    .slice(0, 120);
  S.bioSelf = text;

  if (S.role === "host") {
    sendRoster();
    msg("system", text ? `bio set to: ${text}` : "bio cleared", "sys");
  } else if (S.role === "peer" && bootstrapReady()) {
    try {
      S.peerData.send(JSON.stringify({ type: "bio", text }));
      msg("system", text ? `bio set to: ${text}` : "bio cleared", "sys");
    } catch {
      msg("system", "bio could not be sent", "err");
    }
  } else {
    msg("system", roomNotReadyMessage(), "err");
  }
}
