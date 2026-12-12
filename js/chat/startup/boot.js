/* startup/boot.js
   Final start-up: clock tick, first render, initial status */

import { $ } from "../core/dom-refs.js";
import { status } from "../ui/status-bar.js";
import { setTopicLine } from "../network/bootstrap-state.js";
import { renderUsers } from "../ui/roster-and-users.js";

const clockEl = $("clock");
function tickClock() {
  clockEl.textContent = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
tickClock();
setInterval(tickClock, 1000);

renderUsers();
setTopicLine();
status("wait", "create or join a room");
