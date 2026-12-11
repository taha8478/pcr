/* network/peer-lookup.js
   Find a connected peer by nickname, nickname uniqueness
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

function findConnectedPeerByNick(nick){
  nick=String(nick||"").trim().toLowerCase();
  for(const p of S.peers.values()){
    if(p.connected && p.nick.toLowerCase()===nick) return p;
  }
  return null;
}

function nickTaken(nick,exceptId){
  nick=String(nick||"").trim().toLowerCase();
  if(S.nick && S.nick.toLowerCase()===nick && exceptId!=="host") return true;
  for(const p of S.peers.values()){
    if(p.connected && p.id!==exceptId && p.nick.toLowerCase()===nick) return true;
  }
  return false;
}
