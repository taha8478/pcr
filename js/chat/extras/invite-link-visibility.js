/* extras/invite-link-visibility.js
   Hide the "copy invite link" button when the page is not served over http(s)
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  {
    let ok = false;
    try {
      ok = /^https?:$/.test(parent.location.protocol);
    } catch (e) {}
    const lb = document.getElementById("copyHostLink");
    if (lb && !ok) lb.style.display = "none";
  }
})();
