/* ui/background-clock.js
   Big faint clock on the background */

/* ---------- big faint clock on the background ---------- */
const bgT = document.getElementById("bgT"),
  bgD = document.getElementById("bgD");
function tickClock() {
  const d = new Date();
  try {
    bgT.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    bgD.textContent = d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  } catch (e) {
    bgT.textContent = d.getHours() + ":" + ("0" + d.getMinutes()).slice(-2);
  }
}
tickClock();
setInterval(tickClock, 5000);
