/* qr/qr-ui.js
   QR display and camera scanning UI */

import { $ } from "../core/dom-refs.js";
import { msg } from "../ui/messages.js";
import { QR } from "./qr-encoder.js";

/* ---------------- QR display / scan UI ---------------- */

const QR_MAX_RENDER_MODULE_PX = 320; // cap the canvas so huge (v30+) codes don't produce an unwieldy image

function renderQrToCanvas(text, canvas) {
  const result = QR.encode(text);
  if (!result) return false;
  const { size, matrix } = result;
  const quietZone = 4;
  const totalModules = size + quietZone * 2;
  const moduleScale = Math.max(2, Math.floor(QR_MAX_RENDER_MODULE_PX / totalModules));
  const px = totalModules * moduleScale;

  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = "#000";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        ctx.fillRect((c + quietZone) * moduleScale, (r + quietZone) * moduleScale, moduleScale, moduleScale);
      }
    }
  }
  return true;
}

export function showQrFor(text, title) {
  const body = $("qrShowBody");
  body.innerHTML = "";
  $("qrShowTitle").textContent = title || "QR code";
  const canvas = document.createElement("canvas");
  const ok = renderQrToCanvas(text, canvas);
  if (ok) {
    body.appendChild(canvas);
  } else {
    const p = document.createElement("p");
    p.className = "qrmsg";
    p.textContent = "this code is too large to fit in a QR code — please use copy/paste instead.";
    body.appendChild(p);
  }
  $("qrShowOverlay").classList.remove("hidden");
}

$("qrShowClose").onclick = () => $("qrShowOverlay").classList.add("hidden");

export function wireQrShowButton(btnId, getText, title) {
  const btn = $(btnId);
  if (!btn) return;
  btn.onclick = () => {
    const text = getText();
    if (!text) {
      msg("system", "nothing to show yet", "err");
      return;
    }
    showQrFor(text, title);
  };
}

// --- scanning: native BarcodeDetector only, no library, graceful fallback ---
let qrScanStream = null,
  qrScanRAF = null;

export function qrScanSupported() {
  return typeof window.BarcodeDetector !== "undefined";
}

export function stopQrScan() {
  if (qrScanRAF) {
    cancelAnimationFrame(qrScanRAF);
    qrScanRAF = null;
  }
  if (qrScanStream) {
    qrScanStream.getTracks().forEach(t => t.stop());
    qrScanStream = null;
  }
  $("qrScanOverlay").classList.add("hidden");
  $("qrScanVideo").srcObject = null;
}

$("qrScanClose").onclick = stopQrScan;

async function startQrScan(onResult) {
  if (!qrScanSupported()) {
    msg(
      "system",
      "QR scanning isn't supported in this browser — try Chrome on Android, or use copy/paste instead",
      "err"
    );
    return;
  }
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
    msg(
      "system",
      "camera access isn't available here" +
        (window.isSecureContext
          ? ""
          : " (page isn't a secure context: open it as a local file, localhost or https)"),
      "err"
    );
    return;
  }

  let detector;
  try {
    detector = new window.BarcodeDetector({ formats: ["qr_code"] });
  } catch {
    msg("system", "QR scanning isn't supported in this browser", "err");
    return;
  }

  try {
    qrScanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  } catch {
    msg("system", "camera access was denied or unavailable", "err");
    return;
  }

  const video = $("qrScanVideo");
  video.srcObject = qrScanStream;
  $("qrScanMsg").textContent = "point your camera at the code…";
  $("qrScanOverlay").classList.remove("hidden");
  try {
    await video.play();
  } catch {}

  const tick = async () => {
    if (!qrScanStream) return; // stopped
    try {
      const codes = await detector.detect(video);
      if (codes && codes.length) {
        const value = codes[0].rawValue;
        stopQrScan();
        onResult(value);
        return;
      }
    } catch {
      /* a single failed detect() call isn't fatal — keep trying */
    }
    qrScanRAF = requestAnimationFrame(tick);
  };
  qrScanRAF = requestAnimationFrame(tick);
}

export function wireQrScanButton(btnId, targetInputId) {
  const btn = $(btnId);
  if (!btn) return;
  if (!qrScanSupported()) {
    btn.disabled = true;
    btn.title = "QR scanning isn't supported in this browser";
    btn.textContent = "scan unavailable in this browser";
    return;
  }
  btn.onclick = () => {
    startQrScan(value => {
      $(targetInputId).value = value;
      msg("system", "QR code scanned", "sys");
    });
  };
}
