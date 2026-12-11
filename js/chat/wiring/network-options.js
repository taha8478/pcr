/* wiring/network-options.js
   Event wiring: "reveal my IPv6" option
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

$("revealIp").checked = loadFlag("pcr_reveal_ip");
$("revealIp").addEventListener("change",async()=>{
  saveFlag("pcr_reveal_ip",$("revealIp").checked);
  if($("revealIp").checked) await revealLocalIps();
});
if($("revealIp").checked && navigator.permissions?.query){
  navigator.permissions.query({name:"microphone"}).then(r=>{ if(r.state==="granted") revealLocalIps(); }).catch(()=>{});
}
