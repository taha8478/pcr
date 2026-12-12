/* network/file-backpressure.js
   Data-channel back-pressure for file transfers and delivery lanes */

import { CHUNK_HIGH_WATER_MARK, CHUNK_LOW_WATER_MARK } from "../core/constants.js";

/* ---------------- datachannel backpressure (file transfer only) ----------------
   Small control packets (nick/away/invite/topic/moderation) go straight
   through broadcastControl()/sendTo() above — they're tiny and infrequent.
   Bulk file chunks are different: sending them as fast as JS can loop
   would let the browser's internal send queue grow without bound on a
   slow link. These helpers pace chunk sending against the channel's own
   backpressure signal instead. */

function waitForBufferedAmountLow(dc) {
  return new Promise(resolve => {
    if (!dc || dc.readyState !== "open" || dc.bufferedAmount <= CHUNK_HIGH_WATER_MARK) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      dc.removeEventListener("bufferedamountlow", onLow);
      resolve();
    };
    const onLow = () => finish();
    try {
      dc.bufferedAmountLowThreshold = CHUNK_LOW_WATER_MARK;
    } catch {}
    dc.addEventListener("bufferedamountlow", onLow);
    // some browsers/older RTCDataChannel implementations never fire this
    // event reliably — don't let a stalled listener wedge the transfer forever
    setTimeout(finish, 4000);
  });
}

// single-channel send used for the transfer's own origin (either a peer
// sending to the host, or the host broadcasting its own file) — genuinely
// waits for the channel to drain before queuing more
async function sendFileChunkViaChannel(dc, packet) {
  if (!dc || dc.readyState !== "open") return false;
  if (dc.bufferedAmount > CHUNK_HIGH_WATER_MARK) await waitForBufferedAmountLow(dc);
  if (!dc || dc.readyState !== "open") return false;
  try {
    dc.send(JSON.stringify(packet));
    return true;
  } catch {
    return false;
  }
}

// broadcastFileChunk() used to be the Host branch's
// send path — it awaited every peer's channel via Promise.allSettled but
// then discarded each individual result and unconditionally returned
// true, so the Host could never actually know which recipients got the
// file. It has been removed; the Host branch of sendFile() now uses the
// same fileDeliveryLane()-per-recipient model as the Peer branch below,
// so both directions share one real per-recipient delivery result
// instead of a single collapsed true/false for the whole transfer.

// relayFileChunk() (the Host's pass-through forward of a peer's
// incoming chunk to every other peer) has been removed. It was exactly
// the "receive at Host, forward to all Peers" pattern the migration to
// direct mesh eliminates () — file chunks now reach other peers via
// each sender's own per-recipient delivery lanes (see fileDeliveryLane
// below), never by bouncing through the Host.

// One independent delivery lane per recipient channel for a file/voice
// transfer. Each lane drains the full chunk list at the pace of its own
// channel's backpressure (sendFileChunkViaChannel already awaits
// bufferedAmountLow per-channel) — so a slow recipient's lane never
// blocks any other lane. Used for the peer-role sender, where a transfer
// has one lane to the Host plus one lane per directly mesh-connected
// peer, run concurrently via Promise.allSettled; each lane's own
// true/false result then decides whether THAT recipient gets file-end or
// file-cancel — see sendFile()'s per-recipient outcome handling below.
export async function fileDeliveryLane(dc, chunks, id, xfer, onProgress) {
  for (let i = 0; i < chunks.length; i++) {
    if (xfer.cancelled) return false;
    const ok = await sendFileChunkViaChannel(dc, { type: "file-chunk", id, index: i, data: chunks[i] });
    if (!ok) return false;
    if (onProgress) onProgress(i + 1);
  }
  return true;
}
