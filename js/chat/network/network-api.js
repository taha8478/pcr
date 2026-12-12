/* network/network-api.js
   The `network` object: the transport-agnostic API the rest of the app talks to */

import { MESH_STATE } from "../core/constants.js";
import { validateMessageId } from "../core/validation.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { bootstrapLog } from "./bootstrap-state.js";
import { currentRoster } from "../ui/roster-and-users.js";
import { rid } from "../crypto/auth-proof.js";
import { desc } from "./ipv6-filter.js";
import { newMeshPC, waitForIce } from "./peer-connection.js";
import {
  meshEntry,
  meshEnsureEntry,
  meshTeardown,
  meshSetState,
  isMeshInitiator,
  getConnectedPeers,
  getMeshConnectionState,
} from "./mesh-registry.js";
import { meshSignalPacket, sendMeshSignal, wireMeshChannel, meshHandleSignal } from "./mesh-signaling.js";
import { sendTo } from "./host.js";
import { peerMessage } from "./peer-messages.js";

export const network = {
  /* Establishes (or reuses) a direct connection toward peerId, following
     the deterministic-initiator rule so both sides never race to open
     two redundant channels. Only meaningful between two non-Host peers —
     Host<->Peer edges already exist from the bootstrap connection. If
     we're the receiving side by the ID comparison, this just marks the
     slot as "expecting an offer" and returns; the actual PC is created
     in meshHandleSignal() when that offer arrives. */
  connectPeer(peerId) {
    const existing = meshEntry(peerId);
    if (
      existing &&
      (existing.state === MESH_STATE.CONNECTED ||
        existing.state === MESH_STATE.CONNECTING ||
        existing.state === MESH_STATE.SIGNALING)
    ) {
      return existing; // already connecting/connected — don't start a second one
    }
    const e = meshEnsureEntry(peerId);
    e.initiator = isMeshInitiator(S.id, peerId);
    meshSetState(peerId, MESH_STATE.SIGNALING);

    if (!e.initiator) return e; // we wait for their offer instead

    (async () => {
      try {
        const pc = newMeshPC(peerId);
        e.pc = pc;
        e.attempt = rid(); // tag this attempt so a stale answer for a torn-down one can't be applied here later
        const dc = pc.createDataChannel("mesh", { ordered: true });
        e.dc = dc;
        wireMeshChannel(peerId, dc);
        meshSetState(peerId, MESH_STATE.CONNECTING);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIce(pc);
        sendMeshSignal(meshSignalPacket("mesh-offer", peerId, desc(pc.localDescription), e.attempt));
      } catch {
        meshSetState(peerId, MESH_STATE.FAILED);
      }
    })();

    return e;
  },

  disconnectPeer(peerId) {
    meshTeardown(peerId);
  },

  /* Sends a packet directly to one connected participant. "host" is a
     special-cased target id (never a real mesh entry) — as a Peer,
     that's our original bootstrap DataChannel, which is just as
     "direct" as any mesh link, so callers like sendDm() can treat every
     recipient uniformly instead of special-casing the Host themselves.
     Otherwise, never falls back to routing through the Host — if the
     direct channel isn't open, the send fails and the caller learns the
     peer is unreachable rather than the packet silently taking a relay
     path. */
  send(peerId, packet) {
    if (peerId === "host" && S.role === "peer") {
      if (S.peerData?.readyState !== "open") return { ok: false, reason: "unreachable" };
      try {
        S.peerData.send(JSON.stringify(packet));
        bootstrapLog("direct-send", { role: "peer", target: "host", channel: "host-bootstrap" });
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: String(err?.message || err) };
      }
    }

    // Host<->Peer bootstrap connections live in
    // S.peers (peer.dc), NOT in S.mesh — S.mesh only ever holds direct
    // Peer<->Peer mesh links. As Host, sending to a normal participant
    // ID must look the recipient up in S.peers; falling through to
    // meshEntry() here (which is always empty for a Host, since the
    // Host never creates its own mesh entries) silently dropped every
    // Host-originated per-recipient send — file-end/file-cancel/DM —
    // even though the file chunks themselves were delivered fine via
    // the same peer.dc through a different call path.
    if (S.role === "host" && peerId !== "host") {
      const peer = S.peers.get(peerId);
      if (!peer || !peer.connected || peer.dc?.readyState !== "open") {
        return { ok: false, reason: "unreachable" };
      }
      try {
        peer.dc.send(JSON.stringify(packet));
        bootstrapLog("direct-send", { role: "host", target: peerId, channel: "host-bootstrap" });
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: String(err?.message || err) };
      }
    }

    const e = meshEntry(peerId);
    if (!e || e.state !== MESH_STATE.CONNECTED || e.dc?.readyState !== "open") {
      return { ok: false, reason: "unreachable" };
    }
    try {
      e.dc.send(JSON.stringify(packet));
      e.lastActivity = Date.now();
      bootstrapLog("direct-send", { role: "peer", target: peerId, channel: "mesh" });
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: String(err?.message || err) };
    }
  },

  /* Same delivery guarantee as send() — kept as a distinct name so call
     sites make the point-to-point/no-relay intent explicit at a glance. */
  sendDM(peerId, packet) {
    return network.send(peerId, packet);
  },

  /* Direct fan-out of one of OUR OWN data-plane packets to every other
     participant — role-agnostic per §7 ("sendPublic(packet) should not
     care whether the local participant is Host or Peer"). As Host that
     means every connected S.peers entry (the Host<->Peer bootstrap
     connections it already holds); as a Peer that means every
     mesh-connected participant plus the Host's own bootstrap channel.
     Either way this is the sender doing its own direct fan-out, never
     forwarding someone else's packet — see the Stage D comments in
     hostMessage()/peerMessage() for the receive-side half of that rule.
     Independent per-peer sends via Promise.allSettled — one slow or
     failed peer never blocks delivery to the rest. Returns
     {sent,failed,skipped} instead of throwing. */
  async broadcast(packet, options = {}) {
    const exclude = new Set([S.id, ...(options.exclude || [])]);

    if (S.role === "host") {
      const targets = [...S.peers.values()].filter(
        p => p.connected && p.dc?.readyState === "open" && !exclude.has(p.id)
      );
      const results = await Promise.allSettled(
        targets.map(p =>
          Promise.resolve(sendTo(p, packet) ? { ok: true } : { ok: false, reason: "unreachable" })
        )
      );
      const out = { sent: [], failed: [], skipped: [] };
      targets.forEach((p, i) => {
        const r = results[i];
        if (r.status === "fulfilled" && r.value.ok) out.sent.push(p.id);
        else out.failed.push(p.id);
      });
      return out;
    }

    const targets = getConnectedPeers().filter(id => !exclude.has(id));

    // The Host is reached over the original Host<->Peer bootstrap
    // DataChannel rather than a mesh entry, but from a Peer's point of
    // view it's still just "one more direct participant channel" — not
    // a separate call site (no duplicate delivery path per ).
    // network.send("host",…) already knows how to reach it.
    if (!exclude.has("host")) targets.push("host");

    const sends = targets.map(id => Promise.resolve(network.send(id, packet)));
    const results = await Promise.allSettled(sends);
    const out = { sent: [], failed: [], skipped: [] };
    targets.forEach((id, i) => {
      const r = results[i];
      if (r.status === "fulfilled" && r.value.ok) out.sent.push(id);
      else out.failed.push(id);
    });
    return out;
  },

  getConnectedPeers,
  getConnectionState: getMeshConnectionState,

  /* Dispatch hook for application-level packets arriving over an already-
     open mesh DataChannel. chat/me/dm/reaction/typing/file packets are
     channel-agnostic by construction (dedup keyed by message id via the
     shared seenIds cache, DM decryption keyed by sender id, not by which
     channel it arrived on) — so a mesh-delivered packet can go through
     the exact same handler peerMessage() already uses for Host-delivered
     ones instead of duplicating that logic here. This only ever fires
     for a peer receiving from another peer; the Host doesn't use the
     mesh graph itself since its own edges to every peer already exist
     from the bootstrap connection.

     Security (review, ): a mesh channel is a direct link to
     another PEER, not the Host, so only genuine DATA-PLANE packet types
     are allowed through to peerMessage() here. Control-plane types
     (kick/ban/unban/op/deop/voice/devoice/nick/away/topic/room-key/
     peer-key/users/hello/error/ping/pong/...) must only ever be trusted
     when they arrive over our own channel to the Host (S.peerData) —
     otherwise a mesh-connected peer could impersonate the Host and, for
     example, fake a "you were kicked" or a fake role change. */
  handleIncoming(peerId, packet) {
    if (S.role !== "peer") return;

    // "mesh-ping"/"mesh-pong" are a distinct pair from the
    // Host<->Peer-only "ping"/"pong" control-plane types (which stay out
    // of DATA_PLANE_TYPES below and are never trusted over a mesh link).
    // Handled right here, replying directly over the same mesh
    // DataChannel this arrived on, instead of being routed through
    // peerMessage() — that function's own "ping"/"pong" cases always
    // reply back over S.peerData (the Host channel), which would be
    // wrong for a direct peer<->peer ping. This is what makes
    // /ping <peerName> actually test the direct link instead of the
    // Host connection.
    if (packet?.type === "mesh-ping") {
      const dc = meshEntry(peerId)?.dc;
      if (dc && dc.readyState === "open") {
        try {
          dc.send(
            JSON.stringify({ type: "mesh-pong", mid: validateMessageId(packet.mid) ? packet.mid : "" })
          );
        } catch {}
      }
      return;
    }
    if (packet?.type === "mesh-pong") {
      const rec = S.pingSent.get(packet.mid);
      if (rec) {
        const rtt = Math.round(performance.now() - rec.t0);
        msg("system", `pong from ${rec.nick} — ${rtt}ms (direct mesh link)`, "sys");
        S.pingSent.delete(packet.mid);
      }
      return;
    }

    const DATA_PLANE_TYPES = new Set([
      "chat",
      "me",
      "dm",
      "reaction",
      "typing",
      "msg-edit",
      "msg-delete",
      "file-start",
      "file-chunk",
      "file-end",
      "file-cancel",
    ]);
    if (!DATA_PLANE_TYPES.has(packet?.type)) return;

    // Security (review, ): nickname is presentation metadata, not
    // identity. "chat"/"me"/"reaction"/"typing" are encrypted with the
    // room-wide key everyone shares, so successful decryption alone
    // doesn't prove who actually sent it — and a DM's "from" display
    // field isn't cryptographically bound at all (only fromId/the
    // derived key is, via ECDH). Without this, a mesh-connected peer
    // could put any name they like in "nick"/"from" and impersonate
    // someone else's display identity directly to us. peerId here is
    // the verified identity of whichever mesh channel this arrived on
    // (WebRTC DataChannels are inherently point-to-point — that part
    // can't be spoofed), so we overwrite the claimed nickname with the
    // Host-verified one from our local roster before handing off.
    const verifiedNick = currentRoster().find(u => u.id === peerId)?.nick;
    const corrected = { ...packet };
    if (verifiedNick) {
      if (typeof corrected.nick === "string") corrected.nick = verifiedNick;
      if (corrected.type === "dm") {
        corrected.from = verifiedNick;
      }
      if (corrected.type === "file-start") {
        corrected.from = verifiedNick;
      }
    }
    // fromId is stamped from peerId — the verified
    // identity of the mesh DataChannel this packet arrived on — for
    // every packet type that needs sender-binding downstream (DMs, and
    // the whole file-start/file-chunk/file-end/file-cancel family). This
    // happens unconditionally, independent of whether verifiedNick was
    // resolvable, because the channel identity itself is never spoofable
    // (WebRTC DataChannels are point-to-point) even if the local roster
    // hasn't caught up with this peer's current nickname yet.
    if (["dm", "file-start", "file-chunk", "file-end", "file-cancel"].includes(corrected.type)) {
      corrected.fromId = peerId;
    }
    peerMessage(JSON.stringify(corrected)).catch(() => {});
  },

  /* Entry point for a relayed mesh-signal packet — used by peerMessage()'s
     "mesh-signal" case. Kept as part of the public network API surface
     even though the concrete work happens in meshHandleSignal(). */
  handleSignaling(packet) {
    return meshHandleSignal(packet);
  },
};
