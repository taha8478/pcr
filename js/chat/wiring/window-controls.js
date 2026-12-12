/* wiring/window-controls.js
   Event wiring: close / minimise / maximise buttons */

import { $ } from "../core/dom-refs.js";
import { S } from "../core/state.js";
import { msg } from "../ui/messages.js";
import { getConnectedPeers } from "../network/mesh-registry.js";
import { closeWindow, toggleMin, toggleMax } from "../ui/window-state.js";

(function () {
  let armed = false,
    tm = null,
    btn = $("btnClose");
  btn.onclick = e => {
    e.stopPropagation();
    let live = false;
    try {
      live =
        S.role === "host" ? [...S.peers.values()].some(p => p.connected) : getConnectedPeers().length > 0;
    } catch (_) {}
    if (live && !armed) {
      armed = true;
      btn.title = "Click again to leave the room and close";
      btn.setAttribute("aria-label", "Close — click again to confirm");
      msg("system", "click Close again within 5 seconds to leave the room", "note");
      clearTimeout(tm);
      tm = setTimeout(() => {
        armed = false;
        btn.title = "Close this chat window";
        btn.setAttribute("aria-label", "Close");
      }, 5000);
      return;
    }
    clearTimeout(tm);
    armed = false;
    closeWindow();
  };
})();
$("btnMin").onclick = e => {
  e.stopPropagation();
  toggleMin();
};
$("btnMax").onclick = e => {
  e.stopPropagation();
  toggleMax();
};
