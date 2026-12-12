/* features/leave.js
   Leaving / cycling the connection */

import { view } from "../core/view-state.js";
import { modal } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { failFileProgress } from "../ui/file-bubbles.js";
import { status } from "../ui/status-bar.js";
import { setRole, setPath } from "../network/bootstrap-state.js";
import { renderUsers } from "../ui/roster-and-users.js";
import { stopQrScan } from "../qr/qr-ui.js";
import { stopBootstrapStatsPolling, renderBootstrapDiagnostics } from "../diagnostics/ice-diagnostics.js";
import { closeAllConnections, closeAllMeshConnections } from "../network/mesh-registry.js";
import { mediaRecorder, stopMediaStream, setMicUI } from "../media/voice-messages.js";
import { renderTyping } from "./typing-indicator.js";
import { cancelReply } from "../messaging/reply.js";

/* ---------------- leave / cycle ---------------- */

export function doLeave() {
  S.closed = true;
  cancelReply();
  stopQrScan();
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.onstop = null; // discard — don't send a half-finished recording on leave
    mediaRecorder.stop();
  }
  stopMediaStream();
  clearInterval(view.recordTimerInterval);
  view.recordTimerInterval = null;
  setMicUI(false);
  clearTimeout(S.typingIdleTimer);
  S.typingSelf = false;
  for (const t of S.typingOthers.values()) clearTimeout(t);
  S.typingOthers.clear();
  renderTyping();
  for (const t of S.incomingFiles.values()) {
    clearTimeout(t.timeoutId);
    if (t.el) failFileProgress(t.el, "disconnected");
  }
  S.incomingFiles.clear();
  for (const x of S.outgoingTransfers.values()) x.cancelled = true;
  S.outgoingTransfers.clear();
  S.reactions.clear();
  clearTimeout(S.searchClearTimer);
  S.roomKey = null;
  S.roomKeyRaw = null;
  S.roomEcdhKeyPair = null;
  S.remoteEcdhKeys.clear();
  S.pinnedHostPublicKey = null;
  S.pinnedHostFp = "";

  // every direct mesh link, its reconnect timer, and any
  // still-queued mesh signal must die here — otherwise a stale timer can
  // fire network.connectPeer() after leaving, or a peer's dc.onmessage
  // can still call network.handleIncoming() and mutate state for a room
  // we're no longer in.
  closeAllMeshConnections();

  // bootstrap lifecycle flags and the roster snapshot
  // must not survive into a rejoin — otherwise a stray "OPEN"->"READY"
  // transition or a leftover roster could let a fresh connection attempt
  // skip straight past its own real prerequisites. Bumping the bootstrap
  // generation also makes any late callback from the just-closed
  // Host<->Peer DataChannel recognize itself as stale (see the
  // generation checks in peerCreateOffer's dc handlers) even though we
  // already null S.peerData/S.hostPc in closeAllConnections().
  S.bootstrapGeneration++;
  S.bootstrapState = "IDLE";
  S.bootstrapHostHelloReady = false;
  S.bootstrapRoomKeyReady = false;
  S.bootstrapRosterReady = false;
  S.roster = null;
  S.pingSent.clear();

  // stop any live getStats() polling timer and clear the
  // diagnostic panel — a leftover interval would otherwise keep polling
  // a pc that closeAllConnections() is about to close anyway.
  stopBootstrapStatsPolling(S.bootstrapDiag);
  S.bootstrapDiag = null;
  renderBootstrapDiagnostics();

  closeAllConnections();
  status("bad", "left room");
  setRole("not connected");
  setPath("offline");
  S.role = "";
  modal.classList.remove("hide");
  msg("system", "left the room", "note");
  // refresh the Users panel against the now-empty
  // roster/mesh state instead of leaving the old participant list
  // on screen until something else happens to trigger a re-render.
  try {
    renderUsers();
  } catch {}
}
