/* extras/join-from-link.js
   Open the "join as peer" panel automatically when the page URL carries #j=<invite code>
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  try {
    const h = parent.location.hash;
    if (/^#j=/.test(h)) {
      document.getElementById("guestBtn").click();
      document.getElementById("hostIn").value = decodeURIComponent(h.slice(3));
      parent.history.replaceState(null, "", parent.location.href.split("#")[0]);
      const n = document.getElementById("nick");
      n && n.focus();
    }
  } catch (e) {}
})();
