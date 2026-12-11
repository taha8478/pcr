/* audio/sounds.js
   Very soft synthesised sounds (open, close, minimise …)
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- sounds (very soft, synthesized) ---------- */
var actx=null;
function audio(){
  try{
    actx=actx||new (window.AudioContext||window.webkitAudioContext)();
    if(actx.state==="suspended") actx.resume();
  }catch(e){ actx=null; }
  return actx;
}
function tone(f1,f2,dur,vol){
  var c=audio(); if(!c) return;
  var t=c.currentTime, o=c.createOscillator(), g=c.createGain();
  o.type="sine";
  o.frequency.setValueAtTime(f1,t); o.frequency.exponentialRampToValueAtTime(f2,t+dur);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(vol,t+0.02);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t+dur+0.03);
}
function sfx(kind){
  if(!soundOn) return;
  if(kind==="open") tone(420,680,.18,.05);
  else if(kind==="close") tone(520,280,.18,.045);
  else if(kind==="min") tone(520,360,.11,.035);
  else if(kind==="restore") tone(360,520,.11,.035);
}
function applySoundUI(){
  tbSnd.classList.toggle("off",!soundOn);
  document.getElementById("icBell").style.display=soundOn?"":"none";
  document.getElementById("icBellOff").style.display=soundOn?"none":"";
  tbSnd.title=soundOn?"Sounds on":"Sounds off";
}
function broadcastMute(){ wins.forEach(function(w){ post(w,{t:"mute",v:!soundOn}); }); }
tbSnd.addEventListener("click",function(){
  soundOn=!soundOn;
  try{ localStorage.setItem("pcr_sound",soundOn?"on":"off"); }catch(e){}
  applySoundUI(); broadcastMute();
  if(soundOn) tone(480,640,.1,.04);
});
applySoundUI();
