/* network/peer-messages.js
   Everything a peer does with an incoming message from the host */

import { MAX_MSG } from "../core/constants.js";
import {
  validatePacket,
  validateMessageId,
  sanitizeMime,
  sanitizeFilename,
  validateFileMetadata,
  validateTransferId,
  isValidFileHash,
} from "../core/validation.js";
import { S } from "../core/state.js";
import { sanitizeReplyTo, isSafeMid, safeMid } from "../core/utils.js";
import { msg } from "../ui/messages.js";
import { bootstrapLog, bootstrapMaybeReady, setTopicLine } from "./bootstrap-state.js";
import { renderUsers } from "../ui/roster-and-users.js";
import { applyReaction } from "../ui/reactions.js";
import { b64UrlToBytes } from "../crypto/host-identity.js";
import {
  importEcdhPublicKeyB64,
  e2eeInfoDm,
  e2eeInfoRoomWrap,
  deriveSharedAesKey,
  aesDecryptJson,
} from "../crypto/e2ee.js";
import { network } from "./network-api.js";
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

export async function peerMessage(data) {
  let m;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  if (!validatePacket(m)) return;

  switch (m.type) {
    case "hello": {
      if (typeof m.topic === "string") {
        S.topic = m.topic;
        setTopicLine();
      }
      if (typeof m.ecdhPub === "string" && m.ecdhPub) {
        try {
          const pub = await importEcdhPublicKeyB64(m.ecdhPub);
          S.remoteEcdhKeys.set("host", pub);
        } catch {
          msg("system", "could not establish an encrypted channel with the host", "err");
        }
      }
      // host hello processed — one of the three
      // prerequisites bootstrapMaybeReady() waits on before the room
      // counts as actually usable, not just "DataChannel open".
      S.bootstrapHostHelloReady = true;
      bootstrapLog("bootstrap-hello-ready", { role: "peer" });
      bootstrapMaybeReady();
      return;
    }

    case "room-key": {
      if (!S.roomEcdhKeyPair || typeof m.iv !== "string" || typeof m.ciphertext !== "string") return;
      const hostPub = S.remoteEcdhKeys.get("host");
      if (!hostPub) return;
      try {
        const wrapKey = await deriveSharedAesKey(
          S.roomEcdhKeyPair.privateKey,
          hostPub,
          e2eeInfoRoomWrap("host", S.id)
        );
        const { k } = await aesDecryptJson(wrapKey, m.iv, m.ciphertext);
        const raw = b64UrlToBytes(String(k || ""));
        S.roomKey = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
          "encrypt",
          "decrypt",
        ]);
        msg("system", "end-to-end encryption established for this room", "sys");
        // second of the three READY prerequisites.
        S.bootstrapRoomKeyReady = true;
        bootstrapLog("bootstrap-room-key-ready", { role: "peer" });
        bootstrapMaybeReady();
      } catch {
        msg("system", "could not set up end-to-end encryption with the host", "err");
      }
      return;
    }

    case "peer-key": {
      if (!isSafeMid(m.id) || typeof m.ecdhPub !== "string" || !m.ecdhPub) return;
      try {
        const pub = await importEcdhPublicKeyB64(m.ecdhPub);
        S.remoteEcdhKeys.set(m.id, pub);
      } catch {
        /* this peer's DMs just won't be available until a valid key arrives */
      }
      // now that we know this peer exists, try to open a direct
      // mesh DataChannel to them (deterministic-initiator rule decides
      // which side actually sends the offer). This is what lets public
      // chat/DM/files/typing/reactions fan out peer-to-peer instead of
      // going through the Host once the connection completes.
      if (m.id && m.id !== S.id) network.connectPeer(m.id);
      return;
    }

    case "chat": {
      const mid = safeMid(m.mid);
      if (S.seenIds.has(mid)) return;
      S.seenIds.add(mid);
      if (typeof m.iv !== "string" || typeof m.ciphertext !== "string") return;
      if (!S.ignored.has(String(m.nick || "").toLowerCase()) && S.roomKey) {
        try {
          const { text, replyTo } = await aesDecryptJson(S.roomKey, m.iv, m.ciphertext);
          msg(
            m.nick || "peer",
            String(text || "").slice(0, MAX_MSG),
            "message",
            false,
            sanitizeReplyTo(replyTo),
            mid
          );
          beep();
        } catch {
          msg("system", `a message from ${m.nick || "peer"} could not be decrypted`, "err");
        }
      }
      return;
    }

    case "me": {
      const mid = safeMid(m.mid);
      if (S.seenIds.has(mid)) return;
      S.seenIds.add(mid);
      if (typeof m.iv !== "string" || typeof m.ciphertext !== "string") return;
      if (!S.ignored.has(String(m.nick || "").toLowerCase()) && S.roomKey) {
        try {
          const { text, replyTo } = await aesDecryptJson(S.roomKey, m.iv, m.ciphertext);
          msg(
            "system",
            `* ${m.nick} ${String(text || "").slice(0, MAX_MSG)}`,
            "me-action",
            false,
            sanitizeReplyTo(replyTo)
          );
          beep();
        } catch {
          msg("system", `an action message from ${m.nick || "peer"} could not be decrypted`, "err");
        }
      }
      return;
    }

    case "dm": {
      const mid = safeMid(m.mid);
      if (S.seenIds.has(mid)) return;
      S.seenIds.add(mid);
      if (typeof m.iv !== "string" || typeof m.ciphertext !== "string") return;
      const from = String(m.from || "peer");
      if (S.ignored.has(from.toLowerCase())) return;
      const fromId = String(m.fromId || "");
      const pub = S.remoteEcdhKeys.get(fromId);
      if (!pub || !S.roomEcdhKeyPair) {
        msg(
          "system",
          `a private message from ${from} could not be decrypted (no key yet — try again shortly)`,
          "err"
        );
        return;
      }
      try {
        const key = await deriveSharedAesKey(S.roomEcdhKeyPair.privateKey, pub, e2eeInfoDm(fromId, S.id));
        const { text } = await aesDecryptJson(key, m.iv, m.ciphertext);
        if (handleCallText(from, String(text || ""))) return;
        msg("system", `PM ${from}: ${String(text || "").slice(0, MAX_MSG)}`, "pm");
        beep();
      } catch {
        msg("system", `a private message from ${from} could not be decrypted`, "err");
      }
      return;
    }

    case "users": {
      // diff the old vs new roster so we can tear
      // down our direct mesh connection to anyone who just left — without
      // this, a departed peer's RTCPeerConnection/DataChannel would just
      // sit around forever instead of being cleaned up.
      const prevRoster = Array.isArray(S.roster) ? S.roster : [];
      const prevIds = new Set(prevRoster.map(u => u.id));
      S.roster = Array.isArray(m.users) ? m.users : S.roster;
      const currIds = new Set(S.roster.map(u => u.id));
      for (const id of prevIds) {
        if (id && id !== "host" && id !== S.id && !currIds.has(id)) {
          network.disconnectPeer(id);
          // also expire any transfer we were
          // RECEIVING from this peer right away, instead of leaving it
          // to sit until TRANSFER_TIMEOUT_MS (60s) expires it on its own.
          const departedNick = prevRoster.find(u => u.id === id)?.nick;
          if (departedNick) {
            for (const [xid, t] of S.incomingFiles) {
              if (t.from === departedNick)
                cancelIncomingFile(xid, `${departedNick} disconnected — transfer incomplete`);
            }
          }
        }
      }
      renderUsers();
      // third of the three READY prerequisites —
      // mark it once, don't reset it on subsequent roster pushes (a
      // later roster refresh must not knock the room back out of READY).
      if (!S.bootstrapRosterReady) {
        S.bootstrapRosterReady = true;
        bootstrapLog("bootstrap-roster-ready", { role: "peer" });
      }
      bootstrapMaybeReady();
      return;
    }

    case "nick": {
      if (m.id === S.id) {
        S.nick = m.next;
      }
      renderUsers();
      msg("system", `${m.old} is now ${m.next}`, "sys");
      return;
    }

    case "away": {
      renderUsers();
      msg("system", m.away ? `${m.nick} is now away` : `${m.nick} is back`, "sys");
      return;
    }

    case "topic": {
      S.topic = String(m.topic || "");
      setTopicLine();
      msg("system", `topic changed to: ${S.topic || "(none)"}`, "sys");
      return;
    }

    case "invite": {
      msg("system", `${m.by} invited ${m.target} — share the invite code with them`, "note");
      return;
    }

    case "kick": {
      S.kicked = true;
      msg("system", `you were kicked from the room${m.reason ? ": " + m.reason : ""}`, "err");
      return;
    }

    case "op": {
      renderUsers();
      msg("system", `${m.nick} is now operator`, "sys");
      return;
    }
    case "deop": {
      renderUsers();
      msg("system", `${m.nick} is no longer operator`, "sys");
      return;
    }
    case "voice": {
      renderUsers();
      msg("system", `${m.nick} was given voice`, "sys");
      return;
    }
    case "devoice": {
      renderUsers();
      msg("system", `${m.nick} had voice removed`, "sys");
      return;
    }

    case "file-start": {
      if (!validateTransferId(m.id)) return;
      const name = sanitizeFilename(m.name);
      const mime = sanitizeMime(m.mime);
      const size = Number(m.size);
      const totalChunks = Math.floor(Number(m.totalChunks));
      if (!validateFileMetadata({ name, mime, size, totalChunks })) return;
      if (!isValidFileHash(m.hash)) return; // no verifiable integrity hash — refuse the transfer outright
      // fromId is the verified sender of this packet —
      // network.handleIncoming() stamps m.fromId with the mesh-verified
      // peerId for anything arriving over a direct peer<->peer channel;
      // anything arriving straight over our own bootstrap channel to the
      // Host (no fromId stamped) can only have come from the Host itself.
      startIncomingFile(
        m.id,
        {
          name,
          mime,
          size,
          totalChunks,
          from: String(m.from || "peer").slice(0, 32),
          fromId: typeof m.fromId === "string" && m.fromId ? m.fromId : "host",
          hash: m.hash,
          mid: safeMid(m.mid),
          replyTo: sanitizeReplyTo(m.replyTo),
        },
        S.ignored
      );
      return;
    }

    case "file-chunk": {
      addIncomingChunk(m.id, m.index, m.data, typeof m.fromId === "string" && m.fromId ? m.fromId : "host");
      return;
    }

    case "file-end": {
      const t = await finishIncomingFile(m.id, typeof m.fromId === "string" && m.fromId ? m.fromId : "host");
      if (t) beep();
      return;
    }

    case "file-cancel": {
      if (!validateTransferId(m.id)) return;
      cancelIncomingFile(
        m.id,
        "the sender cancelled the transfer",
        typeof m.fromId === "string" && m.fromId ? m.fromId : "host"
      );
      return;
    }

    case "msg-edit":
    case "msg-delete": {
      handleMsgMod(m, String(m.nick || "")).catch(() => {});
      return;
    }

    case "reaction": {
      applyReaction({ mid: m.mid, emoji: m.emoji, nick: m.nick, rid: isSafeMid(m.rid) ? m.rid : undefined });
      return;
    }

    case "typing": {
      const nick = String(m.nick || "");
      if (nick && nick.toLowerCase() !== S.nick.toLowerCase()) {
        if (m.state) noteTyping(nick);
        else clearTypingFor(nick);
      }
      return;
    }

    case "ping": {
      if (S.peerData?.readyState === "open" && validateMessageId(m.mid)) {
        try {
          S.peerData.send(JSON.stringify({ type: "pong", mid: m.mid }));
        } catch {}
      }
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
        msg("system", `pong: ${rtt} ms`, "sys");
        S.pingSent.delete(m.mid);
      }
      return;
    }

    case "error": {
      msg("system", String(m.text || "error"), "err");
      return;
    }

    case "mesh-signal": {
      // an SDP offer/answer relayed by the Host from another
      // peer, aimed at establishing a direct (Host-bypassing) mesh
      // DataChannel between us and that peer.
      network.handleSignaling(m).catch(() => {});
      return;
    }

    default:
      return;
  }
}
