/* ui/background-clock.js
   Big faint clock on the background
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- big faint clock on the background ---------- */
var bgT=document.getElementById("bgT"), bgD=document.getElementById("bgD");
function tickClock(){
  var d=new Date();
  try{
    bgT.textContent=d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
    bgD.textContent=d.toLocaleDateString([],{weekday:"long",day:"numeric",month:"long"});
  }catch(e){ bgT.textContent=d.getHours()+":"+("0"+d.getMinutes()).slice(-2); }
}
tickClock(); setInterval(tickClock,5000);
