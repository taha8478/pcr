/* ui/dock.js
   Dock
   (part of the host page — all host scripts share one global scope and must load in the order listed in index.html) */
/* ---------- dock ---------- */
function renderDock(){
  var total=0;
  dockEl.classList.toggle("on",wins.length>0);
  dockEl.innerHTML="";
  wins.forEach(function(w,i){
    total+=w.unread||0;
    var b=document.createElement("button");
    b.type="button";
    b.className="dk"+(w.el.classList.contains("active")?" act":"")+(w.state==="minimized"?" min":"");
    b.style.setProperty("--wc",w.color);
    b.setAttribute("aria-label",w.name);
    var n=document.createElement("span"); n.textContent=String(i+1); b.appendChild(n);
    var cd=document.createElement("span"); cd.className="cd "+w.conn; b.appendChild(cd);
    if(w.unread){
      var bd=document.createElement("span"); bd.className="bdg"; bd.textContent=w.unread>99?"99+":String(w.unread); b.appendChild(bd);
    }
    var tip=document.createElement("span"); tip.className="tip";
    var t1=document.createElement("b"); t1.textContent=w.name;
    var t2=document.createElement("i");
    t2.textContent=(w.nick?w.nick+" · ":"")+(w.conn==="ok"?"connected":(w.conn==="bad"?"offline":"not connected"))+(w.state==="minimized"?" · minimized":"");
    tip.appendChild(t1); tip.appendChild(t2); b.appendChild(tip);
    b.addEventListener("click",function(){ focusWin(w); });
    b.addEventListener("contextmenu",function(e){ e.preventDefault(); openCtx(w,e.clientX,e.clientY-10); });
    dockEl.appendChild(b);
  });
  document.title=(total?"("+total+") ":"")+baseTitle;
  var ob=tbOv.querySelector(".bdg");
  if(total){
    if(!ob){ ob=document.createElement("span"); ob.className="bdg"; tbOv.appendChild(ob); }
    ob.textContent=total>99?"99+":String(total);
  }else if(ob){ ob.remove(); }
}
