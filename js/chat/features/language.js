/* features/language.js
   UI language (/lang fa|en) and the file-size cap that shrinks with room size */

import { MAX_FILE_BYTES } from "../core/constants.js";
import { S } from "../core/state.js";
import { bootstrapReady } from "../network/bootstrap-state.js";
import { getConnectedPeers } from "../network/mesh-registry.js";

/* ---- UI language (/lang fa|en) + file cap that shrinks with room size ---- */
const FA_UI = {
  "private chat room — serverless direct": "چت‌روم خصوصی — مستقیم و بدون سرور",
  ROOM: "اتاق",
  "# private": "# خصوصی",
  "no topic yet — the host can set one with /topic": "هنوز موضوعی نیست — میزبان با /topic می‌تونه تعیین کنه",
  NETWORK: "شبکه",
  "direct WebRTC": "WebRTC مستقیم",
  "no chat server of its own": "بدون سرور چت",
  ROLE: "نقش",
  "not connected": "متصل نیست",
  CONNECTION: "اتصال",
  waiting: "در انتظار",
  "no connection yet": "هنوز اتصالی نیست",
  "open chat anyway": "باز کردن چت (برای عیب‌یابی)",
  ABOUT: "درباره",
  USERS: "کاربران",
  "copy diagnostics": "کپی عیب‌یابی",
  send: "ارسال",
  "PRIVATE CHAT": "چت خصوصی",
  "create or join a room": "ساخت یا پیوستن به اتاق",
  "welcome — a few permissions": "خوش آمدی — چند تا اجازه لازمه",
  "allow permissions": "دادن اجازه‌ها",
  "skip for now": "فعلاً رد کن",
  "create room as host": "ساخت اتاق (میزبان)",
  "join as peer": "پیوستن به اتاق (هم‌تیمی)",
  "Host setup": "تنظیم میزبان",
  "copy invite code": "کپی کد دعوت",
  "copy invite link (peers just open it)": "کپی لینک دعوت",
  "show as QR": "نمایش QR",
  "scan reply code QR": "اسکن QR کد پاسخ",
  "verify reply code & add peer": "تأیید کد پاسخ و افزودن هم‌تیمی",
  "enter chat": "ورود به چت",
  "close room": "بستن اتاق",
  "Peer setup": "تنظیم هم‌تیمی",
  "scan invite code QR": "اسکن QR کد دعوت",
  "create my reply code": "ساخت کد پاسخ من",
  "copy reply code": "کپی کد پاسخ",
  "scan confirmation code QR": "اسکن QR کد تأیید",
  connect: "اتصال",
  close: "بستن",
  cancel: "لغو",
  "Tap to start a new chat": "برای شروع چت جدید بزن",
  Shortcuts: "میان‌برها",
  "new chat": "چت جدید",
  "your nickname": "نام مستعار",
  "status / bio (optional)": "وضعیت / بیو (اختیاری)",
  "room password (optional)": "رمز اتاق (اختیاری)",
  "room password (if required)": "رمز اتاق (در صورت نیاز)",
  "paste the reply code here": "کد پاسخ رو اینجا بچسبون",
  "paste the invite code here": "کد دعوت رو اینجا بچسبون",
  "paste the confirmation code here": "کد تأیید رو اینجا بچسبون",
  "type a message or /command…  (Shift+Enter = new line)": "پیام یا /دستور بنویس…  (Shift+Enter = خط جدید)",
};
const langOrig = new WeakMap();
function langApply(doc, fa) {
  try {
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) {
      const p = n.parentNode && n.parentNode.nodeName;
      if (p === "SCRIPT" || p === "STYLE" || p === "TEXTAREA") continue;
      const key = (langOrig.get(n) || n.nodeValue).trim();
      if (fa) {
        if (FA_UI[key]) {
          if (!langOrig.has(n)) langOrig.set(n, n.nodeValue);
          n.nodeValue = n.nodeValue.replace(n.nodeValue.trim(), FA_UI[key]);
        }
      } else if (langOrig.has(n)) {
        n.nodeValue = langOrig.get(n);
        langOrig.delete(n);
      }
    }
    for (const el of doc.querySelectorAll("[placeholder]")) {
      const cur = el.getAttribute("placeholder"),
        o = el.dataset.phEn || cur;
      if (fa && FA_UI[o]) {
        el.dataset.phEn = o;
        el.setAttribute("placeholder", FA_UI[o]);
      } else if (!fa && el.dataset.phEn) {
        el.setAttribute("placeholder", el.dataset.phEn);
        delete el.dataset.phEn;
      }
    }
  } catch {}
}
export function langApplyAll(fa) {
  const docs = [document];
  try {
    docs.push(parent.document);
    for (const f of parent.document.querySelectorAll("iframe")) {
      try {
        docs.push(f.contentDocument);
      } catch {}
    }
  } catch {}
  for (const d of docs) if (d && d.body) langApply(d, fa);
}
function langIsFa() {
  try {
    return localStorage.getItem("pcr_lang") === "fa";
  } catch {
    return false;
  }
}
setTimeout(() => {
  if (langIsFa()) langApplyAll(true);
}, 50);
export function fileCapNow() {
  const n =
    S.role === "host"
      ? [...S.peers.values()].filter(p => p.connected).length
      : getConnectedPeers().length + (bootstrapReady() ? 1 : 0);
  return n <= 4 ? MAX_FILE_BYTES : n <= 9 ? 16 * 1024 * 1024 : 8 * 1024 * 1024;
}
