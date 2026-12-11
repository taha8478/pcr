/* commands/command-parser.js
   The /command parser
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- command parser ---------------- */

function command(t){
  const parts=t.trim().split(/\s+/);
  const cmd=parts[0].toLowerCase();
  const rest=parts.slice(1);
  const restText=rest.join(" ");

  const known=[
    "/help","/clear","/nick","/bio","/users","/names","/who","/whois","/me","/msg","/query",
    "/ignore","/unignore","/away","/ping","/topic","/invite","/join","/part","/kick",
    "/ban","/unban","/op","/deop","/voice","/devoice","/status","/version","/time",
    "/motd","/echo","/reload","/cycle","/quit","/leave","/room",
    "/export","/search","/history","/calendar","/accent","/theme","/autopaste","/connect","/delay","/ipv6","/lang","/rejoin","/call","/answer","/decline","/hangup","/mute","/unmute","/security","/network","/bootstrap","/perms","/nettest"
  ];

  if(!cmd.startsWith("/")) return false;
  if(!known.includes(cmd)){
    msg("system",`unknown command: ${cmd}`,"err");
    return true;
  }

  switch(cmd){
    case "/help": {
      sysBlock([
        "/nick <name> · /bio [text] · /users · /names · /who · /whois <user> · /me <action>",
        "/msg <user> <msg> · /query <user> <msg> · /ignore <user> · /unignore <user>",
        "/away [message] · /ping · /topic [text] · /invite <user>",
        "/kick <user> [reason] · /ban <user> · /unban <user> · /op <user> · /deop <user>",
        "/voice <user> · /devoice <user> · /status · /security · /network · /bootstrap · /version · /time · /motd",
        "/echo <text> · /clear · /reload · /cycle · /quit · /part · /leave · /room",
        "/export · /search <term> · /mute · /unmute · /perms [ask] · /nettest (IPv6 check)",
        "double-click a message to reply · 📎 to send a file · 🎙 to record a voice message · tap a bubble to react",
        "file/voice transfers show live progress and a cancel button — max 32MB, 4 at a time",
        "every signaling code (invite code, reply code, confirmation code) can be shown/scanned as a QR — no camera needed, copy/paste always works too"
      ]);
      return true;
    }

    case "/clear": {
      chat.innerHTML="";
      return true;
    }

    case "/nettest": {
      netTest();
      return true;
    }

    case "/perms": {
      permsReport(restText.trim().toLowerCase()==="ask");
      return true;
    }

    case "/nick": {
      if(!rest[0]) msg("system","usage: /nick <name>","err");
      else changeNick(restText);
      return true;
    }

    case "/bio": {
      setBio(restText);
      return true;
    }

    case "/users": case "/names": case "/who": {
      renderUsers();
      const list=currentRoster().map(u=>u.nick);
      msg("system",list.join(", ")||"no users","sys");
      return true;
    }

    case "/whois": {
      if(!rest[0]){ msg("system","usage: /whois <user>","err"); return true; }
      const u=findUser(restText);
      if(!u){ msg("system","user not found","err"); return true; }
      sysBlock([
        u.nick,
        `role: ${u.role}`,
        `status: ${u.connected?"connected":"disconnected"}`,
        `bio: ${u.bio||"(none)"}`,
        `away: ${u.away?"yes":"no"}`,
        `operator: ${u.op?"yes":"no"}`,
        `voice: ${u.voice?"yes":"no"}`
      ]);
      return true;
    }

    case "/export": {
      exportChat();
      return true;
    }

    case "/search": {
      if(!rest[0]) msg("system","usage: /search <term>","err");
      else searchChat(restText);
      return true;
    }

    case "/autopaste": {
      const a=(rest[0]||"").toLowerCase();
      if(a!=="on"&&a!=="off"){ let on=false; try{on=localStorage.getItem("pcr_autopaste")==="1";}catch{} msg("system",`auto-paste of connection codes is ${on?"ON":"OFF"} — usage: /autopaste on | off (only works if the browser already granted clipboard access; it never asks again)`,"sys"); return true; }
      try{ if(a==="on") localStorage.setItem("pcr_autopaste","1"); else localStorage.removeItem("pcr_autopaste"); }catch{}
      msg("system","auto-paste "+a.toUpperCase(),"sys");
      return true;
    }
    case "/connect": {
      let n=0; for(const p of S.peers.values()){ if(p._startChecks){ p._startChecks("manual"); p._startChecks=null; n++; } }
      if(!n) msg("system","no waiting connection attempt","sys");
      return true;
    }
    case "/delay": {
      const a=(rest[0]||"").trim();
      if(!/^\d{1,3}$/.test(a)||Number(a)>120){ msg("system",`usage: /delay <0-120 seconds> — host waits this long after creating an answer before trying to connect (now ${hostDelayMs()/1000}s; 0 = off)`,"sys"); return true; }
      try{ localStorage.setItem("pcr_host_delay",a); }catch{}
      msg("system",`host connection delay set to ${a} s (applies to the next answer you create)`,"sys");
      return true;
    }
    case "/ipv6": {
      const a=(rest[0]||"").trim();
      if(!a){ msg("system",myV6()?"manual IPv6: "+myV6()+"  (/ipv6 clear to remove)":"usage: /ipv6 <your public IPv6>  — only needed when the browser hides your address behind a .local name. /ipv6 clear removes it","sys"); return true; }
      if(a.toLowerCase()==="clear"){ try{localStorage.removeItem("pcr_my_v6");}catch{} msg("system","manual IPv6 removed","sys"); return true; }
      if(!/^[23][0-9a-f]{3}:[0-9a-f:]+$/i.test(a)){ msg("system","that doesn't look like a public IPv6 address (it should start with 2 or 3, e.g. 2a01:…)","err"); return true; }
      try{localStorage.setItem("pcr_my_v6",a);}catch{}
      msg("system","manual IPv6 saved — it replaces hidden .local addresses in the codes you create from now on","sys");
      return true;
    }
    case "/lang": {
      const a=(rest[0]||"").toLowerCase();
      if(a!=="fa"&&a!=="en"){ msg("system","usage: /lang fa | en  (translates the interface labels; system messages stay English)","sys"); return true; }
      try{ if(a==="fa") localStorage.setItem("pcr_lang","fa"); else localStorage.removeItem("pcr_lang"); }catch{}
      langApplyAll(a==="fa");
      msg("system",a==="fa"?"زبان رابط فارسی شد (پیام‌های سیستمی هنوز انگلیسی‌ان)":"interface language: English","sys");
      return true;
    }
    case "/rejoin": { doCycle(); return true; }
    case "/call": { startCall(rest[0]); return true; }
    case "/answer": { answerCall(); return true; }
    case "/decline": case "/hangup": { declineOrHangup(); return true; }

    case "/theme": {
      const a=(rest[0]||"").toLowerCase();
      if(a!=="light"&&a!=="dark"){ msg("system","usage: /theme light | dark  (light mode is experimental)","sys"); return true; }
      const on=a==="light";
      try{ if(on) localStorage.setItem("pcr_theme","light"); else localStorage.removeItem("pcr_theme"); }catch{}
      const docs=[document];
      try{ docs.push(parent.document); for(const f of parent.document.querySelectorAll("iframe")){ try{ docs.push(f.contentDocument); }catch{} } }catch{}
      for(const d of docs) try{ d.documentElement.classList.toggle("light",on); }catch{}
      msg("system",on?"light theme on (experimental) — /theme dark to go back":"dark theme restored","sys");
      return true;
    }

    case "/accent": {
      const a=(rest[0]||"").toLowerCase();
      if(a==="reset"){ try{localStorage.removeItem("pcr_accent");}catch{} document.documentElement.style.removeProperty("--c"); try{parent.document.documentElement.style.removeProperty("--c");}catch{} msg("system","accent color reset","sys"); return true; }
      if(!/^#[0-9a-f]{6}$/.test(a)){ msg("system","usage: /accent #rrggbb | reset  (e.g. /accent #ff8a5b)","sys"); return true; }
      try{localStorage.setItem("pcr_accent",a);}catch{}
      document.documentElement.style.setProperty("--c",a); try{parent.document.documentElement.style.setProperty("--c",a);}catch{}
      msg("system","accent color set to "+a,"sys");
      return true;
    }

    case "/calendar": {
      const a=(rest[0]||"").toLowerCase();
      if(a!=="fa"&&a!=="en"){ msg("system","usage: /calendar fa | en  (fa = Persian digits + Jalali dates; applies to new messages)","sys"); return true; }
      try{ if(a==="fa") localStorage.setItem("pcr_cal","fa"); else localStorage.removeItem("pcr_cal"); }catch{}
      msg("system",a==="fa"?"تقویم شمسی و ارقام فارسی فعال شد (برای پیام‌های جدید)":"Gregorian calendar and Latin digits restored","sys");
      return true;
    }

    case "/history": {
      const a=(rest[0]||"").toLowerCase();
      if(a==="off"){ try{localStorage.setItem("pcr_hist_off","1");}catch{} msg("system","chat history saving is OFF (existing saved history is kept; use /history clear to erase it)","sys"); }
      else if(a==="on"){ try{localStorage.removeItem("pcr_hist_off");}catch{} msg("system","chat history saving is ON — messages are stored encrypted on this device","sys"); }
      else if(a==="clear"){ histClear().then(()=>msg("system","saved chat history erased","sys")).catch(()=>msg("system","could not erase history","err")); }
      else msg("system",`history is ${histOn()?"ON":"OFF"} — usage: /history on | off | clear`,"sys");
      return true;
    }

    case "/mute": {
      S.muted=true;
      msg("system","notification sound muted","sys");
      return true;
    }

    case "/unmute": {
      S.muted=false;
      msg("system","notification sound unmuted","sys");
      return true;
    }

    case "/me": {
      if(!rest[0]){ msg("system","usage: /me <action>","err"); return true; }
      sendPublic(restText,true);
      return true;
    }

    case "/msg": case "/query": {
      if(!rest[0] || !rest[1]){ msg("system",`usage: ${cmd} <user> <message>`,"err"); return true; }
      sendDm(rest[0], rest.slice(1).join(" "));
      return true;
    }

    case "/ignore": {
      if(!rest[0]){ msg("system","usage: /ignore <user>","err"); return true; }
      ignoreUser(restText,true);
      return true;
    }

    case "/unignore": {
      if(!rest[0]){ msg("system","usage: /unignore <user>","err"); return true; }
      ignoreUser(restText,false);
      return true;
    }

    case "/away": {
      setAway(restText);
      return true;
    }

    case "/ping": {
      doPing(rest[0]||"");
      return true;
    }

    case "/topic": {
      if(!rest[0]) msg("system",S.topic?`topic: ${S.topic}`:"no topic set","sys");
      else setTopic(restText);
      return true;
    }

    case "/invite": {
      if(!rest[0]){ msg("system","usage: /invite <user>","err"); return true; }
      const target=restText;
      if(!findUser(target)){ msg("system","user not found","err"); return true; }
      msg("system",`invite noted — share the invite code with ${target} to let them join`,"note");
      if(S.role==="host") broadcastControl({type:"invite",by:S.nick,target},"");
      else if(S.role==="peer"&&bootstrapReady()) S.peerData.send(JSON.stringify({type:"invite",target}));
      return true;
    }

    case "/join": case "/room": {
      modal.classList.remove("hide");
      return true;
    }

    case "/kick": {
      if(!rest[0]){ msg("system","usage: /kick <user> [reason]","err"); return true; }
      doKick(rest[0], rest.slice(1).join(" "), false);
      return true;
    }

    case "/ban": {
      if(!rest[0]){ msg("system","usage: /ban <user>","err"); return true; }
      doKick(rest[0], "banned by host", true);
      return true;
    }

    case "/unban": {
      if(!rest[0]){ msg("system","usage: /unban <user>","err"); return true; }
      doUnban(restText);
      return true;
    }

    case "/op": {
      if(!rest[0]){ msg("system","usage: /op <user>","err"); return true; }
      setFlag(restText,"op",true);
      return true;
    }
    case "/deop": {
      if(!rest[0]){ msg("system","usage: /deop <user>","err"); return true; }
      setFlag(restText,"op",false);
      return true;
    }
    case "/voice": {
      if(!rest[0]){ msg("system","usage: /voice <user>","err"); return true; }
      setFlag(restText,"voice",true);
      return true;
    }
    case "/devoice": {
      if(!rest[0]){ msg("system","usage: /devoice <user>","err"); return true; }
      setFlag(restText,"voice",false);
      return true;
    }

    case "/status": {
      const peers = S.role==="host" ? connectedCount() : Math.max(0,(currentRoster().length-1));
      const dcState = S.role==="host" ? "n/a (per-peer)" : (S.peerData?.readyState||"none");
      const meshLine = S.role==="peer" ? `mesh: ${network.getConnectedPeers().length} direct / ${peers} known` : "mesh: n/a (Host connects directly to every peer already)";
      const lines=[
        `role=${S.role||"none"}`,
        `nick=${S.nick||"-"}`,
        `connection=${S.connState}`,
        `path=${$("path").textContent}`,
        `peers=${peers}`,
        `protocol=v${PROTOCOL_VERSION} · signaling=v${SIGNALING_VERSION} · network=${NETWORK_MODE} v${NETWORK_PROTOCOL_VERSION}`,
        `datachannel=${dcState}`,
        meshLine,
        `transfers: sending=${S.outgoingTransfers.size} receiving=${S.incomingFiles.size}`
      ];
      // §21 (review fix): Peer-only bootstrap lifecycle detail — this is
      // what /bootstrap's full trail boils down to at a glance.
      if(S.role==="peer"){
        lines.push(
          `bootstrap=${S.bootstrapState}`,
          `hostHello=${S.bootstrapHostHelloReady?"yes":"no"} · roomKey=${S.bootstrapRoomKeyReady?"yes":"no"} · roster=${S.bootstrapRosterReady?"yes":"no"}`
        );
      }
      sysBlock(lines);
      return true;
    }

    case "/network": {
      // §49: per-peer network diagnostics — never logs/shows secrets,
      // only connection-state metadata.
      if(S.role!=="peer"){
        sysBlock([
          `network mode: ${NETWORK_MODE} (v${NETWORK_PROTOCOL_VERSION})`,
          "as Host you already connect directly to every peer (that IS the mesh edge to each of them) — per-peer mesh diagnostics are only meaningful from a Peer's point of view",
          `connected peers: ${connectedCount()}/${S.peers.size}`
        ]);
        return true;
      }
      const lines=[`network mode: ${NETWORK_MODE} (v${NETWORK_PROTOCOL_VERSION})`];
      const others=currentRoster().filter(u=>u.nick!==S.nick && u.id!=="host");
      if(others.length===0){
        lines.push("no other peers in the room yet");
      }else{
        for(const u of others){
          const st=meshStatusGlyph(u.id);
          const e=meshEntry(u.id);
          const dcState=e?.dc?.readyState||"—";
          const pcState=e?.pc?.connectionState||"—";
          const lastMs=e?.lastActivity?`${Math.max(0,Math.round((Date.now()-e.lastActivity)/1000))}s ago`:"—";
          const reconnectPart = e?.reconnectAttempts ? ` · reconnect attempts=${e.reconnectAttempts}${e.reconnectTimer?" (next retry pending)":""}` : "";
          lines.push(`${st.glyph} ${u.nick} · id=${u.id} · state=${st.title} · dc=${dcState} · pc=${pcState} · last activity=${lastMs}${reconnectPart}`);
        }
      }
      lines.push(`host channel: ${S.peerData?.readyState||"none"}`);
      // §MESH-QUEUE diagnostic: signals still waiting for bootstrapReady()
      // before they can go out (see sendMeshSignal/flushMeshSignalQueue).
      lines.push(`queued mesh signals: ${S.meshSignalQueue.length}`);
      lines.push("a peer behind a restrictive NAT/firewall may show as ⚠/× unless a TURN server is configured; see /bootstrap for the detailed event trail");
      sysBlock(lines);
      return true;
    }

    case "/bootstrap": {
      // §3 (review fix): surfaces the Host<->Peer bootstrap diagnostic
      // trail — role/stage/state only, never secrets (see bootstrapLog()).
      // Useful for telling apart *where* a failed join actually broke:
      // offer never generated, Host never accepted it, signature
      // rejected, ICE failed, DataChannel never opened, or hello/roster
      // never arrived after a technically-successful bootstrap.
      // §ICE-DIAG: slice widened from 30 — per-candidate ICE events now
      // add several entries per attempt, so 30 could truncate before the
      // actual ICE-failure summary at the end.
      if(S.bootstrapLog.length===0){
        sysBlock(["no bootstrap diagnostic entries yet for this session"]);
        return true;
      }
      const lines=S.bootstrapLog.slice(-60).map(e=>{
        const ts=new Date(e.t).toLocaleTimeString();
        const rest=Object.keys(e).filter(k=>k!=="t"&&k!=="stage").map(k=>`${k}=${e[k]}`).join(" ");
        return `[${ts}] ${e.stage}${rest?" — "+rest:""}`;
      });
      sysBlock(lines);
      sysBlock(["tip: the left sidebar's \"Bootstrap Diagnostics\" panel shows live ICE/candidate state and has a \"copy diagnostics\" button with a fuller report"]);
      return true;
    }

    case "/security": {
      sysBlock([
        "── trust model (read this, don't just trust the label) ──",
        `architecture: ${NETWORK_MODE} — the Host coordinates the room (signaling, membership, moderation) but does not relay normal messages; chat/DM/files/voice/typing/reactions travel directly between participants over mesh DataChannels`,
        "transport: WebRTC DataChannel, encrypted with DTLS — always on, automatic, protects data in transit, for every direct link (Host<->Peer and Peer<->Peer alike)",
        "room-wide chat/me messages: end-to-end encrypted (ECDH + HKDF + AES-256-GCM) with a room key — but the Host generates and holds this key, so the Host CAN still read room-wide chat as a genuine room member",
        "private messages (DMs) between two PEERS: encrypted with a key only those two participants can derive, and sent only over their direct mesh channel — the Host is not in the data path for peer-to-peer DMs at all",
        "DMs to/from the Host: naturally readable by the Host, since it's the actual sender or recipient — not a gap",
        "file and voice transfers: NOT yet end-to-end encrypted — only text (chat/me/dm) is, for now; delivered the same way, directly to each recipient",
        "bootstrapping a new Host<->Peer connection: fully manual/offline — invite code, reply code and confirmation code are copy-pasted by you, never sent through any server",
        "forming a direct Peer<->Peer mesh link: signaled live through the Host's already-open channels (SDP/ICE only — the Host coordinates this but never sees or needs to understand the resulting message content)",
        "network: IPv6 only — no STUN, TURN or other third-party server is ever contacted; if two devices have no IPv6 path between them, the peer is shown as unreachable",
        S.role==="host"
          ? `this room's host identity: ${S.hostIdentityFp?formatFingerprint(S.hostIdentityFp):"unavailable — identity generation failed"}`
          : `pinned host identity for this session: ${S.pinnedHostFp?formatFingerprint(S.pinnedHostFp):"none — not connected via a verified invite code"}`,
        `identity persistence: ${S.identityPersisted?"saved locally (survives reload)":"in-memory only for this session"}`,
        `host identity trust: TOFU (trust-on-first-use) keyed by the host's nickname — a mismatch on reconnect triggers a warning`,
        `end-to-end encryption: ${S.roomKey?"active for this session":"not yet established"}`,
        "ICE servers: none (IPv6-only)",
        "internet dependency: none required — a private IPv6 (fdxx) link on the same network works offline too"
      ]);
      return true;
    }

    case "/version": {
      msg("system",`Private Chat Room — IRC-like Client v2.0 (Serverless WebRTC, ${NETWORK_MODE} v${NETWORK_PROTOCOL_VERSION})`,"sys");
      return true;
    }

    case "/time": {
      msg("system",new Date().toString(),"sys");
      return true;
    }

    case "/motd": {
      sysBlock([
        "Private Chat Room",
        "Serverless WebRTC — Direct Mesh",
        "The Host coordinates the room but doesn't relay normal messages.",
        "Participants communicate directly with each other.",
        "The Host distributes participant information and coordinates WebRTC signaling.",
        "This application does not require a central message server.",
        "No external chat server · Manual + mesh-assisted signaling"
      ]);
      return true;
    }

    case "/echo": {
      msg("system",restText,"sys");
      return true;
    }

    case "/reload": {
      location.reload();
      return true;
    }

    case "/cycle": {
      doCycle();
      return true;
    }

    case "/quit": case "/part": case "/leave": {
      doLeave();
      return true;
    }
  }

  return false;
}
