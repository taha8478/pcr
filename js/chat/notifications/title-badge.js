/* notifications/title-badge.js
   Unread count in the tab title + desktop notifications */

/* ---- unread count in the tab title + desktop notification while the tab is hidden ---- */
let bgUnread = 0,
  baseTitle = null,
  notifAsked = false;
function notifAskedEver() {
  if (notifAsked) return true;
  notifAsked = true;
  try {
    if (localStorage.getItem("pcr_notif_asked")) return true;
    localStorage.setItem("pcr_notif_asked", "1");
  } catch {}
  return false;
}
function pdoc() {
  try {
    return parent.document;
  } catch {
    return document;
  }
}
function setTitleBadge() {
  try {
    const d = pdoc();
    if (baseTitle === null) baseTitle = d.title.replace(/^\(\d+\)\s*/, "");
    d.title = bgUnread > 0 ? `(${bgUnread}) ${baseTitle}` : baseTitle;
  } catch {}
}
export function notifyNew(n, t) {
  try {
    const away = document.hidden || !document.hasFocus() || pdoc().hidden;
    if (!away) return;
    bgUnread++;
    setTitleBadge();
    if ("Notification" in window && Notification.permission === "granted") {
      const nt = new Notification(String(n), { body: String(t).slice(0, 120), tag: "pcr-msg", silent: true });
      setTimeout(() => {
        try {
          nt.close();
        } catch {}
      }, 6000);
    }
  } catch {}
}
function clearBadge() {
  if (bgUnread) {
    bgUnread = 0;
    setTitleBadge();
  }
}
addEventListener("focus", clearBadge);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) clearBadge();
});
addEventListener(
  "pointerdown",
  () => {
    clearBadge();
    try {
      if ("Notification" in window && Notification.permission === "default" && !notifAskedEver())
        Notification.requestPermission().catch(() => {});
    } catch {}
  },
  { once: false, passive: true }
);
