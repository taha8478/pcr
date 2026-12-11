/* boot.js
   Start-up of the host page: restore the saved layout, open a chat automatically when the URL carries #j=…
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
"use strict";

restoreLayout();

/* an invite link (…#j=<code>) opens one chat window straight away; that chat reads the code from this page's URL */
addEventListener("load",function(){
  if(/^#j=/.test(location.hash)){
    var b=document.getElementById("newChat");
    b&&setTimeout(function(){b.click()},500);
  }
});
