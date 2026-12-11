/* ui/dust.js
   Drifting light specks on the background
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- drifting light specks over the background ---------- */
var dust=document.getElementById("dust"), dctx=dust.getContext("2d"), specks=[], dpr=1;
function sizeDust(){
  dpr=Math.min(2,window.devicePixelRatio||1);
  dust.width=Math.round(vw()*dpr); dust.height=Math.round(vh()*dpr);
  dctx.setTransform(dpr,0,0,dpr,0,0);
  var n=Math.round(clamp(vw()*vh()/22000,28,90));
  while(specks.length<n){
    specks.push({x:Math.random()*vw(),y:Math.random()*vh(),r:.6+Math.random()*1.4,
      vy:-(0.006+Math.random()*0.022),vx:(Math.random()-.5)*0.008,a:.18+Math.random()*.4,
      ph:Math.random()*6.28,sp:.0006+Math.random()*.0016});
  }
  specks.length=n;
}
var lastDust=0;
function dustFrame(now){
  requestAnimationFrame(dustFrame);
  if(document.hidden) { lastDust=now; return; }
  var dt=Math.min(now-lastDust,50); lastDust=now;
  dctx.clearRect(0,0,vw(),vh());
  for(var i=0;i<specks.length;i++){
    var q=specks[i];
    q.x+=q.vx*dt; q.y+=q.vy*dt;
    if(q.y<-6){ q.y=vh()+6; q.x=Math.random()*vw(); }
    if(q.x<-6) q.x=vw()+6; else if(q.x>vw()+6) q.x=-6;
    var al=q.a*(0.55+0.45*Math.sin(q.ph+now*q.sp));
    dctx.fillStyle="rgba(190,212,255,"+al.toFixed(3)+")";
    dctx.beginPath(); dctx.arc(q.x,q.y,q.r,0,6.2832); dctx.fill();
    if(q.r>1.3){
      dctx.fillStyle="rgba(150,185,255,"+(al*0.18).toFixed(3)+")";
      dctx.beginPath(); dctx.arc(q.x,q.y,q.r*3.2,0,6.2832); dctx.fill();
    }
  }
}
sizeDust();
if(!reduceMotion) requestAnimationFrame(dustFrame);

/* =====================================================================
   Dock, toolbar, overview, context menu, shortcuts, sounds, saved layout
   ===================================================================== */
