/* network/host-messages.js
   Everything the host does with an incoming message + the peer list panel */

import { $ } from "../core/dom-refs.js";
import { MAX_MSG } from "../core/constants.js";
import {
  validatePacket,
  validateMessageId,
  validateNickname,
  sanitizeMime,
  sanitizeFilename,
  validateFileMetadata,
  validateTransferId,
  isValidFileHash,
} from "../core/validation.js";
import { S } from "../core/state.js";
import { sanitizeReplyTo, isSafeMid, safeMid } from "../core/utils.js";
import { msg } from "../ui/messages.js";
import { sendRoster, renderUsers } from "../ui/roster-and-users.js";
import { applyReaction } from "../ui/reactions.js";
import { nickTaken } from "./peer-lookup.js";
import { bytesToB64Url } from "../crypto/host-identity.js";
import {
  importEcdhPublicKeyB64,
  e2eeInfoDm,
  e2eeInfoRoomWrap,
  deriveSharedAesKey,
  aesEncryptJson,
  aesDecryptJson,
} from "../crypto/e2ee.js";
import { showQrFor } from "../qr/qr-ui.js";
import { copyText } from "../ui/clipboard.js";
import { hostRelayMeshSignal } from "./mesh-signaling.js";
import { broadcastControl, sendTo } from "./host.js";
import {
  startIncomingFile,
  addIncomingChunk,
  finishIncomingFile,
  cancelIncomingFile,
} from "../files/receive-file.js";
import { beep } from "../notifications/sound.js";
import { noteTyping, clearTypingFor } from "../features/typing-indicator.js";
import { handleCallText } from "../features/voice-calls.js";
import { handleMsgMod } from "../messaging/edit-delete.js";
import { hbShowRtt } from "./heartbeat.js";

export async function hostMessage(peer, data) {
  let m;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  if (!validatePacket(m)) return;

  switch (m.type) {
    case "hello": {
      peer.bio = String(m.bio || "").slice(0, 120);
      if (typeof m.ecdhPub === "string" && m.ecdhPub) {
        try {
          const pub = await importEcdhPublicKeyB64(m.ecdhPub);
          peer.ecdhPub = m.ecdhPub;
          S.remoteEcdhKeys.set(peer.id, pub);

          // wrap and deliver the room key to this specific peer
          if (S.roomEcdhKeyPair && S.roomKeyRaw) {
            const wrapKey = await deriveSharedAesKey(
              S.roomEcdhKeyPair.privateKey,
              pub,
              e2eeInfoRoomWrap("host", peer.id)
            );
            const enc = await aesEncryptJson(wrapKey, { k: bytesToB64Url(S.roomKeyRaw) });
            sendTo(peer, { type: "room-key", iv: enc.iv, ciphertext: enc.ciphertext });
          }

          // cross-introduce this peer's key with every other already-connected
          // peer, so any two peers can derive a DM key without the Host's help
          for (const other of S.peers.values()) {
            if (other.id === peer.id || !other.connected || !other.ecdhPub) continue;
            sendTo(peer, { type: "peer-key", id: other.id, nick: other.nick, ecdhPub: other.ecdhPub });
            sendTo(other, { type: "peer-key", id: peer.id, nick: peer.nick, ecdhPub: m.ecdhPub });
          }
        } catch {
          msg("system", `could not establish an encrypted channel with ${peer.nick}`, "err");
        }
      }
      renderUsers();
      renderPeerList();
      sendRoster();
      return;
    }

    case "chat": {
      const mid = safeMid(m.mid);
      if (S.seenIds.has(mid)) return; // replayed/duplicate message id — drop silently
      S.seenIds.add(mid);
      if (typeof m.iv !== "string" || typeof m.ciphertext !== "string") return; // not a validly-encrypted message
      if (!S.ignored.has(peer.nick.toLowerCase()) && S.roomKey) {
        try {
          const { text, replyTo } = await aesDecryptJson(S.roomKey, m.iv, m.ciphertext);
          msg(
            peer.nick,
            String(text || "").slice(0, MAX_MSG),
            "message",
            false,
            sanitizeReplyTo(replyTo),
            mid
          );
          beep();
        } catch {
          msg("system", `a message from ${peer.nick} could not be decrypted`, "err");
        }
      }
      // no longer forwarded to other peers here — the sending
      // peer already fans this out directly to every mesh-connected peer
      // (Stage C). The Host decrypts/renders its own copy as a normal
      // participant and stops there; see §41/42 of the migration notes.
      return;
    }

    case "me": {
      const mid = safeMid(m.mid);
      if (S.seenIds.has(mid)) return;
      S.seenIds.add(mid);
      if (typeof m.iv !== "string" || typeof m.ciphertext !== "string") return;
      if (!S.ignored.has(peer.nick.toLowerCase()) && S.roomKey) {
        try {
          const { text, replyTo } = await aesDecryptJson(S.roomKey, m.iv, m.ciphertext);
          msg(
            "system",
            `* ${peer.nick} ${String(text || "").slice(0, MAX_MSG)}`,
            "me-action",
            false,
            sanitizeReplyTo(replyTo)
          );
          beep();
        } catch {
          msg("system", `an action message from ${peer.nick} could not be decrypted`, "err");
        }
      }
      // see the "chat" case above — no Host forwarding anymore.
      return;
    }

    case "dm": {
      const mid = safeMid(m.mid);
      if (S.seenIds.has(mid)) return;
      S.seenIds.add(mid);
      if (typeof m.iv !== "string" || typeof m.ciphertext !== "string") return;
      const to = String(m.to || "").trim();

      if (to.toLowerCase() === S.nick.toLowerCase()) {
        // addressed to the Host itself — the Host is the legitimate
        // recipient here, so of course it decrypts its own mail
        if (!S.ignored.has(peer.nick.toLowerCase())) {
          const pub = S.remoteEcdhKeys.get(peer.id);
          if (pub && S.roomEcdhKeyPair) {
            try {
              const key = await deriveSharedAesKey(
                S.roomEcdhKeyPair.privateKey,
                pub,
                e2eeInfoDm("host", peer.id)
              );
              const { text } = await aesDecryptJson(key, m.iv, m.ciphertext);
              if (handleCallText(peer.nick, String(text || ""))) return;
              msg("system", `PM ${peer.nick}: ${String(text || "").slice(0, MAX_MSG)}`, "pm");
              beep();
            } catch {
              msg("system", `a private message from ${peer.nick} could not be decrypted`, "err");
            }
          }
        }
        return;
      }

      // a DM meant for another peer is no longer forwarded
      // through the Host (§5/§56 — "Do NOT send DM through Host"). The
      // sending peer is expected to have delivered this directly over
      // its own mesh channel to the recipient already; if it ended up
      // here at all it means that peer still thinks it needs the Host
      // as a fallback, so tell it plainly instead of silently relaying.
      sendTo(peer, {
        type: "error",
        text: "direct message could not be delivered — no direct connection to that peer yet",
      });
      return;
    }

    case "nick": {
      const next = String(m.next || "").trim();
      if (!validateNickname(next)) {
        sendTo(peer, { type: "error", text: "invalid nickname — use 1 to 32 characters" });
        return;
      }
      if (nickTaken(next, peer.id)) {
        sendTo(peer, { type: "error", text: `nickname "${next}" is already in use in this room` });
        return;
      }
      const old = peer.nick;
      peer.nick = next;
      broadcastControl({ type: "nick", id: peer.id, old, next }, peer.id); // review fix: was sent with no exceptId, so the requesting peer got this twice (once here, once via the direct sendTo below)
      sendTo(peer, { type: "nick", id: peer.id, old, next });
      sendRoster();
      renderPeerList();
      msg("system", `${old} is now ${next}`, "sys");
      return;
    }

    case "away": {
      peer.away = !!m.away;
      peer.awayMsg = String(m.message || "").slice(0, 200);
      sendRoster();
      broadcastControl({ type: "away", nick: peer.nick, away: peer.away, message: peer.awayMsg }, "");
      msg("system", peer.away ? `${peer.nick} is now away` : `${peer.nick} is back`, "sys");
      return;
    }

    case "topic": {
      // peers may only request, host approves — a set attempt from a peer is denied
      sendTo(peer, { type: "error", text: "permission denied: host only" });
      return;
    }

    case "invite": {
      const target = String(m.target || "").trim();
      msg("system", `${peer.nick} invited ${target} — share the invite code with them`, "note");
      broadcastControl({ type: "invite", by: peer.nick, target }, peer.id);
      return;
    }

    case "kick":
    case "ban":
    case "unban":
    case "op":
    case "deop":
    case "voice":
    case "devoice": {
      sendTo(peer, { type: "error", text: "permission denied: host only" });
      return;
    }

    case "bio": {
      peer.bio = String(m.text || "").slice(0, 120);
      sendRoster();
      return;
    }

    case "file-start": {
      if (!validateTransferId(m.id)) {
        sendTo(peer, { type: "error", text: "invalid file transfer id" });
        return;
      }
      const name = sanitizeFilename(m.name);
      const mime = sanitizeMime(m.mime);
      const size = Number(m.size);
      const totalChunks = Math.floor(Number(m.totalChunks));
      if (!validateFileMetadata({ name, mime, size, totalChunks })) {
        sendTo(peer, { type: "error", text: "file rejected: invalid or too large" });
        return;
      }
      if (!isValidFileHash(m.hash)) {
        sendTo(peer, { type: "error", text: "file rejected: missing or invalid integrity hash" });
        return;
      }
      const mid = safeMid(m.mid);
      const replyTo = sanitizeReplyTo(m.replyTo);
      // fromId is peer.id — the identity of the actual
      // bootstrap connection this packet arrived on, never a claimed
      // field from inside the packet — so file-chunk/file-end/file-cancel
      // for this transfer id can only ever come from this same peer.
      const started = startIncomingFile(
        m.id,
        { name, mime, size, totalChunks, from: peer.nick, fromId: peer.id, hash: m.hash, mid, replyTo },
        S.ignored
      );
      if (!started) {
        sendTo(peer, {
          type: "error",
          text: "file transfer rejected — too many active transfers, a duplicate transfer id, or a missing integrity hash",
        });
        return;
      }
      // no longer forwarded — the sending peer already fans
      // file-start/file-chunk/file-end out directly to every
      // mesh-connected peer (Stage C's per-recipient delivery lanes).
      return;
    }

    case "file-chunk": {
      addIncomingChunk(m.id, m.index, m.data, peer.id);
      return;
    }

    case "file-end": {
      const t = await finishIncomingFile(m.id, peer.id);
      if (t) beep();
      return;
    }

    case "file-cancel": {
      if (!validateTransferId(m.id)) return;
      cancelIncomingFile(m.id, `${peer.nick} cancelled the transfer`, peer.id);
      return;
    }

    case "msg-edit":
    case "msg-delete": {
      handleMsgMod(m, peer.nick).catch(() => {});
      return;
    }

    case "reaction": {
      const packet = {
        type: "reaction",
        mid: m.mid,
        emoji: String(m.emoji || ""),
        nick: peer.nick,
        rid: isSafeMid(m.rid) ? m.rid : undefined,
      };
      applyReaction(packet);
      // no longer forwarded — the sending peer already fans
      // reaction events out directly to every mesh-connected peer.
      return;
    }

    case "typing": {
      if (m.state) noteTyping(peer.nick);
      else clearTypingFor(peer.nick);
      // no longer forwarded — the sending peer already fans
      // typing events out directly to every mesh-connected peer.
      return;
    }

    case "ping": {
      sendTo(peer, { type: "pong", mid: validateMessageId(m.mid) ? m.mid : "" });
      return;
    }

    case "pong": {
      if (!validateMessageId(m.mid)) return;
      const rec = S.pingSent.get(m.mid);
      if (rec && rec.hb) {
        S.pingSent.delete(m.mid);
        rec.p._lastPong = performance.now();
        rec.p._rtt = Math.round(performance.now() - rec.t0);
        try {
          hbShowRtt();
        } catch {}
        return;
      }
      if (rec) {
        const rtt = Math.max(0, Math.round(performance.now() - rec.t0));
        msg("system", `pong ${rec.nick}: ${rtt} ms`, "sys");
        S.pingSent.delete(m.mid);
      }
      return;
    }

    case "mesh-signal": {
      // Host relays this SDP offer/answer between two connected
      // peers so they can open a direct mesh DataChannel — it is pure
      // signaling coordination (control plane), the Host never becomes a
      // hop for the resulting chat/DM/file traffic between them.
      hostRelayMeshSignal(peer, m);
      return;
    }

    default:
      return;
  }
}

export function renderPeerList() {
  const box = $("peerList");
  box.innerHTML = "";

  for (const p of S.peers.values()) {
    const d = document.createElement("div");
    d.className = "peerbox";

    const title = document.createElement("b");
    title.textContent = p.nick;
    d.appendChild(title);

    const meta = document.createElement("span");
    meta.textContent = `Peer ID: ${p.id} · ${p.connected ? "connected" : "waiting"}`;
    d.appendChild(meta);

    if (p.answerCode) {
      const c = document.createElement("div");
      c.className = "code";
      c.textContent = p.answerCode;
      d.appendChild(c);

      const cp = document.createElement("button");
      cp.type = "button";
      cp.className = "copy";
      cp.textContent = "copy confirmation code";
      cp.onclick = () => copyText(p.answerCode, cp, "copy confirmation code");
      d.appendChild(cp);

      const qrRow = document.createElement("div");
      qrRow.className = "qrrow";
      const qrBtn = document.createElement("button");
      qrBtn.type = "button";
      qrBtn.className = "qrbtn";
      qrBtn.textContent = "show as QR";
      qrBtn.onclick = () => showQrFor(p.answerCode, `Confirmation code for ${p.nick}`);
      qrRow.appendChild(qrBtn);
      d.appendChild(qrRow);
    }

    box.appendChild(d);
  }
}
