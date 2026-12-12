/* extras/auto-paste-codes.js
   Optional: auto-paste a connection code from the clipboard when the window regains focus
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  {
    const looks = t => /^[~A-Za-z0-9_\-+/=]{300,}$/.test(t);
    let last = "",
      busy = false,
      lastTry = 0;
    const vis = e => e && e.offsetParent !== null && !String(e.value || "").trim();
    async function tryPaste() {
      let on = false;
      try {
        on = localStorage.getItem("pcr_autopaste") === "1";
      } catch (e) {}
      if (!on || busy || document.hidden || Date.now() - lastTry < 4000) return;
      const ha = document.getElementById("hostAnswerIn"),
        ap = document.getElementById("applyHostAnswer");
      const ai = document.getElementById("answerIn"),
        ad = document.getElementById("addPeer");
      if (!(vis(ha) && ap) && !(vis(ai) && ad)) return;
      if (!navigator.clipboard || !navigator.clipboard.readText || !navigator.permissions) return;
      busy = true;
      lastTry = Date.now();
      try {
        const st = await navigator.permissions.query({ name: "clipboard-read" });
        if (st.state !== "granted") return;
        const txt = String((await navigator.clipboard.readText()) || "").trim();
        if (!looks(txt) || txt === last) return;
        const mine = [...document.querySelectorAll('[id$="Code"]')].map(e =>
          String(e.textContent || e.value || "").trim()
        );
        if (mine.includes(txt)) return;
        if (vis(ha) && ap) {
          last = txt;
          ha.value = txt;
          ap.click();
        } else if (vis(ai) && ad) {
          last = txt;
          ai.value = txt;
          ad.click();
        }
      } catch (e) {
      } finally {
        busy = false;
        lastTry = Date.now();
      }
    }
    addEventListener("focus", tryPaste);
    document.addEventListener("visibilitychange", tryPaste);
  }
})();
