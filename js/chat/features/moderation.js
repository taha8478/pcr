/* features/moderation.js
   Topic and host-only moderation (kick, unban, flags)
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- topic ---------------- */

function setTopic(text){
  if(S.role!=="host"){
    msg("system","permission denied: host only","err");
    return;
  }
  S.topic=String(text||"").slice(0,200);
  setTopicLine();
  broadcastControl({type:"topic",topic:S.topic,by:S.nick},"");
  msg("system",`topic changed to: ${S.topic||"(none)"}`,"sys");
}

/* ---------------- moderation (host only) ---------------- */

function doKick(nick,reason,banAlso){
  if(S.role!=="host"){ msg("system","permission denied: host only","err"); return; }
  const target=findConnectedPeerByNick(nick);
  if(!target){ msg("system","user not found","err"); return; }

  if(banAlso) S.banned.add(target.nick.toLowerCase());

  sendTo(target,{type:"kick",reason:reason||(banAlso?"banned":"kicked")});
  target._kickedByHost=true;

  setTimeout(()=>{
    try{target.dc?.close()}catch{}
    try{target.pc?.close()}catch{}
    S.peers.delete(target.id);
    sendRoster();
    renderPeerList();
    status(connectedCount()?"ok":"wait",`${connectedCount()} peer(s) connected`);
    msg("system",`${target.nick} was ${banAlso?"banned":"kicked"}${reason?(" ("+reason+")"):""}`,"note");
  },60);
}

function doUnban(nick){
  if(S.role!=="host"){ msg("system","permission denied: host only","err"); return; }
  const key=String(nick||"").trim().toLowerCase();
  if(!key || !S.banned.has(key)){ msg("system","user not found","err"); return; }
  S.banned.delete(key);
  msg("system",`${nick} removed from ban list`,"sys");
}

function setFlag(nick,flag,value){
  if(S.role!=="host"){ msg("system","permission denied: host only","err"); return; }
  const target=findConnectedPeerByNick(nick);
  if(!target){ msg("system","user not found","err"); return; }
  target[flag]=value;
  const wireType = value ? flag : ("de"+flag);
  broadcastControl({type:wireType, nick:target.nick, id:target.id},"");
  sendRoster();
  const labels={op:"operator",voice:"voice"};
  msg("system",`${target.nick} ${value?"is now":"is no longer"} ${labels[flag]}`,"sys");
}
