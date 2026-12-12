/* files/receive-file.js
   Receiving files: start, chunks, verify hash, finish, cancel */

import { MAX_CONCURRENT_TRANSFERS, TRANSFER_TIMEOUT_MS } from "../core/constants.js";
import { validateChunk, validateTransferId, isValidFileHash, sha256HexOfBase64 } from "../core/validation.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import {
  renderFileProgress,
  updateFileProgress,
  finalizeFileProgress,
  failFileProgress,
} from "../ui/file-bubbles.js";

// every incoming transfer is bound to the verified
// identity of whoever sent its file-start (info.fromId — the Host-side
// connection object's own id, or the mesh-verified peerId; never a
// claimed/spoofable field from inside the packet). addIncomingChunk(),
// finishIncomingFile(), and cancelIncomingFile() all take that same
// fromId and refuse to touch a transfer whose owner doesn't match —
// otherwise any other connected participant could inject chunks into,
// prematurely finish, or cancel a transfer they didn't start.
export function startIncomingFile(id, info, ignoredSet) {
  if (!validateTransferId(id)) return false;
  if (S.incomingFiles.has(id)) return false; // duplicate transfer id — ignore the repeat
  if (S.incomingFiles.size >= MAX_CONCURRENT_TRANSFERS) return false;
  if (!isValidFileHash(info.hash)) return false; // no verifiable integrity hash — refuse the transfer outright

  const skip = !!(ignoredSet && ignoredSet.has(String(info.from || "").toLowerCase()));
  const el = skip
    ? null
    : renderFileProgress(info.from, false, info.mid, info.replyTo, `receiving ${info.name}`);
  if (el) el.dataset.xferId = id;

  const t = {
    name: info.name,
    mime: info.mime,
    size: info.size,
    totalChunks: info.totalChunks,
    chunks: new Array(info.totalChunks),
    received: 0,
    from: info.from,
    fromId: info.fromId,
    hash: info.hash.toLowerCase(),
    mid: info.mid,
    replyTo: info.replyTo,
    el,
    skip,
    timeoutId: null,
  };
  t.timeoutId = setTimeout(() => expireIncomingFile(id), TRANSFER_TIMEOUT_MS);
  S.incomingFiles.set(id, t);
  return true;
}

function expireIncomingFile(id) {
  const t = S.incomingFiles.get(id);
  if (!t) return;
  S.incomingFiles.delete(id);
  if (t.el) failFileProgress(t.el, "transfer timed out — connection may be too slow or interrupted");
}

export function addIncomingChunk(id, index, data, fromId) {
  const t = S.incomingFiles.get(id);
  if (!t) return;
  if (t.fromId !== fromId) return; // chunk didn't come from the peer who started this transfer — drop it
  if (validateChunk(index, data, t.totalChunks)) {
    const idx = Number(index);
    if (t.chunks[idx] === undefined) {
      t.chunks[idx] = data;
      t.received++;
      if (t.el) updateFileProgress(t.el, (t.received / t.totalChunks) * 100);
    }
  }
  clearTimeout(t.timeoutId);
  t.timeoutId = setTimeout(() => expireIncomingFile(id), TRANSFER_TIMEOUT_MS);
}

export async function finishIncomingFile(id, fromId) {
  const t = S.incomingFiles.get(id);
  if (!t) return null;
  if (t.fromId !== fromId) return null; // only the original sender's file-end can finish this transfer
  S.incomingFiles.delete(id);
  clearTimeout(t.timeoutId);
  if (t.received !== t.totalChunks) {
    if (t.el) failFileProgress(t.el, "transfer incomplete — some parts were lost");
    else if (!t.skip) msg("system", "a file transfer was incomplete — some parts were lost", "err");
    return null;
  }
  if (t.skip) return null;
  const assembled = t.chunks.join("");
  // verify the reassembled file against the hash the
  // sender declared in file-start before ever rendering/offering it for
  // download — a mismatch means corruption or tampering in transit (or a
  // malicious peer that injected/altered chunks) and the file is rejected.
  let actualHash;
  try {
    actualHash = await sha256HexOfBase64(assembled);
  } catch {
    if (t.el) failFileProgress(t.el, "file rejected: could not verify integrity");
    else msg("system", `a file from ${t.from} could not be verified and was rejected`, "err");
    return null;
  }
  if (actualHash !== t.hash) {
    if (t.el) failFileProgress(t.el, "file rejected: integrity check failed");
    else msg("system", `a file from ${t.from} failed its integrity check and was rejected`, "err");
    return null;
  }
  if (t.el) finalizeFileProgress(t.el, t.from, assembled, t.mime, t.name, t.size);
  return t;
}

export function cancelIncomingFile(id, reason, fromId) {
  const t = S.incomingFiles.get(id);
  if (!t) return;
  // fromId===undefined means this is a trusted internal
  // cleanup call (peer disconnected, leaving the room) rather than a
  // network-triggered file-cancel — those always proceed. A
  // network-triggered call always passes a fromId and must match the
  // transfer's own owner, or any connected participant could cancel
  // someone else's transfer just by guessing/observing its id.
  if (fromId !== undefined && t.fromId !== fromId) return;
  S.incomingFiles.delete(id);
  clearTimeout(t.timeoutId);
  if (t.el) failFileProgress(t.el, reason || "transfer cancelled");
}
