/* startup/boot.js
   Final start-up: clock tick, first render, initial status
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

const clockEl = $("clock");
function tickClock(){
  clockEl.textContent = new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"});
}
tickClock();
setInterval(tickClock,1000);

renderUsers();
setTopicLine();
status("wait","create or join a room");
