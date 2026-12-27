/* diagnostics/ice-diagnostics.js
   ICE / bootstrap diagnostics: candidate stats, reports, the connect-modal diagnostics panel */

import { $ } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { esc } from "../core/utils.js";
import { bootstrapLog } from "../network/bootstrap-state.js";

// ============================================================
// Host<->Peer bootstrap ICE/candidate diagnostics.
//
// Scope: the ONE primary manual-signaling Host<->Peer connection
// (newPC()) only — mesh peer<->peer links (newMeshPC()) already have
// their own separate, lightweight per-peer status via S.mesh/
// meshSetState() and are deliberately left untouched here.
//
// Everything below is read-only introspection (getStats(), the
// candidate fields already on RTCIceCandidate, and the SDP text this
// app already exchanges manually) — nothing here changes signaling
// behavior, ICE trickling, or the SDP itself. All parsing is
// defensive: a missing/renamed field on some browser must show
// "unavailable" rather than throw.
// ============================================================

function describeIceCandidateEvent(c) {
  if (!c)
    return { type: "unavailable", protocol: "unavailable", address: "unavailable", port: "unavailable" };
  try {
    return {
      type: c.type || "unavailable",
      protocol: c.protocol || "unavailable",
      address: c.address || c.ip || "unavailable",
      port: c.port != null ? c.port : "unavailable",
    };
  } catch {
    return { type: "unavailable", protocol: "unavailable", address: "unavailable", port: "unavailable" };
  }
}

// Same shape as describeIceCandidateEvent() above but for a getStats()
// candidate report, whose field is called candidateType, not type.
function describeCandidateStat(r) {
  if (!r)
    return { type: "unavailable", protocol: "unavailable", address: "unavailable", port: "unavailable" };
  try {
    return {
      type: r.candidateType || "unavailable",
      protocol: r.protocol || "unavailable",
      address: r.address || r.ip || "unavailable",
      port: r.port != null ? r.port : "unavailable",
    };
  } catch {
    return { type: "unavailable", protocol: "unavailable", address: "unavailable", port: "unavailable" };
  }
}

function candidateSummaryText(c) {
  if (!c) return "unavailable";
  try {
    return `${c.type}/${c.protocol} ${c.address}:${c.port}`;
  } catch {
    return "unavailable";
  }
}

function formatCandidateCounts(counts) {
  if (!counts) return "unavailable";
  const order = ["host", "srflx", "relay", "prflx", "other"];
  return order.map(k => `${k}=${counts[k] || 0}`).join(" ");
}

// Non-trickle ICE (this app always waits for gathering to finish and
// exchanges the complete SDP — see waitForIce()), so "remote candidates"
// arrive all at once, embedded in the SDP applied via
// setRemoteDescription(), rather than as a discrete event stream. This
// gives an immediate candidate-type breakdown of what the OTHER side
// actually gathered, without waiting on getStats() to lazily populate
// remote-candidate stats.
function summarizeSdpCandidates(sdp) {
  const counts = { host: 0, srflx: 0, relay: 0, prflx: 0, other: 0 };
  let total = 0;
  try {
    const re = /^a=candidate:\S+ \d+ (\S+) \d+ (\S+) (\d+) typ (\S+)/gm;
    let m;
    while ((m = re.exec(String(sdp || "")))) {
      total++;
      const typ = m[4];
      counts[["host", "srflx", "relay", "prflx"].includes(typ) ? typ : "other"]++;
    }
  } catch {
    return { total: 0, counts, error: true };
  }
  return { total, counts };
}

// Defensive getStats() read: candidate type counts (local + remote) plus
// the currently selected/nominated candidate pair, where the browser
// exposes one. Every field access is guarded — an unsupported/renamed
// stat on some browser must degrade to "unavailable", never throw.
export async function getBootstrapIceStats(pc) {
  const result = {
    localCandidates: { host: 0, srflx: 0, relay: 0, prflx: 0, other: 0 },
    remoteCandidates: { host: 0, srflx: 0, relay: 0, prflx: 0, other: 0 },
    selectedPair: null,
    pairs: [],
    error: null,
  };
  if (!pc) {
    result.error = "no connection";
    return result;
  }
  try {
    const stats = await pc.getStats();
    const byId = new Map();
    stats.forEach(r => byId.set(r.id, r));

    stats.forEach(r => {
      if (r.type === "local-candidate") {
        const t = ["host", "srflx", "relay", "prflx"].includes(r.candidateType) ? r.candidateType : "other";
        result.localCandidates[t]++;
      } else if (r.type === "remote-candidate") {
        const t = ["host", "srflx", "relay", "prflx"].includes(r.candidateType) ? r.candidateType : "other";
        result.remoteCandidates[t]++;
      }
    });

    // Per-pair STUN check counters: shows whether packets leave and whether any arrive.
    const num = v => (typeof v === "number" ? v : "n/a");
    stats.forEach(r => {
      if (r.type !== "candidate-pair") return;
      const local = byId.get(r.localCandidateId);
      const remote = byId.get(r.remoteCandidateId);
      result.pairs.push({
        state: r.state || "unavailable",
        local: candidateSummaryText(local ? describeCandidateStat(local) : null),
        remote: candidateSummaryText(remote ? describeCandidateStat(remote) : null),
        requestsSent: num(r.requestsSent),
        responsesReceived: num(r.responsesReceived),
        requestsReceived: num(r.requestsReceived),
        responsesSent: num(r.responsesSent),
      });
    });

    // The "selected" candidate pair is exposed a couple of different
    // ways depending on browser/spec version — try the modern
    // candidate-pair.selected/nominated flag first, then fall back to
    // transport.selectedCandidatePairId (older Chrome).
    let pairReport = null;
    stats.forEach(r => {
      if (r.type === "candidate-pair" && (r.selected === true || r.nominated === true)) {
        if (!pairReport || (r.nominated && !pairReport.nominated)) pairReport = r;
      }
    });
    if (!pairReport) {
      stats.forEach(r => {
        if (r.type === "transport" && r.selectedCandidatePairId) {
          const p = byId.get(r.selectedCandidatePairId);
          if (p) pairReport = p;
        }
      });
    }
    if (pairReport) {
      const local = byId.get(pairReport.localCandidateId);
      const remote = byId.get(pairReport.remoteCandidateId);
      result.selectedPair = {
        state: pairReport.state || "unavailable",
        local: candidateSummaryText(local ? describeCandidateStat(local) : null),
        remote: candidateSummaryText(remote ? describeCandidateStat(remote) : null),
      };
    }
  } catch (e) {
    result.error = String(e?.message || e || "getStats failed");
  }
  return result;
}

// Creates a fresh diagnostic record for a just-created bootstrap pc and
// wires the candidate-discovery listener onto it. Called from newPC()
// itself when the caller supplies diagnostic metadata (role/pid/nick) —
// mesh connections never pass this, so they're unaffected.
export function initBootstrapDiag(pc, meta) {
  const diag = {
    role: meta?.role || S.role || "unknown",
    pid: meta?.pid || "",
    nick: meta?.nick || "",
    generation: meta?.generation,
    pc,
    dc: null,
    dcState: "none",
    createdAt: Date.now(),
    localCandidates: [],
    gatheringComplete: false,
    remoteSummary: null,
    lastStats: null,
    statsTimer: null,
  };
  S.bootstrapDiag = diag;

  pc.addEventListener("icecandidate", e => {
    if (S.bootstrapDiag !== diag) return; // stale attempt — a newer one has already replaced this
    if (e.candidate) {
      const c = describeIceCandidateEvent(e.candidate);
      diag.localCandidates.push(c);
      bootstrapLog("ice-local-candidate", {
        role: diag.role,
        pid: diag.pid,
        type: c.type,
        protocol: c.protocol,
      });
    } else {
      diag.gatheringComplete = true;
      bootstrapLog("ice-local-gathering-done", {
        role: diag.role,
        pid: diag.pid,
        count: diag.localCandidates.length,
        ipv6: diag.localCandidates.filter(c => String(c.address).includes(":")).length,
        mdns: diag.localCandidates.filter(c => String(c.address).endsWith(".local")).length,
      });
    }
    renderBootstrapDiagnostics();
  });

  pc.addEventListener("signalingstatechange", () => {
    if (S.bootstrapDiag !== diag) return;
    bootstrapLog("signaling-state", { role: diag.role, pid: diag.pid, signalingState: pc.signalingState });
    renderBootstrapDiagnostics();
  });

  startBootstrapStatsPolling(diag);
  renderBootstrapDiagnostics();
  return diag;
}

// Call right after setRemoteDescription() with the SDP that was just
// applied — parses its embedded candidates (see summarizeSdpCandidates)
// so "what did the other side actually gather" is visible immediately,
// rather than waiting on getStats() remote-candidate stats to populate.
export function noteBootstrapRemoteSdp(diag, sdp) {
  if (!diag || S.bootstrapDiag !== diag) return;
  const summary = summarizeSdpCandidates(sdp);
  diag.remoteSummary = summary;
  bootstrapLog("remote-sdp-candidates", {
    role: diag.role,
    pid: diag.pid,
    total: summary.total,
    host: summary.counts.host,
    srflx: summary.counts.srflx,
    relay: summary.counts.relay,
  });
  renderBootstrapDiagnostics();
}

// Called from the bootstrap DataChannel's own onopen/onclose handlers so
// the diagnostic panel reflects real DataChannel state, not just ICE.
//
// §ICE-DIAG fix: take one LAST getStats() sample before stopping the
// poller on "open" — otherwise the poller can stop itself (either here
// or via its own in-flight tick noticing dcState==="open") right at the
// moment a candidate pair actually gets selected, permanently leaving
// the panel reporting "no pair selected" on an otherwise-successful,
// fully-connected link.
export async function noteBootstrapDcState(diag, dc, state) {
  if (!diag || S.bootstrapDiag !== diag) return;
  diag.dc = dc;
  diag.dcState = state;
  bootstrapLog("datachannel-state", { role: diag.role, pid: diag.pid, state });
  if (state === "open") {
    stopBootstrapStatsPolling(diag);
    const stats = await getBootstrapIceStats(diag.pc);
    if (S.bootstrapDiag !== diag) return; // superseded while this last getStats() call was in flight
    diag.lastStats = stats;
  }
  renderBootstrapDiagnostics();
}

// §ICE-DIAG requirement: poll getStats() while ICE is checking/connected,
// stop once closed/failed or the DataChannel is open, and always clean
// the timer up — never leave an interval running past its usefulness.
function startBootstrapStatsPolling(diag) {
  stopBootstrapStatsPolling(diag);
  diag.statsTimer = setInterval(async () => {
    if (S.bootstrapDiag !== diag || !diag.pc) {
      stopBootstrapStatsPolling(diag);
      return;
    }
    const ice = diag.pc.iceConnectionState;
    if (ice === "closed" || diag.dcState === "open") {
      stopBootstrapStatsPolling(diag);
      return;
    }
    const stats = await getBootstrapIceStats(diag.pc);
    if (S.bootstrapDiag !== diag) return; // superseded while the async getStats() call was in flight
    // some browsers drop the pairs once ICE fails — keep the last non-empty list
    if (!stats.pairs.length && diag.lastStats?.pairs?.length) stats.pairs = diag.lastStats.pairs;
    diag.lastStats = stats;
    if (ice === "failed") stopBootstrapStatsPolling(diag); // one final sample taken above
    renderBootstrapDiagnostics();
  }, 1500);
}

export function stopBootstrapStatsPolling(diag) {
  if (diag?.statsTimer) {
    clearInterval(diag.statsTimer);
    diag.statsTimer = null;
  }
}

function candidateCountsFromList(list) {
  const counts = { host: 0, srflx: 0, relay: 0, prflx: 0, other: 0 };
  for (const c of list || []) {
    const t = ["host", "srflx", "relay", "prflx"].includes(c.type) ? c.type : "other";
    counts[t]++;
  }
  return counts;
}

// Shared text builder used both for the in-chat ICE-failure summary
// (requirement: explicit diagnostic block) and the "copy diagnostics"
// button — one format, two call sites, so they never drift apart.
// Only role/pid/nick/state/candidate-type/protocol/address/port
// metadata is ever included — never room passwords, proofs, private
// keys, encryption keys, or message/file content.
export function buildBootstrapDiagnosticReport() {
  const diag = S.bootstrapDiag;
  const lines = [];
  if (!diag) {
    lines.push("BOOTSTRAP DIAGNOSTICS", "no bootstrap attempt yet this session");
    return lines.join("\n");
  }
  const pc = diag.pc;
  const localCounts = candidateCountsFromList(diag.localCandidates);
  lines.push("BOOTSTRAP DIAGNOSTICS");
  lines.push(
    `role=${diag.role}${diag.pid ? ` pid=${diag.pid}` : ""}${diag.nick ? ` nick=${diag.nick}` : ""}${diag.generation != null ? ` generation=${diag.generation}` : ""}`
  );
  lines.push(`iceConnectionState=${pc?.iceConnectionState ?? "unavailable"}`);
  lines.push(`connectionState=${pc?.connectionState ?? "unavailable"}`);
  lines.push(`signalingState=${pc?.signalingState ?? "unavailable"}`);
  lines.push(`iceGatheringState=${pc?.iceGatheringState ?? "unavailable"}`);
  lines.push(`dataChannel=${diag.dcState}`);
  lines.push(
    `local candidates (${diag.localCandidates.length}, gathering ${diag.gatheringComplete ? "complete" : "in progress"}): ${formatCandidateCounts(localCounts)}`
  );
  lines.push(
    `IPv6 candidates: ${diag.localCandidates.filter(c => String(c.address).includes(":")).length}, hidden .local (mDNS) candidates: ${diag.localCandidates.filter(c => String(c.address).endsWith(".local")).length}`
  );
  if (diag.remoteSummary) {
    lines.push(
      `remote SDP candidates (${diag.remoteSummary.total}): ${formatCandidateCounts(diag.remoteSummary.counts)}`
    );
  } else {
    lines.push("remote SDP candidates: not yet applied");
  }
  if (diag.lastStats) {
    if (diag.lastStats.error) {
      lines.push(`getStats(): unavailable (${diag.lastStats.error})`);
    } else {
      lines.push(`getStats() local candidates: ${formatCandidateCounts(diag.lastStats.localCandidates)}`);
      lines.push(`getStats() remote candidates: ${formatCandidateCounts(diag.lastStats.remoteCandidates)}`);
      if (diag.lastStats.selectedPair) {
        lines.push(`selected candidate pair: state=${diag.lastStats.selectedPair.state}`);
        lines.push(`  local:  ${diag.lastStats.selectedPair.local}`);
        lines.push(`  remote: ${diag.lastStats.selectedPair.remote}`);
      } else {
        lines.push("selected candidate pair: none");
      }
      const pairs = diag.lastStats.pairs || [];
      lines.push(`candidate pairs (${pairs.length}):`);
      for (const p of pairs) {
        lines.push(`  [${p.state}] ${p.local} -> ${p.remote}`);
        lines.push(
          `    requestsSent=${p.requestsSent} responsesReceived=${p.responsesReceived} requestsReceived=${p.requestsReceived} responsesSent=${p.responsesSent}`
        );
      }
    }
  } else {
    lines.push("getStats(): no sample yet");
  }
  lines.push("", "recent event history:");
  for (const e of S.bootstrapLog.slice(-25)) {
    const ts = new Date(e.t).toLocaleTimeString();
    const rest = Object.keys(e)
      .filter(k => k !== "t" && k !== "stage")
      .map(k => `${k}=${e[k]}`)
      .join(" ");
    lines.push(`[${ts}] ${e.stage}${rest ? " — " + rest : ""}`);
  }
  return lines.join("\n");
}

// Visible status line inside the still-open connect modal — the modal
// only hides once the DataChannel actually opens (dc.onopen), so if ICE
// never succeeds, any msg() sent to the (hidden-behind-the-modal) chat
// log is easy to miss entirely, which is exactly what produces the
// "nothing seems to happen" symptom this diagnostic pass exists to fix.
// This mirrors that same information directly in the modal itself.
export function setModalBootstrapStatus(text, kind) {
  const id = S.role === "host" ? "hostBootstrapStatus" : "guestBootstrapStatus";
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.style.color = kind === "err" ? "var(--r)" : kind === "ok" ? "var(--g)" : "";
}

export function renderBootstrapDiagnostics() {
  const body = $("bootstrapDiagBody");
  if (!body) return;
  const diag = S.bootstrapDiag;
  if (!diag) {
    body.innerHTML = `<div class="diagline">no bootstrap attempt yet this session</div>`;
    return;
  }
  const pc = diag.pc;
  const localCounts = candidateCountsFromList(diag.localCandidates);
  const rows = [
    `<b>role</b> ${esc(diag.role)}${diag.pid ? ` · pid ${esc(diag.pid)}` : ""}`,
    `<b>ICE</b> ${esc(pc?.iceConnectionState ?? "unavailable")} · <b>conn</b> ${esc(pc?.connectionState ?? "unavailable")}`,
    `<b>signaling</b> ${esc(pc?.signalingState ?? "unavailable")} · <b>gathering</b> ${esc(pc?.iceGatheringState ?? "unavailable")}`,
    `<b>dataChannel</b> ${esc(diag.dcState)}`,
    `<b>local</b> ${esc(formatCandidateCounts(localCounts))}`,
    diag.remoteSummary
      ? `<b>remote</b> ${esc(formatCandidateCounts(diag.remoteSummary.counts))}`
      : `<b>remote</b> not yet applied`,
  ];
  if (diag.lastStats) {
    if (diag.lastStats.selectedPair) {
      rows.push(`<b>pair</b> ${esc(diag.lastStats.selectedPair.state)}`);
      rows.push(`  local: ${esc(diag.lastStats.selectedPair.local)}`);
      rows.push(`  remote: ${esc(diag.lastStats.selectedPair.remote)}`);
    } else if (diag.lastStats.error) {
      rows.push(`<b>pair</b> stats unavailable`);
    } else {
      rows.push(`<b>pair</b> none selected yet`);
    }
  }
  body.innerHTML = rows.map(r => `<div class="diagline">${r}</div>`).join("");
}
