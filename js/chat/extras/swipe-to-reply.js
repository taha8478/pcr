/* extras/swipe-to-reply.js
   Swipe a message sideways to reply (touch devices)
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  const chat = document.getElementById("chat");
  if (chat) {
    let sx = 0,
      sy = 0,
      row = null,
      fired = false;
    chat.addEventListener(
      "touchstart",
      e => {
        const t = e.touches[0];
        row = e.target.closest && e.target.closest(".msg[data-mid]");
        sx = t.clientX;
        sy = t.clientY;
        fired = false;
      },
      { passive: true }
    );
    chat.addEventListener(
      "touchmove",
      e => {
        if (!row || fired) return;
        const t = e.touches[0];
        if (Math.abs(t.clientX - sx) > 70 && Math.abs(t.clientY - sy) < 30) {
          fired = true;
          (row.querySelector(".btext") || row).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
          if (navigator.vibrate) navigator.vibrate(15);
        }
      },
      { passive: true }
    );
  }
})();
