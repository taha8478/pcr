/* wiring/connect-modal.js
   Event wiring: connect dialog (host / peer), copy buttons, QR buttons */

import { $, input, modal } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { inviteLink } from "../crypto/encoding-and-codes.js";
import { wireQrShowButton, wireQrScanButton } from "../qr/qr-ui.js";
import { buildBootstrapDiagnosticReport } from "../diagnostics/ice-diagnostics.js";
import { copyText } from "../ui/clipboard.js";
import { closeAllConnections } from "../network/mesh-registry.js";
import { makeHost, hostAcceptPeerOffer } from "../network/host.js";
import { peerCreateOffer, applyHostAnswer } from "../network/peer.js";

/* ---------------- wiring ---------------- */

$("hostBtn").onclick = makeHost;

$("guestBtn").onclick = () => {
  $("hostPanel").classList.add("hidden");
  $("guestPanel").classList.remove("hidden");
};

$("verifyHost").onclick = peerCreateOffer;
$("addPeer").onclick = hostAcceptPeerOffer;
$("applyHostAnswer").onclick = applyHostAnswer;

$("enterChat").onclick = () => {
  modal.classList.add("hide");
  input.focus();
};

// mirrors the host's "enter chat" above — a peer whose
// bootstrap connection is stuck or has failed had no way to dismiss the
// modal before this (guestClose reloads the page, discarding the whole
// attempt and its diagnostics). This just hides the modal so they can
// read the sidebar (Bootstrap Diagnostics, any error already logged);
// it does NOT fake a successful connection — sendPublic()/etc already
// show a friendly "not ready yet" message if they try to chat before
// bootstrapReady() is actually true, and the connection (or its
// eventual failure) keeps proceeding in the background regardless.
$("guestEnterChat").onclick = () => {
  modal.classList.add("hide");
  input.focus();
};

$("closeRoom").onclick = () => {
  S.closed = true;
  closeAllConnections();
  location.reload();
};

$("guestClose").onclick = () => {
  S.closed = true;
  closeAllConnections();
  location.reload();
};

$("copyHostLink").onclick = () => {
  copyText(inviteLink(), $("copyHostLink"), "copy invite link (peers just open it)");
};
$("copyHost").onclick = () => {
  copyText(S.hostCode, $("copyHost"), "copy invite code");
};

$("copyAnswer").onclick = () => {
  copyText($("answerCode").textContent, $("copyAnswer"), "copy reply code");
};

// builds the report fresh at click time (not cached) so it
// always reflects the very latest getStats() sample and event history.
$("copyBootstrapDiag").onclick = () => {
  copyText(buildBootstrapDiagnosticReport(), $("copyBootstrapDiag"), "copy diagnostics");
};

wireQrShowButton("showHostCodeQr", () => S.hostCode, "Invite code");
wireQrShowButton("showAnswerCodeQr", () => $("answerCode").textContent, "Reply code");
wireQrScanButton("scanHostIn", "hostIn");
wireQrScanButton("scanAnswerIn", "answerIn");
wireQrScanButton("scanHostAnswerIn", "hostAnswerIn");
