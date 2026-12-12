/* commands/handlers/info.js
   Information & diagnostics commands.
   Each handler receives the parsed command ({ cmd, parts, rest, restText, t }) and returns true when it handled it. */

import { sysBlock } from "../../ui/status-bar.js";
import { netTest, permsReport } from "../../diagnostics/self-check.js";
import { S } from "../../core/state.js";
import { connectedCount, meshEntry } from "../../network/mesh-registry.js";
import { currentRoster, meshStatusGlyph } from "../../ui/roster-and-users.js";
import { network } from "../../network/network-api.js";
import { $ } from "../../core/dom-refs.js";
import { PROTOCOL_VERSION, NETWORK_MODE, NETWORK_PROTOCOL_VERSION } from "../../core/constants.js";
import { SIGNALING_VERSION, formatFingerprint } from "../../crypto/host-identity.js";
import { msg } from "../../ui/messages.js";

export const handlers = {
  "/help": () => {
    sysBlock([
      "/nick <name> · /bio [text] · /users · /names · /who · /whois <user> · /me <action>",
      "/msg <user> <msg> · /query <user> <msg> · /ignore <user> · /unignore <user>",
      "/away [message] · /ping · /topic [text] · /invite <user>",
      "/kick <user> [reason] · /ban <user> · /unban <user> · /op <user> · /deop <user>",
      "/voice <user> · /devoice <user> · /status · /security · /network · /bootstrap · /version · /time · /motd",
      "/echo <text> · /clear · /reload · /cycle · /quit · /part · /leave · /room",
      "/export · /search <term> · /mute · /unmute · /perms [ask] · /nettest (IPv6 check)",
      "double-click a message to reply · 📎 to send a file · 🎙 to record a voice message · tap a bubble to react",
      "file/voice transfers show live progress and a cancel button — max 32MB, 4 at a time",
      "every signaling code (invite code, reply code, confirmation code) can be shown/scanned as a QR — no camera needed, copy/paste always works too",
    ]);
    return true;
  },
  "/nettest": () => {
    netTest();
    return true;
  },
  "/perms": ({ restText }) => {
    permsReport(restText.trim().toLowerCase() === "ask");
    return true;
  },
  "/status": () => {
    const peers = S.role === "host" ? connectedCount() : Math.max(0, currentRoster().length - 1);
    const dcState = S.role === "host" ? "n/a (per-peer)" : S.peerData?.readyState || "none";
    const meshLine =
      S.role === "peer"
        ? `mesh: ${network.getConnectedPeers().length} direct / ${peers} known`
        : "mesh: n/a (Host connects directly to every peer already)";
    const lines = [
      `role=${S.role || "none"}`,
      `nick=${S.nick || "-"}`,
      `connection=${S.connState}`,
      `path=${$("path").textContent}`,
      `peers=${peers}`,
      `protocol=v${PROTOCOL_VERSION} · signaling=v${SIGNALING_VERSION} · network=${NETWORK_MODE} v${NETWORK_PROTOCOL_VERSION}`,
      `datachannel=${dcState}`,
      meshLine,
      `transfers: sending=${S.outgoingTransfers.size} receiving=${S.incomingFiles.size}`,
    ];
    // Peer-only bootstrap lifecycle detail — this is
    // what /bootstrap's full trail boils down to at a glance.
    if (S.role === "peer") {
      lines.push(
        `bootstrap=${S.bootstrapState}`,
        `hostHello=${S.bootstrapHostHelloReady ? "yes" : "no"} · roomKey=${S.bootstrapRoomKeyReady ? "yes" : "no"} · roster=${S.bootstrapRosterReady ? "yes" : "no"}`
      );
    }
    sysBlock(lines);
    return true;
  },
  "/network": () => {
    // per-peer network diagnostics — never logs/shows secrets,
    // only connection-state metadata.
    if (S.role !== "peer") {
      sysBlock([
        `network mode: ${NETWORK_MODE} (v${NETWORK_PROTOCOL_VERSION})`,
        "as Host you already connect directly to every peer (that IS the mesh edge to each of them) — per-peer mesh diagnostics are only meaningful from a Peer's point of view",
        `connected peers: ${connectedCount()}/${S.peers.size}`,
      ]);
      return true;
    }
    const lines = [`network mode: ${NETWORK_MODE} (v${NETWORK_PROTOCOL_VERSION})`];
    const others = currentRoster().filter(u => u.nick !== S.nick && u.id !== "host");
    if (others.length === 0) {
      lines.push("no other peers in the room yet");
    } else {
      for (const u of others) {
        const st = meshStatusGlyph(u.id);
        const e = meshEntry(u.id);
        const dcState = e?.dc?.readyState || "—";
        const pcState = e?.pc?.connectionState || "—";
        const lastMs = e?.lastActivity
          ? `${Math.max(0, Math.round((Date.now() - e.lastActivity) / 1000))}s ago`
          : "—";
        const reconnectPart = e?.reconnectAttempts
          ? ` · reconnect attempts=${e.reconnectAttempts}${e.reconnectTimer ? " (next retry pending)" : ""}`
          : "";
        lines.push(
          `${st.glyph} ${u.nick} · id=${u.id} · state=${st.title} · dc=${dcState} · pc=${pcState} · last activity=${lastMs}${reconnectPart}`
        );
      }
    }
    lines.push(`host channel: ${S.peerData?.readyState || "none"}`);
    // §MESH-QUEUE diagnostic: signals still waiting for bootstrapReady()
    // before they can go out (see sendMeshSignal/flushMeshSignalQueue).
    lines.push(`queued mesh signals: ${S.meshSignalQueue.length}`);
    lines.push(
      "a peer behind a restrictive NAT/firewall may show as ⚠/× unless a TURN server is configured; see /bootstrap for the detailed event trail"
    );
    sysBlock(lines);
    return true;
  },
  "/bootstrap": ({ rest, t }) => {
    // surfaces the Host<->Peer bootstrap diagnostic
    // trail — role/stage/state only, never secrets (see bootstrapLog()).
    // Useful for telling apart *where* a failed join actually broke:
    // offer never generated, Host never accepted it, signature
    // rejected, ICE failed, DataChannel never opened, or hello/roster
    // never arrived after a technically-successful bootstrap.
    // slice widened from 30 — per-candidate ICE events now
    // add several entries per attempt, so 30 could truncate before the
    // actual ICE-failure summary at the end.
    if (S.bootstrapLog.length === 0) {
      sysBlock(["no bootstrap diagnostic entries yet for this session"]);
      return true;
    }
    const lines = S.bootstrapLog.slice(-60).map(e => {
      const ts = new Date(e.t).toLocaleTimeString();
      const rest = Object.keys(e)
        .filter(k => k !== "t" && k !== "stage")
        .map(k => `${k}=${e[k]}`)
        .join(" ");
      return `[${ts}] ${e.stage}${rest ? " — " + rest : ""}`;
    });
    sysBlock(lines);
    sysBlock([
      'tip: the left sidebar\'s "Bootstrap Diagnostics" panel shows live ICE/candidate state and has a "copy diagnostics" button with a fuller report',
    ]);
    return true;
  },
  "/security": () => {
    sysBlock([
      "── trust model (read this, don't just trust the label) ──",
      `architecture: ${NETWORK_MODE} — the Host coordinates the room (signaling, membership, moderation) but does not relay normal messages; chat/DM/files/voice/typing/reactions travel directly between participants over mesh DataChannels`,
      "transport: WebRTC DataChannel, encrypted with DTLS — always on, automatic, protects data in transit, for every direct link (Host<->Peer and Peer<->Peer alike)",
      "room-wide chat/me messages: end-to-end encrypted (ECDH + HKDF + AES-256-GCM) with a room key — but the Host generates and holds this key, so the Host CAN still read room-wide chat as a genuine room member",
      "private messages (DMs) between two PEERS: encrypted with a key only those two participants can derive, and sent only over their direct mesh channel — the Host is not in the data path for peer-to-peer DMs at all",
      "DMs to/from the Host: naturally readable by the Host, since it's the actual sender or recipient — not a gap",
      "file and voice transfers: NOT yet end-to-end encrypted — only text (chat/me/dm) is, for now; delivered the same way, directly to each recipient",
      "bootstrapping a new Host<->Peer connection: fully manual/offline — invite code, reply code and confirmation code are copy-pasted by you, never sent through any server",
      "forming a direct Peer<->Peer mesh link: signaled live through the Host's already-open channels (SDP/ICE only — the Host coordinates this but never sees or needs to understand the resulting message content)",
      "network: IPv6 only — no STUN, TURN or other third-party server is ever contacted; if two devices have no IPv6 path between them, the peer is shown as unreachable",
      S.role === "host"
        ? `this room's host identity: ${S.hostIdentityFp ? formatFingerprint(S.hostIdentityFp) : "unavailable — identity generation failed"}`
        : `pinned host identity for this session: ${S.pinnedHostFp ? formatFingerprint(S.pinnedHostFp) : "none — not connected via a verified invite code"}`,
      `identity persistence: ${S.identityPersisted ? "saved locally (survives reload)" : "in-memory only for this session"}`,
      `host identity trust: TOFU (trust-on-first-use) keyed by the host's nickname — a mismatch on reconnect triggers a warning`,
      `end-to-end encryption: ${S.roomKey ? "active for this session" : "not yet established"}`,
      "ICE servers: none (IPv6-only)",
      "internet dependency: none required — a private IPv6 (fdxx) link on the same network works offline too",
    ]);
    return true;
  },
  "/version": () => {
    msg(
      "system",
      `Private Chat Room — IRC-like Client v2.0 (Serverless WebRTC, ${NETWORK_MODE} v${NETWORK_PROTOCOL_VERSION})`,
      "sys"
    );
    return true;
  },
  "/time": () => {
    msg("system", new Date().toString(), "sys");
    return true;
  },
  "/motd": () => {
    sysBlock([
      "Private Chat Room",
      "Serverless WebRTC — Direct Mesh",
      "The Host coordinates the room but doesn't relay normal messages.",
      "Participants communicate directly with each other.",
      "The Host distributes participant information and coordinates WebRTC signaling.",
      "This application does not require a central message server.",
      "No external chat server · Manual + mesh-assisted signaling",
    ]);
    return true;
  },
  "/echo": ({ restText }) => {
    msg("system", restText, "sys");
    return true;
  },
};
