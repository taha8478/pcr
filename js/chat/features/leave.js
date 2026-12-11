/* features/leave.js
   Leaving / cycling the connection
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- leave / cycle ---------------- */

function doLeave(){
  S.closed=true;
  cancelReply();
  stopQrScan();
  if(mediaRecorder && mediaRecorder.state==="recording"){
    mediaRecorder.onstop=null; // discard — don't send a half-finished recording on leave
    mediaRecorder.stop();
  }
  stopMediaStream();
  clearInterval(recordTimerInterval);
  recordTimerInterval=null;
  setMicUI(false);
  clearTimeout(S.typingIdleTimer);
  S.typingSelf=false;
  for(const t of S.typingOthers.values()) clearTimeout(t);
  S.typingOthers.clear();
  renderTyping();
  for(const t of S.incomingFiles.values()){
    clearTimeout(t.timeoutId);
    if(t.el) failFileProgress(t.el,"disconnected");
  }
  S.incomingFiles.clear();
  for(const x of S.outgoingTransfers.values()) x.cancelled=true;
  S.outgoingTransfers.clear();
  S.reactions.clear();
  clearTimeout(S.searchClearTimer);
  S.roomKey=null;
  S.roomKeyRaw=null;
  S.roomEcdhKeyPair=null;
  S.remoteEcdhKeys.clear();
  S.pinnedHostPublicKey=null;
  S.pinnedHostFp="";

  // §LEAVE-CLEANUP: every direct mesh link, its reconnect timer, and any
  // still-queued mesh signal must die here — otherwise a stale timer can
  // fire network.connectPeer() after leaving, or a peer's dc.onmessage
  // can still call network.handleIncoming() and mutate state for a room
  // we're no longer in.
  closeAllMeshConnections();

  // §LEAVE-CLEANUP: bootstrap lifecycle flags and the roster snapshot
  // must not survive into a rejoin — otherwise a stray "OPEN"->"READY"
  // transition or a leftover roster could let a fresh connection attempt
  // skip straight past its own real prerequisites. Bumping the bootstrap
  // generation also makes any late callback from the just-closed
  // Host<->Peer DataChannel recognize itself as stale (see the
  // generation checks in peerCreateOffer's dc handlers) even though we
  // already null S.peerData/S.hostPc in closeAllConnections().
  S.bootstrapGeneration++;
  S.bootstrapState="IDLE";
  S.bootstrapHostHelloReady=false;
  S.bootstrapRoomKeyReady=false;
  S.bootstrapRosterReady=false;
  S.roster=null;
  S.pingSent.clear();

  // §ICE-DIAG: stop any live getStats() polling timer and clear the
  // diagnostic panel — a leftover interval would otherwise keep polling
  // a pc that closeAllConnections() is about to close anyway.
  stopBootstrapStatsPolling(S.bootstrapDiag);
  S.bootstrapDiag=null;
  renderBootstrapDiagnostics();

  closeAllConnections();
  status("bad","left room");
  setRole("not connected");
  setPath("offline");
  S.role="";
  modal.classList.remove("hide");
  msg("system","left the room","note");
  // §LEAVE-CLEANUP: refresh the Users panel against the now-empty
  // roster/mesh state instead of leaving the old participant list
  // on screen until something else happens to trigger a re-render.
  try{ renderUsers(); }catch{}
}
