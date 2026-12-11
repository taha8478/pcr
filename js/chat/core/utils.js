/* core/utils.js
   Small helpers: linkify, escaping, time, reply snippets, ids, sizes, language attribute, picker html
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

function linkify(h){return h.replace(/\bhttps?:\/\/[^\s<>"']+/g,u=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);}

function esc(x){
  return String(x ?? "").replace(/[&<>"']/g, m => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
  }[m]));
}

function pcrFa(){ try{return localStorage.getItem("pcr_cal")==="fa";}catch{return false;} }
function pcrLoc(d){ return pcrFa()?(d?"fa-IR-u-ca-persian":"fa-IR"):[]; }
function now(){
  return new Date().toLocaleTimeString(pcrLoc(), {hour:"2-digit",minute:"2-digit"});
}

function replySnippet(text){
  text=String(text||"");
  return text.length>80 ? text.slice(0,80)+"…" : text;
}

// strip an incoming replyTo down to plain {nick,text} so a peer can't
// smuggle extra fields through the relay
function sanitizeReplyTo(r){
  if(!r || typeof r!=="object") return null;
  const nick=String(r.nick||"").slice(0,32);
  const text=replySnippet(r.text);
  if(!nick) return null;
  return {nick,text};
}

// message ids are used as DOM lookup keys and inside CSS attribute
// selectors — keep them to a known-safe charset regardless of where they
// came from (our own rid(), or a value relayed from another peer)
function isSafeMid(x){
  return typeof x==="string" && /^[a-z0-9]{1,40}$/i.test(x);
}
function safeMid(x){
  return isSafeMid(x) ? x : rid();
}

function humanSize(n){
  n=Number(n)||0;
  if(n<1024) return n+" B";
  if(n<1024*1024) return (n/1024).toFixed(1)+" KB";
  return (n/1024/1024).toFixed(1)+" MB";
}

function langAttr(x){ x=String(x==null?"":x); return (/[\u0600-\u06FF]/.test(x)&&/[پچژگکی]/.test(x))?' lang="fa"':""; }

function pickerHtml(){
  return `<div class="picker hidden">${REACTION_EMOJIS.map(e=>`<button type="button" class="emoji-opt" data-emoji="${e}">${e}</button>`).join("")}</div>`;
}

function bfootHtml(mid){
  return `<div class="bfoot">${mid?`<button type="button" class="react-btn">react</button>`:""}<span class="btime">${now()}</span></div>`;
}
