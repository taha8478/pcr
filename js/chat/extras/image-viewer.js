/* extras/image-viewer.js
   Click an image attachment to open it in a new tab
   (self-contained: wrapped in its own function, does not share names with the rest of the chat code) */
(() => {
  "use strict";
  const chat = document.getElementById("chat");
  if (chat)
    chat.addEventListener("click", e => {
      const i = e.target.closest && e.target.closest(".att-img");
      if (i && i.src) window.open(i.src, "_blank", "noopener");
    });
})();
