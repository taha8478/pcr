/* bridge/chat-frames.js
   Messages from the chat frames (focus, meta, keys, close, copy) and window resize
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* clipboard fallback: a chat frame can ask the host page to copy for it */
function legacyCopy(t){
  try{
    var ta=document.createElement("textarea");
    ta.value=t; ta.setAttribute("readonly","");
    ta.style.cssText="position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0,t.length);
    var ok=document.execCommand("copy");
    ta.remove();
    return ok;
  }catch(e){ return false; }
}
function hostCopy(t,done){
  var fin=false;
  function end(ok){ if(fin) return; fin=true; done(ok); }
  try{
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(t).then(function(){ end(true); },function(){ end(legacyCopy(t)); });
      return;
    }
  }catch(e){}
  end(legacyCopy(t));
}

window.addEventListener("message",function(e){
  var d=e.data;
  if(!d || d.pcr!==1) return;
  var w=null;
  for(var i=0;i<wins.length;i++){ if(wins[i].frame.contentWindow===e.source){ w=wins[i]; break; } }
  if(!w) return;
  if(d.t==="focus"){ closeCtx(); toggleHelp(false); if(!w.el.classList.contains("active")) raise(w,false); }
  else if(d.t==="meta"){
    w.conn=(d.conn==="ok"||d.conn==="bad")?d.conn:"wait";
    w.nick=String(d.nick||"").slice(0,32);
    w.role=String(d.role||"");
    w.unread=(w.state==="minimized"||!w.el.classList.contains("active"))?(d.unread|0):0;
    renderDock();
  }
  else if(d.t==="key"){ handleKey(String(d.code||"")); }
  else if(d.t==="kb"){
    var on=!!d.on && isMobile();
    if(host.classList.contains("kb")!==on){ host.classList.toggle("kb",on); wins.forEach(layout); }
  }
  else if(d.t==="req"){
    if(d.state==="normal"||d.state==="minimized"||d.state==="maximized") setState(w,d.state);
  }
  else if(d.t==="close"){ closeWin(w); }
  else if(d.t==="copy"){
    hostCopy(String(d.text||""),function(ok){ post(w,{t:"copied",id:d.id,ok:ok}); });
  }
});

window.addEventListener("resize",function(){
  if(ov.on) exitOverview();
  renderDock();
  wins.forEach(function(w){
    if(w.snap==="l"||w.snap==="r"){ w.n.x=w.snap==="l"?0:vw()/2; w.n.y=0; w.n.w=vw()/2; w.n.h=vh(); }
    layout(w);
  });
  sizeDust();
});
