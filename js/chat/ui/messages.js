/* ui/messages.js
   Rendering chat messages, keeping the view pinned to the newest message, the "jump to latest" button
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

var histRestoring=false;
function msg(n,t,k="message",self=false,replyTo=null,mid=null){
  const d=document.createElement("div");
  const replyHtml = replyTo && replyTo.nick
    ? `<div class="replyq">↩ <b>${esc(replyTo.nick)}</b>: ${esc(replySnippet(replyTo.text))}</div>`
    : "";
  if(k==="message"){
    d.className="msg bubble-row"+(self?" self":"");
    d.innerHTML = `<div class="bubble">${replyHtml}<div class="bhead">${avatarHtml(n)}<span class="bnick">${esc(n)}</span></div><div class="btext" dir="auto"${langAttr(t)}>${linkify(esc(t))}</div>${mid?pickerHtml():""}${bfootHtml(mid)}</div>`;
    // replies/reactions target real chat lines only — tag with
    // mid/nick/text so a double-click/double-tap or a reaction click can
    // reference this message
    if(mid){
      d.dataset.mid=mid;
      d.dataset.nick=n;
      d.dataset.text=t;
      d.tabIndex=0;
    }
  }else{
    d.className="msg";
    d.innerHTML = `<div class="tm">${now()}</div><div class="${k}"${langAttr(t)}>${replyHtml}${esc(t)}</div>`;
  }
  const nowD=new Date(), dk=nowD.toDateString();
  if(dk!==lastDayKey&&!histRestoring){
    lastDayKey=dk;
    const sep=document.createElement("div");
    sep.className="daysep";
    const y=new Date(); y.setDate(y.getDate()-1);
    const lbl=document.createElement("span");
    lbl.textContent=dk===new Date().toDateString()?(pcrFa()?"امروز":"Today"):(dk===y.toDateString()?(pcrFa()?"دیروز":"Yesterday"):nowD.toLocaleDateString(pcrLoc(true)));
    sep.appendChild(lbl);
    chat.appendChild(sep);
  }
  if(k==="message"){
    d.dataset.gnick=n; d.dataset.gt=String(Date.now());
    const pv=chat.lastElementChild;
    if(pv && pv.classList.contains("bubble-row") && pv.dataset.gnick===n &&
       pv.classList.contains("self")===!!self && Date.now()-(+pv.dataset.gt)<120000) d.classList.add("cont");
  }
  if(histRestoring) d.classList.add("old");
  chat.appendChild(d);
  if(self) pinned=true;
  else if(!pinned && k==="message") newCount++;
  stickBottom();
  if(k==="message"&&!histRestoring) histSave(n,t,self,replyTo,mid);
  if(k==="message"&&!self&&!histRestoring) notifyNew(n,t);
}

/* keep the view pinned to the newest message only if the reader is already at the bottom */
function stickBottom(){
  if(pinned){ chat.scrollTop=chat.scrollHeight; newCount=0; }
  updateJump();
}
function updateJump(){
  const b=$("jumpBtn"); if(!b) return;
  b.classList.toggle("show",!pinned);
  $("jumpN").textContent=newCount?(" "+newCount+" new"):"";
}
