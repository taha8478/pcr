/* features/ping.js
   /ping
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- ping ---------------- */

function doPing(targetNick){
  if(S.role==="host"){
    const targets = targetNick
      ? [findConnectedPeerByNick(targetNick)].filter(Boolean)
      : [...S.peers.values()].filter(p=>p.connected);

    if(targetNick && !targets.length){ msg("system","user not found","err"); return; }
    if(!targets.length){ msg("system","no peers connected","err"); return; }

    for(const p of targets){
      const mid=rid();
      S.pingSent.set(mid,{t0:performance.now(),nick:p.nick});
      sendTo(p,{type:"ping",mid});
    }
  }else if(S.role==="peer"){
    if(!bootstrapReady()){ msg("system",roomNotReadyMessage(),"err"); return; }

    // §PING-MESH (review fix): this used to ignore targetNick entirely
    // and always ping the Host. Now: no argument, or "host", pings the
    // Host over our own bootstrap channel (unchanged) — anything else is
    // resolved against the current roster and, if it's a fellow peer,
    // pinged directly over the mesh DataChannel to them, not relayed
    // through the Host.
    const raw=String(targetNick||"").trim();
    let targetId="host", targetDisplayNick="host";
    if(raw && raw.toLowerCase()!=="host"){
      const found=currentRoster().find(u=>u.nick.toLowerCase()===raw.toLowerCase());
      if(!found){ msg("system","user not found","err"); return; }
      if(found.id===S.id){ msg("system","that's you","err"); return; }
      targetId=found.id;
      targetDisplayNick=found.nick;
    }

    if(targetId==="host"){
      const mid=rid();
      S.pingSent.set(mid,{t0:performance.now(),nick:"host"});
      S.peerData.send(JSON.stringify({type:"ping",mid}));
      return;
    }

    const entry=meshEntry(targetId);
    if(entry && entry.state===MESH_STATE.CONNECTED && entry.dc?.readyState==="open"){
      const mid=rid();
      S.pingSent.set(mid,{t0:performance.now(),nick:targetDisplayNick});
      try{
        entry.dc.send(JSON.stringify({type:"mesh-ping",mid}));
      }catch{
        S.pingSent.delete(mid);
        msg("system",`could not reach ${targetDisplayNick} directly`,"err");
      }
    }else{
      msg("system",`no direct connection to ${targetDisplayNick} yet — attempting to connect…`,"note");
      network.connectPeer(targetId);
    }
  }else{
    msg("system",roomNotReadyMessage(),"err");
  }
}
