/* diagnostics/self-check.js
   IPv6 self-check (/net) and permissions report (/perms) */

import { view } from "../core/view-state.js";
import { sysBlock } from "../ui/status-bar.js";
import { qrScanSupported } from "../qr/qr-ui.js";
import { ICE_CAND_RE } from "../network/peer-connection.js";

/* IPv6 self-check: lists the IPv6 addresses this device would offer */
export async function netTest() {
  sysBlock(["checking this device's IPv6 addresses — up to 3 seconds…"]);
  const found = { global: [], ula: [], linklocal: [], mdns: 0, v4: 0 };
  await new Promise(resolve => {
    let pc = null,
      done = false;
    const fin = () => {
      if (done) return;
      done = true;
      try {
        pc && pc.close();
      } catch {}
      resolve();
    };
    try {
      pc = new RTCPeerConnection({ iceServers: [] });
      pc.createDataChannel("t");
      pc.onicecandidate = e => {
        if (!e.candidate) {
          fin();
          return;
        }
        const m = ICE_CAND_RE.exec(e.candidate.candidate || "");
        if (!m) return;
        const a = m[1].toLowerCase();
        if (/\.local$/.test(a)) found.mdns++;
        else if (!a.includes(":")) found.v4++;
        else if (/^fe80:/.test(a)) found.linklocal.push(a);
        else if (/^f[cd]/.test(a)) found.ula.push(a);
        else if (/^[23]/.test(a)) found.global.push(a);
      };
      pc.createOffer()
        .then(o => pc.setLocalDescription(o))
        .catch(fin);
      setTimeout(fin, 3000);
    } catch {
      fin();
    }
  });
  const lines = [];
  found.global.forEach(a => lines.push("✓ public IPv6: " + a));
  found.ula.forEach(a => lines.push("✓ private IPv6 (ULA, same network only): " + a));
  if (found.linklocal.length)
    lines.push("• link-local IPv6 (fe80::) found — it can't be used for connections");
  lines.push("──");
  if (found.global.length) lines.push("result: you can connect to anyone who also has a public IPv6 address");
  else if (found.ula.length)
    lines.push(
      "result: only a private IPv6 (ULA) — you can connect to devices on the same network, not across the internet"
    );
  else if (found.mdns)
    lines.push(
      "result: your address is hidden behind a .local name — allow microphone access (checkbox in the room dialog) and run /nettest again"
    );
  else
    lines.push(
      "result: no usable IPv6 address — turn IPv6 on in your router / ask your ISP; this app only works over IPv6"
    );
  lines.push("note: this only tests this device — the other person should run /nettest too");
  sysBlock(lines);
}

export async function permsReport(ask) {
  const state = async name => {
    try {
      return (await navigator.permissions.query({ name })).state;
    } catch {
      return "unknown";
    }
  };
  const rows = [];
  const hasMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const getOne = async (constraints, label) => {
    try {
      const st = await navigator.mediaDevices.getUserMedia(constraints);
      st.getTracks().forEach(t => t.stop());
      return "granted";
    } catch (e) {
      return e && e.name === "NotFoundError" ? "no " + label + " found" : "denied or unavailable";
    }
  };
  rows.push(
    "secure context: " +
      (window.isSecureContext
        ? "yes"
        : "NO — clipboard, microphone and camera need https, localhost, or the page opened as a local file")
  );
  rows.push(
    "chat window: " +
      (parent !== window ? "own floating window (permissions delegated by the host page)" : "standalone page")
  );
  rows.push(
    "clipboard copy: " +
      (navigator.clipboard && navigator.clipboard.writeText
        ? await state("clipboard-write")
        : "API unavailable — fallback copy is used")
  );
  rows.push(
    "clipboard read: " +
      (navigator.clipboard && navigator.clipboard.readText
        ? await state("clipboard-read")
        : "API unavailable (paste with Ctrl+V still works)")
  );
  if (hasMedia) {
    let mic = await state("microphone"),
      cam = await state("camera");
    if (ask) {
      if (mic !== "granted") mic = await getOne({ audio: true }, "microphone");
      if (cam !== "granted") cam = await getOne({ video: true }, "camera");
    }
    rows.push("microphone: " + mic);
    rows.push("camera: " + cam);
  } else {
    rows.push("microphone / camera: unavailable" + (window.isSecureContext ? "" : " (not a secure context)"));
  }
  rows.push(
    "QR scanning: " + (qrScanSupported() ? "supported" : "not supported in this browser (copy/paste works)")
  );
  rows.push("sound: " + (view.audioCtx ? view.audioCtx.state : "starts on first notification"));
  if (!ask) rows.push("type /perms ask to request microphone and camera access now");
  sysBlock(rows);
}
