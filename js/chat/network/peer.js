/* network/peer.js
   Peer flow: create the reply code, apply the host answer */

import { $, modal } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { status } from "../ui/status-bar.js";
import { bootstrapLog, setRole, setPath } from "./bootstrap-state.js";
import { packCode, codeFromInput, unpackCode } from "../crypto/encoding-and-codes.js";
import {
  SIGNALING_VERSION,
  formatFingerprint,
  authTranscript,
  hostAnswerTranscript,
  verifyWithPublicKey,
  checkKnownHost,
  trustHost,
  verifyHostCode,
} from "../crypto/host-identity.js";
import { generateEcdhKeyPair, exportEcdhPublicKeyB64 } from "../crypto/e2ee.js";
import { rid, validNick, normalizePassword, makeProof } from "../crypto/auth-proof.js";
import { desc } from "./ipv6-filter.js";
import {
  noteBootstrapRemoteSdp,
  noteBootstrapDcState,
  setModalBootstrapStatus,
} from "../diagnostics/ice-diagnostics.js";
import { newPC, noteIpv6Status, waitForIce } from "./peer-connection.js";
import { peerMessage } from "./peer-messages.js";
import { diagLan } from "../diagnostics/lan-diagnosis.js";
import { hbAfterLoss } from "./heartbeat.js";

/* ---------------- peer flow ---------------- */

export async function peerCreateOffer() {
  let stage = "start";
  try {
    stage = "nick";
    const n = $("nick").value.trim();
    if (!validNick(n)) throw Error("nick");

    stage = "parse-host-code";
    const room = await unpackCode($("hostIn").value);
    if (room.kind !== "room" || !room.room || !room.salt || !room.challenge) throw Error("room");
    if (typeof room.v === "number" && room.v !== SIGNALING_VERSION) throw Error("version");

    stage = "password";
    const password = normalizePassword($("guestPassword").value);
    if (room.protected && !password) throw Error("password");

    // verify the invite code is self-consistent (signature really matches
    // its own declared identity) before trusting anything else in it
    stage = "verify-host-code";
    bootstrapLog("stage", { role: "peer", stage: "host-code-parsed" });
    const identCheck = await verifyHostCode(room);
    if (!identCheck.ok) {
      bootstrapLog("host-code-rejected", { role: "peer", reason: identCheck.reason });
      msg("system", `Invite code rejected: ${identCheck.reason}`, "err");
      return;
    }
    bootstrapLog("stage", { role: "peer", stage: "host-identity-verified" });

    // trust-on-first-use: warn loudly (and require explicit confirmation)
    // if this Host's nickname was previously seen with a *different*
    // identity — that's exactly the signal of a changed or impersonated host
    const known = checkKnownHost(room.nick, identCheck.fingerprint);
    if (known.status === "mismatch") {
      const proceed = confirm(
        "⚠ WARNING\n\n" +
          `The host identity for "${room.nick}" has changed since you last connected.\n\n` +
          `Previously trusted fingerprint:\n${formatFingerprint(known.previousFp)}\n\n` +
          `New fingerprint presented now:\n${formatFingerprint(identCheck.fingerprint)}\n\n` +
          "This may mean you're connecting to a different host, or the real host's identity changed for a legitimate reason. " +
          "Only continue if you can verify the new fingerprint with the host through another channel.\n\n" +
          "Continue anyway and trust this new identity?"
      );
      if (!proceed) {
        msg(
          "system",
          "join cancelled — the host identity did not match your trusted record for this nickname",
          "err"
        );
        return;
      }
      trustHost(room.nick, identCheck.fingerprint);
      msg("system", "new host identity trusted for this nickname — continuing", "note");
    } else if (known.status === "new") {
      trustHost(room.nick, identCheck.fingerprint);
      msg(
        "system",
        `host identity verified for the first time — fingerprint ${formatFingerprint(identCheck.fingerprint)} (remembered for future connections to "${room.nick}")`,
        "note"
      );
    } else {
      msg("system", "host identity matches your trusted record ✓", "sys");
    }

    S.nick = n;
    S.bioSelf = $("bio").value.trim().slice(0, 120);
    S.role = "peer";
    S.id = rid();
    S.room = room.room;
    S.roomPassword = password;
    S.authSalt = room.salt;
    S.authChallenge = room.challenge;
    S.hostCode = codeFromInput($("hostIn").value);
    S.roster = null;
    S.topic = "";
    S.banned.clear();
    S.awaySelf = false;
    S.awayMsgSelf = "";
    S.kicked = false;
    S.pinnedHostPublicKey = identCheck.pubKey;
    S.pinnedHostFp = identCheck.fingerprint;
    S.remoteEcdhKeys.clear();
    S.roomKey = null;
    bootstrapLog("stage", { role: "peer", stage: "peer-id-generated", pid: S.id });

    stage = "ecdh-keypair";
    try {
      S.roomEcdhKeyPair = await generateEcdhKeyPair();
    } catch {
      S.roomEcdhKeyPair = null;
      msg(
        "system",
        "could not set up end-to-end encryption for this session — chat will be disabled until this is resolved",
        "err"
      );
    }

    setRole("PEER");
    setPath("creating your reply code");

    // if a previous join attempt got partway through
    // (offer created, then the user pasted a different/corrected Host
    // Code and retried) its RTCPeerConnection must not be left dangling
    // — close it out before this fresh attempt creates its own.
    if (S.hostPc) {
      try {
        S.peerData?.close();
      } catch {}
      try {
        S.hostPc.close();
      } catch {}
      S.hostPc = null;
      S.peerData = null;
      bootstrapLog("stage", { role: "peer", stage: "stale-bootstrap-attempt-closed" });
    }

    // bump the bootstrap generation for this attempt —
    // every callback below captures it and checks it (plus S.peerData===dc)
    // before touching any shared state, so a stale earlier attempt's
    // callbacks can never clobber this one.
    const generation = ++S.bootstrapGeneration;
    S.bootstrapState = "CONNECTING";
    S.bootstrapHostHelloReady = false;
    S.bootstrapRoomKeyReady = false;
    S.bootstrapRosterReady = false;

    stage = "create-peerconnection";
    const pc = newPC({ role: "peer", pid: S.id, nick: S.nick, generation });
    S.hostPc = pc;

    stage = "create-datachannel";
    const dc = pc.createDataChannel("chat", { ordered: true });
    S.peerData = dc;
    bootstrapLog("stage", { role: "peer", stage: "peerconnection-and-datachannel-created", generation });

    // a stale DataChannel from a superseded attempt must
    // never be able to make the app look connected — only the DataChannel
    // that is still S.peerData, from the still-current generation, may.
    dc.onopen = async () => {
      if (generation !== S.bootstrapGeneration || S.peerData !== dc) {
        bootstrapLog("bootstrap-stale-event-ignored", {
          role: "peer",
          event: "onopen",
          generation,
          currentGeneration: S.bootstrapGeneration,
        });
        try {
          dc.close();
        } catch {}
        return;
      }
      S.bootstrapState = "OPEN";
      bootstrapLog("bootstrap-open", { role: "peer", generation });
      noteBootstrapDcState(S.bootstrapDiag && S.bootstrapDiag.pc === pc ? S.bootstrapDiag : null, dc, "open");
      setPath("direct WebRTC path");
      modal.classList.add("hide");
      msg("system", "connected to private chat room — initializing…", "sys");
      const ecdhPub = S.roomEcdhKeyPair
        ? await exportEcdhPublicKeyB64(S.roomEcdhKeyPair.publicKey).catch(() => "")
        : "";
      dc.send(JSON.stringify({ type: "hello", nick: S.nick, id: S.id, bio: S.bioSelf || "", ecdhPub }));
    };

    // a stale/obsolete bootstrap connection must not be
    // able to deliver Host control-plane packets into the current session.
    dc.onmessage = e => {
      if (generation !== S.bootstrapGeneration || S.peerData !== dc) {
        bootstrapLog("bootstrap-stale-event-ignored", {
          role: "peer",
          event: "onmessage",
          generation,
          currentGeneration: S.bootstrapGeneration,
        });
        return;
      }
      peerMessage(e.data);
    };

    // only clear S.peerData / change connection status
    // if this callback belongs to the DataChannel that is STILL the
    // active one. An old DC from a superseded attempt closing later must
    // never destroy a newer, already-working connection (§6 — never set
    // S.peerData/S.hostPc to null, never show "host disconnected", from
    // a stale callback; just ignore it).
    dc.onclose = () => {
      if (generation !== S.bootstrapGeneration || S.peerData !== dc) {
        bootstrapLog("bootstrap-stale-event-ignored", {
          role: "peer",
          event: "onclose",
          generation,
          currentGeneration: S.bootstrapGeneration,
        });
        return;
      }
      S.peerData = null;
      S.bootstrapState = "CLOSED";
      bootstrapLog("bootstrap-closed", { role: "peer", generation, kicked: S.kicked });
      noteBootstrapDcState(
        S.bootstrapDiag && S.bootstrapDiag.pc === pc ? S.bootstrapDiag : null,
        dc,
        "closed"
      );
      if (!S.closed) {
        if (S.kicked) {
          status("bad", "removed from room");
        } else {
          status("bad", "host disconnected");
          setPath("connection closed");
          msg(
            "system",
            "host disconnected — reopen the room and create a fresh reply code if needed",
            "note"
          );
          try {
            hbAfterLoss();
          } catch {}
        }
      }
    };

    // same stale-generation guard for errors.
    dc.onerror = ev => {
      if (generation !== S.bootstrapGeneration || S.peerData !== dc) return;
      bootstrapLog("bootstrap-datachannel-error", {
        role: "peer",
        generation,
        message: ev?.error?.message || ev?.message,
      });
    };

    stage = "create-offer";
    const offer = await pc.createOffer();
    stage = "set-local-description";
    await pc.setLocalDescription(offer);
    bootstrapLog("stage", { role: "peer", stage: "local-description-set" });
    stage = "ice-gathering";
    await waitForIce(pc);
    noteIpv6Status(pc);
    diagLan(pc);
    bootstrapLog("stage", {
      role: "peer",
      stage: "ice-gathering-done",
      iceGatheringState: pc.iceGatheringState,
    });

    stage = "build-proof";
    const authMessage = authTranscript(room.room, S.id, S.nick, room.challenge, identCheck.fingerprint);
    const proof = room.protected ? await makeProof(password, room.salt, authMessage) : "";

    stage = "build-offer-code";
    const code = await packCode({
      v: SIGNALING_VERSION,
      kind: "peer-offer",
      room: room.room,
      pid: S.id,
      nick: S.nick,
      proof,
      desc: desc(pc.localDescription),
    });

    $("answerCode").textContent = code;
    $("copyAnswer").textContent = "copy reply code";
    $("guestAnswerPanel").classList.remove("hidden");
    S.bootstrapState = "WAITING_HOST_ANSWER";
    status("wait", "waiting for confirmation code");
    setPath("reply code ready — waiting for host");
    bootstrapLog("stage", { role: "peer", stage: "peer-offer-ready", generation });
    msg("system", "Invite code accepted. Send the reply code to the Host.", "sys");
  } catch (e) {
    bootstrapLog("bootstrap-fail", { role: "peer", stage, name: e?.name, message: e?.message });
    if (S.role === "peer" && S.bootstrapState !== "READY") S.bootstrapState = "FAILED";
    const reason =
      e?.message === "password"
        ? "this room requires a password"
        : e?.message === "version"
          ? "invalid invite code: protocol version mismatch — both sides should use the same version of this app"
          : e?.message === "room" || e?.message === "nick" || stage === "parse-host-code"
            ? "invalid invite code — paste the complete room invitation"
            : `join failed at "${stage}"${e?.message ? `: ${e.name || "Error"} — ${e.message}` : ""}`;
    msg("system", reason, "err");
  }
}

export async function applyHostAnswer() {
  let stage = "parse";
  try {
    if (S.hostPc && S.hostPc.remoteDescription && S.hostPc.signalingState === "stable") {
      const cs = S.hostPc.connectionState,
        bad = cs === "failed" || cs === "closed" || cs === "disconnected";
      const m = bad
        ? `the connection ${cs} — start over: press "create my reply code" again, send the NEW reply code to the host and apply the new confirmation code right away`
        : `the confirmation code was already applied (connection: ${cs}) — wait for it, no need to press again`;
      setModalBootstrapStatus(m, bad ? "err" : "");
      msg("system", m, bad ? "err" : "sys");
      return;
    }
    const a = await unpackCode($("hostAnswerIn").value);
    if (a.kind !== "host-answer" || a.room !== S.room || a.pid !== S.id || !S.hostPc || !a.desc)
      throw Error("shape");
    if (typeof a.v === "number" && a.v !== SIGNALING_VERSION) throw Error("version");

    // this is the whole point of pinning the host identity: confirm the
    // answer we're about to accept was actually signed by the same host
    // key we verified back at the invite code step, not silently swapped
    // for someone else's answer during manual transfer
    stage = "verify-signature";
    setModalBootstrapStatus("Confirmation code parsed — verifying signature…", "");
    if (!S.pinnedHostPublicKey) throw Error("noidentity");
    const transcript = hostAnswerTranscript(a.room, a.pid, a.nick, a.desc?.sdp || "", S.pinnedHostFp);
    const sigOk = a.sig ? await verifyWithPublicKey(S.pinnedHostPublicKey, transcript, a.sig) : false;
    if (!sigOk) throw Error("sig");
    bootstrapLog("stage", { role: "peer", stage: "host-answer-signature-verified" });
    setModalBootstrapStatus("Signature verified — applying remote description…", "");

    stage = "apply-remote-description";
    await S.hostPc.setRemoteDescription(a.desc);
    bootstrapLog("stage", { role: "peer", stage: "remote-description-applied" });
    noteBootstrapRemoteSdp(
      S.bootstrapDiag && S.bootstrapDiag.pc === S.hostPc ? S.bootstrapDiag : null,
      a.desc?.sdp
    );
    if (S.bootstrapState === "WAITING_HOST_ANSWER") S.bootstrapState = "CONNECTING";
    status("wait", "establishing direct connection to host");
    setPath("checking direct network path…");
    setModalBootstrapStatus(
      "Confirmation code accepted. Signature verified. Remote description applied — checking ICE connectivity…",
      ""
    );
    msg("system", "Confirmation code accepted — signature verified — connecting…", "sys");
  } catch (e) {
    bootstrapLog("bootstrap-fail", { role: "peer", stage, name: e?.name, message: e?.message });
    const reason =
      e?.message === "version"
        ? "invalid confirmation code: protocol version mismatch"
        : e?.message === "sig"
          ? "invalid confirmation code: signature doesn't match the pinned host identity — this may not be from the real host"
          : e?.message === "noidentity"
            ? "no pinned host identity for this session — start the join flow again from the invite code"
            : e?.message === "shape"
              ? "invalid confirmation code — make sure it belongs to this peer"
              : `couldn't apply the confirmation code (step "${stage}": ${e?.name || "Error"} — ${e?.message || "unknown"}) — ask the host for a fresh confirmation code and try again`;
    setModalBootstrapStatus(reason, "err");
    msg("system", reason, "err");
  }
}
