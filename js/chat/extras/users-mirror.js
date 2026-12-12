/* extras/users-mirror.js
   Mirror the right-hand users list into the mobile users block of the left panel
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  const u = document.getElementById("users"),
    m = document.getElementById("usersM"),
    chat = document.getElementById("chat");
  if (u && m) {
    const sync = () => {
      m.innerHTML = u.innerHTML;
    };
    new MutationObserver(sync).observe(u, { childList: true, subtree: true, characterData: true });
    sync();
  }
})();
