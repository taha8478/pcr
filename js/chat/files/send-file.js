/* files/send-file.js
   Sending files (chunked over the data channel) */

import { PROTOCOL_VERSION, FILE_CHUNK_CHARS, MAX_CONCURRENT_TRANSFERS } from "../core/constants.js";
import {
  sanitizeMime,
  sanitizeFilename,
  validateFileMetadata,
  sha256HexOfArrayBuffer,
} from "../core/validation.js";
import { S } from "../core/state.js";
import { humanSize } from "../core/utils.js";
import { msg } from "../ui/messages.js";
import {
  renderFileProgress,
  updateFileProgress,
  finalizeFileProgress,
  failFileProgress,
} from "../ui/file-bubbles.js";
import { bootstrapLog, roomReady, roomNotReadyMessage } from "../network/bootstrap-state.js";
import { rid } from "../crypto/auth-proof.js";
import { meshEntry } from "../network/mesh-registry.js";
import { network } from "../network/network-api.js";
import { fileDeliveryLane } from "../network/file-backpressure.js";
import { stopTypingSelf } from "../features/typing-indicator.js";
import { cancelReply } from "../messaging/reply.js";
import { fileCapNow } from "../features/language.js";

/* ---------------- file sharing (chunked over the datachannel) ---------------- */

export async function sendFile(file) {
  if (!file) return;
  if (!roomReady()) {
    msg("system", roomNotReadyMessage(), "err");
    return;
  }
  if (S.outgoingTransfers.size >= MAX_CONCURRENT_TRANSFERS) {
    msg("system", "too many transfers already in progress — wait for one to finish", "err");
    return;
  }
  const capNow = fileCapNow();
  if (file.size > capNow) {
    msg(
      "system",
      `file too large — max ${humanSize(capNow)} for a room this size (every member gets their own copy)`,
      "err"
    );
    return;
  }

  let dataUrl;
  try {
    dataUrl = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error("read failed"));
      r.readAsDataURL(file);
    });
  } catch {
    msg("system", "could not read the selected file", "err");
    return;
  }

  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) {
    msg("system", "could not read the selected file", "err");
    return;
  }
  const meta = dataUrl.slice(5, commaIdx);
  const mime = sanitizeMime(meta.split(";")[0] || file.type);
  const base64 = dataUrl.slice(commaIdx + 1);

  const id = rid();
  const mid = rid();
  const totalChunks = Math.max(1, Math.ceil(base64.length / FILE_CHUNK_CHARS));
  const name = sanitizeFilename(file.name);
  const size = file.size;
  const replyTo = S.replyTo ? { nick: S.replyTo.nick, text: S.replyTo.text } : null;

  if (!validateFileMetadata({ name, mime, size, totalChunks })) {
    msg("system", "that file couldn't be validated for sending", "err");
    return;
  }

  // hash the actual file bytes (not the base64 text) up
  // front and send that hash in file-start. Every receiver verifies the
  // reassembled transfer against it before rendering/offering it for
  // download, so corruption or tampering in transit — including a
  // malicious peer injecting/altering chunks — is caught rather than
  // silently accepted.
  let hash;
  try {
    hash = await sha256HexOfArrayBuffer(await file.arrayBuffer());
  } catch {
    msg("system", "could not compute an integrity hash for this file — not sent", "err");
    return;
  }

  cancelReply();
  stopTypingSelf();

  const xfer = { cancelled: false };
  S.outgoingTransfers.set(id, xfer);
  const placeholder = renderFileProgress(S.nick, true, mid, replyTo, `sending ${name}`);
  placeholder.dataset.xferId = id;

  const isHost = S.role === "host";

  if (isHost) {
    // the Host branch now uses exactly the same
    // per-recipient delivery model as the Peer branch below — one
    // independent fileDeliveryLane() per connected peer, so a failed or
    // slow recipient can never abort or falsely affect another's
    // delivery, and each recipient gets told the truth about their OWN
    // lane (file-end if it finished, file-cancel if it didn't) instead
    // of one collapsed success/failure for the whole transfer.
    const recipients = [...S.peers.values()]
      .filter(p => p.connected && p.dc?.readyState === "open")
      .map(p => ({ id: p.id, dc: p.dc, onProgress: null }));

    if (recipients.length === 0) {
      S.outgoingTransfers.delete(id);
      failFileProgress(placeholder, "no recipients connected");
      return;
    }
    // drive the sender's own progress bar off the first recipient's lane
    // — an approximation (each lane paces itself independently), same
    // convention the Peer branch uses for its "host" lane below.
    recipients[0].onProgress = n => updateFileProgress(placeholder, (n / totalChunks) * 100);

    // capture file-start's actual per-recipient delivery
    // result instead of firing-and-forgetting it — a recipient whose
    // file-start never arrived must not then get a file-chunk lane
    // started for it (that would leave it with an orphaned, half-created
    // incoming transfer that never got announced).
    const startResult = await network.broadcast({
      type: "file-start",
      id,
      from: S.nick,
      name,
      mime,
      size,
      totalChunks,
      mid,
      replyTo,
      hash,
      v: PROTOCOL_VERSION,
    });
    const started = new Set(startResult.sent);
    const eligible = recipients.filter(r => started.has(r.id));

    if (eligible.length === 0) {
      S.outgoingTransfers.delete(id);
      failFileProgress(placeholder, "transfer failed — no recipient received the file");
      return;
    }
    if (!eligible[0].onProgress) eligible[0].onProgress = recipients[0].onProgress;

    const chunks = [];
    for (let i = 0; i < totalChunks; i++)
      chunks.push(base64.slice(i * FILE_CHUNK_CHARS, (i + 1) * FILE_CHUNK_CHARS));

    const laneResults = await Promise.allSettled(
      eligible.map(r => fileDeliveryLane(r.dc, chunks, id, xfer, r.onProgress))
    );

    S.outgoingTransfers.delete(id);

    if (xfer.cancelled) {
      // a genuine user-initiated cancel applies to everyone equally —
      // nobody has (or should keep) a complete copy
      for (const r of eligible) {
        const res = network.send(r.id, { type: "file-cancel", id });
        bootstrapLog("host-file-cancel-send", {
          target: r.id,
          ok: res.ok,
          reason: res.ok ? undefined : res.reason,
        });
      }
      failFileProgress(placeholder, "transfer cancelled");
      return;
    }

    const succeeded = [],
      notDelivered = [];
    eligible.forEach((r, i) => {
      const ok = laneResults[i].status === "fulfilled" && laneResults[i].value === true;
      (ok ? succeeded : notDelivered).push(r.id);
    });
    // verify (and log) the actual delivery result of
    // file-end/file-cancel themselves — a lane finishing successfully
    // said nothing about whether the *notification* about it reached
    // the recipient (that's exactly the routing bug network.send() had).
    for (const rid of succeeded) {
      const res = network.send(rid, { type: "file-end", id });
      bootstrapLog("host-file-end-send", {
        target: rid,
        ok: res.ok,
        reason: res.ok ? undefined : res.reason,
      });
    }
    for (const rid of notDelivered) {
      const res = network.send(rid, { type: "file-cancel", id });
      bootstrapLog("host-file-cancel-send", {
        target: rid,
        ok: res.ok,
        reason: res.ok ? undefined : res.reason,
      });
    }

    if (succeeded.length === 0) {
      failFileProgress(placeholder, "transfer failed — no recipient received the file");
      return;
    }
    finalizeFileProgress(placeholder, S.nick, base64, mime, name, size);
    if (notDelivered.length > 0) {
      msg(
        "system",
        `file delivered to ${succeeded.length}/${recipients.length} recipient(s) — ${notDelivered.length} could not receive it`,
        "err"
      );
    }
    return;
  }

  // capture file-start's actual per-recipient delivery
  // result instead of firing-and-forgetting it — a recipient whose
  // file-start never arrived must not then get a file-chunk lane started
  // for it (that would leave it with an orphaned, half-created incoming
  // transfer that never got announced).
  const startResult = await network.broadcast({
    type: "file-start",
    id,
    from: S.nick,
    name,
    mime,
    size,
    totalChunks,
    mid,
    replyTo,
    hash,
    v: PROTOCOL_VERSION,
  });
  const started = new Set(startResult.sent);

  // a public file transfer is one logical
  // transfer with an INDEPENDENT delivery lane per recipient — Host
  // failing must never cause file-cancel to go out to mesh peers who
  // successfully received every chunk (the previous logic used the Host
  // lane's result as the transfer's global success/failure, which could
  // discard a peer's already-complete file just because Host's channel
  // had a problem). Each recipient gets told the truth about their OWN
  // delivery: file-end if their lane finished, file-cancel if it didn't.
  const chunks = [];
  for (let i = 0; i < totalChunks; i++)
    chunks.push(base64.slice(i * FILE_CHUNK_CHARS, (i + 1) * FILE_CHUNK_CHARS));

  const candidates = [
    { id: "host", dc: S.peerData, onProgress: n => updateFileProgress(placeholder, (n / totalChunks) * 100) },
  ];
  for (const pid of network.getConnectedPeers()) {
    const dc = meshEntry(pid)?.dc;
    if (dc) candidates.push({ id: pid, dc, onProgress: null });
  }
  const recipients = candidates.filter(r => started.has(r.id));

  if (recipients.length === 0) {
    S.outgoingTransfers.delete(id);
    failFileProgress(placeholder, "transfer failed — no recipient received the file");
    return;
  }

  const laneResults = await Promise.allSettled(
    recipients.map(r => fileDeliveryLane(r.dc, chunks, id, xfer, r.onProgress))
  );

  S.outgoingTransfers.delete(id);

  if (xfer.cancelled) {
    // a genuine user-initiated cancel applies to everyone equally —
    // nobody has (or should keep) a complete copy
    for (const r of recipients) network.send(r.id, { type: "file-cancel", id });
    failFileProgress(placeholder, "transfer cancelled");
    return;
  }

  const succeeded = [],
    notDelivered = [];
  recipients.forEach((r, i) => {
    const ok = laneResults[i].status === "fulfilled" && laneResults[i].value === true;
    (ok ? succeeded : notDelivered).push(r.id);
  });
  for (const rid of succeeded) network.send(rid, { type: "file-end", id });
  for (const rid of notDelivered) network.send(rid, { type: "file-cancel", id });

  if (succeeded.length === 0) {
    failFileProgress(placeholder, "transfer failed — no recipient received the file");
    return;
  }
  finalizeFileProgress(placeholder, S.nick, base64, mime, name, size);
  if (notDelivered.length > 0) {
    msg(
      "system",
      `file delivered to ${succeeded.length}/${recipients.length} recipient(s) — ${notDelivered.length} could not receive it`,
      "err"
    );
  }
}
