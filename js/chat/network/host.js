/* network/host.js
   Host flow: create room, accept a peer, wire a host-side peer, broadcast / send
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- host flow ---------------- */

async function makeHost(){
  const n=$("nick").value.trim();
  if(!validNick(n)){
    msg("system","enter a valid nickname first","err");
    return;
  }

  const password=normalizePassword($("hostPassword").value);
  S.nick=n;
  S.bioSelf=$("bio").value.trim().slice(0,120);
  S.role="host";
  S.id="host";
  S.room=rid();
  S.roomPassword=password;
  S.authSalt=hex(randomBytes(16));
  S.authChallenge=hex(randomBytes(18));
  S.peers.clear();
  S.banned.clear();
  S.topic="";
  S.awaySelf=false;
  S.awayMsgSelf="";
  S.closed=false;

  setRole("HOST");
  setPath("preparing host identity…");
  setTopicLine();
  renderUsers();

  let identPub="", identFp="", sig="";
  try{
    const {kp,persisted}=await getOrCreateHostIdentity();
    identPub=await exportPublicKeyB64(kp.publicKey);
    identFp=await fingerprintOfPublicKeyB64(identPub);
    sig=await signWithIdentity(kp.privateKey, hostCodeTranscript(S.room,S.nick,S.authSalt,S.authChallenge,identFp));
    S.hostIdentityFp=identFp;
    if(!persisted) msg("system","this browser can't persist a host identity (private browsing / storage disabled?) — using a temporary one for this session only","note");
  }catch{
    msg("system","could not generate a host identity — peers won't be able to verify this room came from the same host across reconnects","err");
  }

  try{
    S.roomEcdhKeyPair=await generateEcdhKeyPair();
    S.roomKeyRaw=randomBytes(32);
    S.roomKey=await crypto.subtle.importKey("raw",S.roomKeyRaw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
  }catch{
    S.roomEcdhKeyPair=null; S.roomKeyRaw=null; S.roomKey=null;
    msg("system","could not set up end-to-end encryption for this room — chat will be disabled until this is resolved","err");
  }

  S.hostCode=await packCode({
    v:SIGNALING_VERSION,
    kind:"room",
    room:S.room,
    nick:S.nick,
    salt:S.authSalt,
    challenge:S.authChallenge,
    protected:!!password,
    identPub,
    identFp,
    sig
  });

  $("hostCode").textContent=S.hostCode;
  $("hostPanel").classList.remove("hidden");
  $("guestPanel").classList.add("hidden");
  status("wait","waiting for reply codes");
  setPath("waiting for reply codes");
  msg("system","room created — share the invite code with participants","sys");
  if(identFp) msg("system",`your host identity fingerprint: ${formatFingerprint(identFp)} — participants can compare this out-of-band to be sure they're joining your room`,"sys");
}

async function hostAcceptPeerOffer(){
  let stage="parse";
  try{
    if(S.role!=="host") throw Error("role");

    const o=await unpackCode($("answerIn").value);
    if(o.kind!=="peer-offer" || o.room!==S.room || !o.pid || !o.desc) throw Error("shape");
    if(typeof o.v==="number" && o.v!==SIGNALING_VERSION) throw Error("version");

    if(S.peers.has(o.pid)){
      const existing=S.peers.get(o.pid);
      // §21 (review fix): a stale/closed/failed registration for this
      // PID must not permanently block a fresh offer from the same
      // peer. Only reject if the existing connection is genuinely still
      // live; otherwise clean it up and let this offer proceed.
      const pcState=existing.pc?.connectionState;
      const stale = existing.connected!==true &&
        (!existing.pc || pcState==="closed" || pcState==="failed" || pcState===undefined);
      if(!stale){
        msg("system","this peer is already registered","err");
        return;
      }
      try{ existing.dc?.close(); }catch{}
      try{ existing.pc?.close(); }catch{}
      S.peers.delete(o.pid);
      bootstrapLog("stage",{role:"host",stage:"stale-peer-registration-cleaned",pid:o.pid});
    }

    stage="nickname";
    const nick=String(o.nick||"peer").trim();
    if(!validateNickname(nick)){
      msg("system","invalid nickname in reply code","err");
      return;
    }

    if(S.banned.has(nick.toLowerCase())){
      msg("system",`${nick} is banned from this room`,"err");
      return;
    }

    if(nickTaken(nick,o.pid)){
      msg("system",`nickname "${nick}" is already in use in this room`,"err");
      return;
    }

    stage="authenticate";
    const authMessage=authTranscript(S.room,o.pid,nick,S.authChallenge,S.hostIdentityFp);
    const valid=S.roomPassword
      ? await verifyProof(S.roomPassword,S.authSalt,authMessage,o.proof)
      : true;

    if(!valid){
      msg("system","peer authentication failed — wrong room password or invalid reply code","err");
      return;
    }
    bootstrapLog("stage",{role:"host",stage:"peer-offer-authenticated",pid:o.pid});

    stage="create-peerconnection";
    const pc=newPC({role:"host",pid:o.pid,nick});
    const peer={
      id:o.pid,
      nick,
      pc,
      dc:null,
      connected:false,
      answerCode:"",
      away:false,
      awayMsg:"",
      op:false,
      voice:false
    };

    S.peers.set(peer.id,peer);

    pc.ondatachannel=e=>{
      bootstrapLog("stage",{role:"host",stage:"ondatachannel-received",pid:peer.id,label:e.channel?.label,readyState:e.channel?.readyState});
      if(!peer.dc) wireHostPeer(peer,e.channel);
    };

    stage="set-remote-description";
    // Delayed start: hold back the peer's candidates so our connectivity checks don't begin (and time out)
    // before the peer has even applied our answer. They are added after hostDelayMs() or on /connect.
    const dlyMs=hostDelayMs();
    const holdCands=[];
    let remoteDesc=o.desc;
    if(dlyMs>0&&o.desc&&typeof o.desc.sdp==="string"&&/a=candidate:/.test(o.desc.sdp)){
      let mid="0", mIdx=-1; const kept=[];
      for(const l of o.desc.sdp.split(/\r?\n/)){
        if(l.startsWith("m=")) mIdx++;
        else if(l.startsWith("a=mid:")) mid=l.slice(6).trim();
        if(l.startsWith("a=candidate:")) holdCands.push({candidate:l.slice(2),sdpMid:mid,sdpMLineIndex:Math.max(mIdx,0)});
        else if(l!=="a=end-of-candidates") kept.push(l);
      }
      remoteDesc={type:o.desc.type,sdp:kept.join("\r\n")};
    }
    await pc.setRemoteDescription(remoteDesc);
    noteBootstrapRemoteSdp(S.bootstrapDiag && S.bootstrapDiag.pc===pc ? S.bootstrapDiag : null, o.desc?.sdp);
    stage="create-answer";
    const answer=await pc.createAnswer();
    stage="set-local-description";
    await pc.setLocalDescription(answer);
    stage="ice-gathering";
    await waitForIce(pc);
    noteIpv6Status(pc); diagLan(pc);
    bootstrapLog("stage",{role:"host",stage:"answer-ready",pid:peer.id,iceGatheringState:pc.iceGatheringState});

    // sign the answer with our host identity so the peer can confirm it
    // really came from the same host they pinned from the invite code —
    // otherwise a tampered/swapped answer relayed through some other
    // channel would be indistinguishable from the real one
    let sig="";
    if(S.hostIdentityKeyPair){
      try{
        sig=await signWithIdentity(
          S.hostIdentityKeyPair.privateKey,
          hostAnswerTranscript(S.room,peer.id,S.nick,desc(pc.localDescription).sdp,S.hostIdentityFp)
        );
      }catch{ /* leave sig empty — peer will reject and show a clear error */ }
    }

    peer.answerCode=await packCode({
      v:SIGNALING_VERSION,
      kind:"host-answer",
      room:S.room,
      pid:peer.id,
      nick:S.nick,
      desc:desc(pc.localDescription),
      sig
    });

    renderPeerList();
    renderUsers();
    status("wait",`answer ready for ${peer.nick}`);
    setPath("confirmation code ready — send it to the peer");
    setModalBootstrapStatus(`${peer.nick} authenticated — confirmation code ready. Waiting for ICE once they apply it…`,"");
    msg("system",`${peer.nick} authenticated — send them the confirmation code shown below`,"sys");
    if(holdCands.length){
      let started=false;
      const go=(why)=>{
        if(started) return; started=true; clearTimeout(peer._holdTimer);
        try{ if(pc.connectionState!=="closed"&&pc.signalingState!=="closed"){ for(const c of holdCands) pc.addIceCandidate(c).catch(()=>{}); } }catch{}
        msg("system",`connection attempt to ${peer.nick} started`+(why==="manual"?" (manual)":""),"sys");
      };
      peer._startChecks=go;
      peer._holdTimer=setTimeout(()=>go("timer"),dlyMs);
      msg("system",`the connection attempt to ${peer.nick} starts in ${Math.round(dlyMs/1000)} s, giving them time to apply the answer (type /connect to start it now, /delay <seconds> to change the wait)`,"sys");
    }
  }catch(e){
    bootstrapLog("bootstrap-fail",{role:"host",stage,name:e?.name,message:e?.message});
    const reason = e?.message==="version"
      ? "invalid reply code: protocol version mismatch — both sides should use the same version of this app"
      : e?.message==="shape"
      ? "invalid reply code or it belongs to another room"
      : `couldn't accept the reply code (step "${stage}": ${e?.name||"Error"} — ${e?.message||"unknown"}) — ask them to create a new reply code and try again`;
    setModalBootstrapStatus(reason,"err");
    msg("system",reason,"err");
  }
}

function wireHostPeer(peer,dc){
  peer.dc=dc;
  bootstrapLog("stage",{role:"host",stage:"datachannel-wired",pid:peer.id,readyState:dc.readyState});
  // §ICE-DIAG: only touch S.bootstrapDiag if it still belongs to THIS
  // peer's pc — host may have moved on to diagnosing a different peer's
  // attempt by the time this DataChannel actually opens/closes.
  const diagFor = () => (S.bootstrapDiag && S.bootstrapDiag.pc===peer.pc) ? S.bootstrapDiag : null;

  dc.onopen=async()=>{
    peer.connected=true;
    bootstrapLog("bootstrap-connected",{role:"host",pid:peer.id});
    noteBootstrapDcState(diagFor(),dc,"open");
    const ecdhPub=S.roomEcdhKeyPair ? await exportEcdhPublicKeyB64(S.roomEcdhKeyPair.publicKey).catch(()=>""):"";
    dc.send(JSON.stringify({ type:"hello", nick:S.nick, id:"host", topic:S.topic, bio:S.bioSelf||"", ecdhPub }));
    sendRoster();
    renderPeerList();
    status("ok",`${connectedCount()} peer(s) connected`);
    setPath("direct WebRTC path");
    setModalBootstrapStatus(`${peer.nick} connected ✓`,"ok");
    msg("system",`${peer.nick} connected`,"sys");
  };

  dc.onmessage=e=>hostMessage(peer,e.data);

  dc.onclose=()=>{
    const wasConnected=peer.connected;
    peer.connected=false;
    bootstrapLog("bootstrap-closed",{role:"host",pid:peer.id,wasConnected});
    noteBootstrapDcState(diagFor(),dc,"closed");
    clearTypingFor(peer.nick);
    // §16/§51: typing is data-plane, so this goes through the same
    // unified send path as any other typing event — Host is just
    // synthesizing the "stopped" half on behalf of a peer who can no
    // longer send it themselves. (peer.connected is already false here,
    // so network.broadcast()'s Host branch naturally skips them.)
    network.broadcast({type:"typing",nick:peer.nick,state:false}).catch(()=>{});
    for(const [id,t] of S.incomingFiles){
      if(t.from===peer.nick){
        clearTimeout(t.timeoutId);
        if(t.el) failFileProgress(t.el,`${peer.nick} disconnected mid-transfer`);
        S.incomingFiles.delete(id);
      }
    }
    renderUsers();
    renderPeerList();
    sendRoster(); // review fix: other peers were never told this peer left — their user list (and our mesh status glyphs) would stay stale forever without this
    status(connectedCount()?"ok":"wait",`${connectedCount()} peer(s) connected`);
    setPath("a peer disconnected");
    if(!peer._kickedByHost) msg("system",`${peer.nick} disconnected`,"note");
  };
}

// §24: named explicitly for what it actually does now — Host-authoritative
// CONTROL-PLANE broadcasts only (registry/presence/moderation state that
// Host itself is the source of truth for: nick, away, invite, topic,
// op/deop/voice/ban wire updates). It is never used for someone else's
// application data anymore — see the Stage D comments in hostMessage()
// for where that path was removed.
function broadcastControl(packet,exceptId){
  for(const p of S.peers.values()){
    if(p.id!==exceptId && p.connected && p.dc?.readyState==="open"){
      try{p.dc.send(JSON.stringify(packet))}catch{}
    }
  }
}

function sendTo(peer,packet){
  if(peer?.connected && peer.dc?.readyState==="open"){
    try{peer.dc.send(JSON.stringify(packet));return true}catch{return false}
  }
  return false;
}
