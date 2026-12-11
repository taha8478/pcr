/* core/state.js
   The single shared state object `S` (room, peers, role, transfers, flags …)
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

const S = {
  nick:"",
  role:"",
  id:"",
  room:"",
  hostCode:"",
  hostPc:null,
  peerData:null,
  peers:new Map(),          // host: id -> {id,nick,pc,dc,connected,answerCode,away,awayMsg,op,voice}
  roster:null,              // peer: cached full roster pushed by host
  topic:"",
  roomPassword:"",
  authSalt:"",
  authChallenge:"",
  banned:new Set(),         // host only, lowercased nicknames
  ignored:new Set(),        // client-side, lowercased nicknames
  awaySelf:false,
  awayMsgSelf:"",
  connState:"wait",
  pingSent:new Map(),       // mid -> {t0, nick}
  kicked:false,
  reconnecting:false,
  closed:false,
  replyTo:null,           // {mid,nick,text} — pending reply target, or null
  bioSelf:"",              // own status / bio text
  typingSelf:false,        // whether we've signaled "typing" to the room
  typingIdleTimer:null,    // debounce timer that clears our own typing state
  typingOthers:new Map(),  // nick -> auto-expiry timeout id, for the "X is typing…" line
  incomingFiles:new Map(), // transfer id -> {name,mime,size,totalChunks,chunks,received,from,mid,replyTo,el,timeoutId,skip}
  outgoingTransfers:new Map(), // transfer id -> {cancelled}
  seenIds:makeReplayCache(REPLAY_CACHE_MAX), // dedups chat/me/dm message ids against replay
  hostIdentityKeyPair:null,  // HOST role: this browser's persistent ECDSA identity (in-memory cache)
  identityPersisted:false,   // whether the identity above actually made it into IndexedDB
  hostIdentityFp:"",         // HOST role: this host's own fingerprint for the current room
  pinnedHostPublicKey:null,  // PEER role: the host's public key, imported and TOFU-verified for this room
  pinnedHostFp:"",           // PEER role: fingerprint of the pinned host identity above
  roomEcdhKeyPair:null,      // both roles: own ephemeral ECDH keypair for this session
  roomKey:null,              // both roles: AES-GCM CryptoKey for room-wide chat/me messages
  roomKeyRaw:null,           // HOST only: kept in memory to (re)wrap for each newly-joining peer
  remoteEcdhKeys:new Map(),  // id -> imported ECDH public CryptoKey ("host" key stored under that literal id)
  reactions:new Map(),     // mid -> Map(emoji -> Set(nick))
  seenReactionIds:makeReplayCache(REPLAY_CACHE_MAX), // defensive dedup for reaction toggle events (protects against any duplicate delivery, e.g. during the brief window a peer is reachable by more than one path)
  muted:false,             // notification sound off
  searchClearTimer:null,
  bootstrapLog:[],         // in-memory Host<->Peer bootstrap diagnostic trail — role/stage/state only, never secrets (see bootstrapLog())
  // §ICE-DIAG: live ICE/candidate/getStats() diagnostic record for the
  // single most-recent Host<->Peer bootstrap RTCPeerConnection (both
  // roles) — see initBootstrapDiag()/renderBootstrapDiagnostics(). A
  // fresh attempt replaces this object outright (object-identity is the
  // staleness guard: any async callback captured a reference to its own
  // diag and checks S.bootstrapDiag===diag before touching anything).
  // Deliberately NOT the mesh peer<->peer connections — those already
  // have their own, separate per-peer status via S.mesh/meshSetState().
  bootstrapDiag:null,
  // §5/§7 (review fix): Peer-side Host<->Peer bootstrap lifecycle state.
  // bootstrapGeneration is bumped on every new peerCreateOffer() attempt;
  // every onopen/onclose/onmessage/onerror callback captures its own
  // generation and checks it (and S.peerData===dc) before touching any
  // shared state, so a stale attempt's callbacks can never clobber a
  // newer one. bootstrapState distinguishes OPEN (DataChannel usable)
  // from READY (DataChannel open AND hello+room-key+roster all done) —
  // only READY means the room is actually usable.
  bootstrapGeneration:0,
  bootstrapState:"IDLE",     // IDLE | OFFER_READY | WAITING_HOST_ANSWER | CONNECTING | OPEN | READY | FAILED | CLOSED
  bootstrapHostHelloReady:false,
  bootstrapRoomKeyReady:false,
  bootstrapRosterReady:false,

  /* ---------------- network core: direct mesh connection graph ----------------
     Data-plane mesh connection graph, actively used since Stage B/C:
     chat/DM/reaction/typing/file/voice all fan out over these direct
     DataChannels once formed. The Host<->Peer bootstrap connection
     itself (S.peers / S.hostPc / S.peerData) is separate and unaffected
     — it's the control-plane edge each peer already has to the Host. */
  // Note (review): a separate Host-authoritative "participants" registry
  // was originally scaffolded here in Stage A, but turned out redundant —
  // the app already has one (S.roster / buildRoster(), pushed as "users"
  // packets), and Stages C–E build on that existing mechanism rather than
  // maintaining two parallel registries.
  mesh:new Map(),           // data plane: participantId -> {participantId,pc,dc,state,initiator,createdAt,lastActivity,sendQueue}
  meshSignalQueue:[],       // §MESH-QUEUE: mesh-offer/mesh-answer packets that couldn't be sent yet because
                            // bootstrapReady() was false when sendMeshSignal() was called (e.g. a "peer-key"
                            // for a newly-joined participant arrived before our own room reached READY).
                            // Flushed by flushMeshSignalQueue() the moment bootstrapMaybeReady() fires.
};
