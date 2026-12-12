/* startup/permissions-and-ipv6.js
   First-run permissions dialog + IPv6 self-check */

import { view } from "../core/view-state.js";
import { $ } from "../core/dom-refs.js";
import { loadFlag, saveFlag } from "../core/flags-and-ice-config.js";
import { msg } from "../ui/messages.js";
import { ICE_CAND_RE, ipv6IsGlobal } from "../network/peer-connection.js";

/* ---- first-run permissions + IPv6 self-check ---- */
const PERM_FLAG = "pcr_perms_asked";
async function checkIpv6() {
  if (!window.RTCPeerConnection) return "unsupported";
  return new Promise(resolve => {
    let pc = null,
      done = false,
      v6 = false,
      mdns = false;
    const fin = () => {
      if (done) return;
      done = true;
      try {
        pc && pc.close();
      } catch {}
      resolve(v6 ? "yes" : mdns ? "hidden" : "no");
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
        if (ipv6IsGlobal(m[1])) v6 = true;
        else if (/\.local$/i.test(m[1])) mdns = true;
      };
      pc.createOffer()
        .then(o => pc.setLocalDescription(o))
        .catch(fin);
      setTimeout(fin, 2500);
    } catch {
      resolve("unsupported");
    }
  });
}
async function refreshIpv6Status() {
  const el = $("ipv6Status");
  if (!el) return;
  el.textContent = "IPv6: checking…";
  const r = await checkIpv6();
  el.textContent =
    {
      yes: "IPv6: address found ✓ — you can connect with anyone who also has IPv6",
      no: "IPv6: no usable IPv6 address on this network ✗ — this app only works over IPv6. Turn IPv6 on in your router or ask your ISP",
      hidden:
        "IPv6: can't tell yet — your browser hides the address behind a .local name. Allow microphone access (checkbox below) and reopen this dialog",
      unsupported: "IPv6: this browser can't check (WebRTC unavailable)",
    }[r] || "";
}
async function requestFirstRunPermissions(setStatus) {
  const rows = [];
  const grab = async c => {
    try {
      const st = await navigator.mediaDevices.getUserMedia(c);
      st.getTracks().forEach(t => t.stop());
      return "granted";
    } catch (e) {
      return e && e.name === "NotFoundError" ? "no device" : "denied";
    }
  };
  let mic = "unavailable";
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    setStatus("microphone…");
    mic = await grab({ audio: true });
    setStatus("camera…");
    const cam = await grab({ video: true });
    rows.push("microphone: " + mic, "camera: " + cam);
  } else {
    rows.push(
      "microphone / camera: unavailable" +
        (window.isSecureContext ? "" : " (open the page over https or as a local file)")
    );
  }
  try {
    if (navigator.clipboard && navigator.clipboard.readText && navigator.permissions) {
      const st = await navigator.permissions.query({ name: "clipboard-read" });
      if (st.state === "prompt") {
        setStatus("clipboard…");
        try {
          await navigator.clipboard.readText();
        } catch {}
      }
    }
  } catch {
    /* browsers without a clipboard-read permission (Safari/Firefox) paste manually */
  }
  try {
    view.audioCtx = view.audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (view.audioCtx.state === "suspended") await view.audioCtx.resume();
  } catch {}
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch {}
  if (mic === "granted") {
    $("revealIp").checked = true;
    saveFlag("pcr_reveal_ip", true);
  }
  return rows;
}
(function initPermGate() {
  const gate = $("permGate");
  if (!gate) return;
  if (loadFlag(PERM_FLAG)) {
    refreshIpv6Status();
    return;
  }
  gate.classList.remove("hide");
  const st = t => {
    $("permGateStatus").textContent = t;
  };
  const close = () => {
    saveFlag(PERM_FLAG, true);
    gate.classList.add("hide");
  };
  $("permAllow").addEventListener("click", async () => {
    $("permAllow").disabled = true;
    $("permSkip").disabled = true;
    let rows = [];
    try {
      rows = await requestFirstRunPermissions(st);
    } catch {}
    close();
    if (rows.length) msg("system", "permissions — " + rows.join(" · ") + " (type /perms to review)", "note");
    refreshIpv6Status();
  });
  $("permSkip").addEventListener("click", () => {
    close();
    refreshIpv6Status();
  });
})();
