/* features/ignore-and-away.js
   /ignore and /away
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- ignore ---------------- */

function ignoreUser(nick,ignore){
  nick=String(nick||"").trim();
  if(!nick){ msg("system","usage: /ignore <user>","err"); return; }
  const key=nick.toLowerCase();
  if(ignore){
    S.ignored.add(key);
    msg("system",`ignoring ${nick}`,"sys");
  }else{
    S.ignored.delete(key);
    msg("system",`no longer ignoring ${nick}`,"sys");
  }
}

/* ---------------- away ---------------- */

function setAway(text){
  const on=!!text;
  S.awaySelf=on;
  S.awayMsgSelf=String(text||"").slice(0,200);

  if(S.role==="host"){
    sendRoster();
    broadcastControl({type:"away",nick:S.nick,away:on,message:S.awayMsgSelf},"");
    msg("system",on?`you are now away${S.awayMsgSelf?(": "+S.awayMsgSelf):""}`:"you are no longer away","sys");
  }else if(S.role==="peer"&&bootstrapReady()){
    S.peerData.send(JSON.stringify({type:"away",away:on,message:S.awayMsgSelf}));
    renderUsers();
    msg("system",on?`you are now away${S.awayMsgSelf?(": "+S.awayMsgSelf):""}`:"you are no longer away","sys");
  }else{
    msg("system",roomNotReadyMessage(),"err");
  }
}
