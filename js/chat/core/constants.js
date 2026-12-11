/* core/constants.js
   Protocol / size / timing constants, reaction emojis, network mode, mesh link states
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

const MAX_MSG = 2000;
const PROTOCOL_VERSION = 4; // bumped: file-start now carries a required SHA-256 "hash" field for file-integrity verification (§FILE-INTEGRITY)
const MAX_FILE_BYTES = 32*1024*1024;              // 4MB cap — this link has no server, everything rides the datachannel
const FILE_CHUNK_CHARS = 32000;                  // base64 chars per chunk (~12KB binary), safe under datachannel message limits
const MAX_FILE_CHUNKS = Math.ceil((MAX_FILE_BYTES*4/3)/FILE_CHUNK_CHARS)+4;
const MAX_CONCURRENT_TRANSFERS = 4;              // both directions — caps memory a misbehaving peer could force us to allocate
const CHUNK_HIGH_WATER_MARK = 262144;            // pause sending on this channel once bufferedAmount passes 256KB
const CHUNK_LOW_WATER_MARK = 65536;              // resume once it drains back under 64KB
const TRANSFER_TIMEOUT_MS = 60000;               // abort an incoming transfer if no chunk arrives for this long
const REPLAY_CACHE_MAX = 500;                    // bounded — oldest ids fall off once full, so this can never grow unbounded
const REACTION_EMOJIS = ["👍","👎","❤️","🔥","😂","😮","😢","🎉","🙏","😡","🤔","👏"];

/* ---------------- network core: architecture constants ----------------
   NETWORK_MODE documents (and, as of Stage E, is enforced by) the
   data-plane architecture: chat/DM/files/voice/typing/reactions travel
   directly between participants over mesh DataChannels. The Host is
   authoritative for the control plane only (signaling, join/leave,
   registry, identity, roles, ban, topic) and is no longer a hop for
   data-plane traffic — see the "Stage D" comments in hostMessage().
   CONTROL PLANE  = signaling, join/leave, registry, identity, roles, ban, topic
   DATA PLANE     = chat, DM, files, voice, typing, reactions, ACKs */
const NETWORK_MODE = "DIRECT_MESH";
const NETWORK_PROTOCOL_VERSION = 1; // mesh-signal wire version — bump if the offer/answer packet shape changes

/* Connection lifecycle states for a single mesh (peer<->peer) link. */
const MESH_STATE = {
  NEW: "new",
  SIGNALING: "signaling",
  CONNECTING: "connecting",
  CONNECTED: "connected",
  DISCONNECTED: "disconnected",
  FAILED: "failed",
  CLOSED: "closed"
};
