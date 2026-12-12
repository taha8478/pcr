/* boot.js
   Start-up of the host page: restore the saved layout, open a chat automatically when the URL carries #j=… */

import { restoreLayout } from "./core/saved-layout.js";

restoreLayout();

/* an invite link (…#j=<code>) opens one chat window straight away; that chat reads the code from this page's URL */
addEventListener("load", function () {
  if (/^#j=/.test(location.hash)) {
    const b = document.getElementById("newChat");
    b &&
      setTimeout(function () {
        b.click();
      }, 500);
  }
});
