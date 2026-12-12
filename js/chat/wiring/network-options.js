/* wiring/network-options.js
   Event wiring: "reveal my IPv6" option */

import { $ } from "../core/dom-refs.js";
import { loadFlag, saveFlag, revealLocalIps } from "../core/flags-and-ice-config.js";

$("revealIp").checked = loadFlag("pcr_reveal_ip");
$("revealIp").addEventListener("change", async () => {
  saveFlag("pcr_reveal_ip", $("revealIp").checked);
  if ($("revealIp").checked) await revealLocalIps();
});
if ($("revealIp").checked && navigator.permissions?.query) {
  navigator.permissions
    .query({ name: "microphone" })
    .then(r => {
      if (r.state === "granted") revealLocalIps();
    })
    .catch(() => {});
}
