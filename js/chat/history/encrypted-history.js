/* history/encrypted-history.js
   Encrypted local chat history (AES-GCM, key kept in IndexedDB)
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---- v5: encrypted local chat history (AES-GCM, non-extractable key in IndexedDB) ---- */
const HIST_MAX=500;
let histDbP=null;
const idbReq=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
function histOn(){ try{return localStorage.getItem("pcr_hist_off")!=="1";}catch{return true;} }
function histDb(){
  return histDbP||(histDbP=new Promise((res,rej)=>{
    const r=indexedDB.open("pcr_history_v1",1);
    r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore("k");d.createObjectStore("log",{autoIncrement:true});};
    r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);
  }));
}
async function histKey(){
  const db=await histDb();
  let k=await idbReq(db.transaction("k").objectStore("k").get("key"));
  if(!k){
    k=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    try{ await idbReq(db.transaction("k","readwrite").objectStore("k").add(k,"key")); }
    catch{ k=await idbReq(db.transaction("k").objectStore("k").get("key")); }
  }
  return k;
}
async function histSave(n,t,self,replyTo,mid){
  if(!histOn()||histRestoring) return;
  try{
    const key=await histKey(), iv=crypto.getRandomValues(new Uint8Array(12));
    const rec={n:String(n),t:String(t),s:!!self,r:(replyTo&&replyTo.nick)?{nick:String(replyTo.nick),text:String(replyTo.text||"").slice(0,200)}:null,m:mid||null,ts:Date.now()};
    const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(rec)));
    const db=await histDb(), tx=db.transaction("log","readwrite"), st=tx.objectStore("log");
    st.add({iv,ct});
    const cnt=await idbReq(st.count());
    let over=cnt-HIST_MAX;
    if(over>0){ const c=st.openCursor(); c.onsuccess=()=>{const cur=c.result; if(cur&&over-->0){cur.delete();cur.continue();}}; }
  }catch{}
}
async function histClear(){
  const db=await histDb();
  await idbReq(db.transaction("log","readwrite").objectStore("log").clear());
}
async function histRestore(){
  if(!histOn()) return;
  try{
    const db=await histDb();
    const rows=await idbReq(db.transaction("log").objectStore("log").getAll());
    if(!rows.length) return;
    const key=await histKey(), items=[];
    for(const r of rows){
      try{ items.push(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:r.iv},key,r.ct)))); }catch{}
    }
    if(!items.length) return;
    const pre=[...chat.children];
    histRestoring=true;
    try{ for(const it of items) msg(it.n,it.t,"message",it.s,it.r,it.m); }
    finally{ histRestoring=false; }
    const sep=document.createElement("div"); sep.className="daysep";
    const lb=document.createElement("span");
    lb.textContent="saved history · "+new Date(items[items.length-1].ts).toLocaleDateString(pcrLoc(true));
    sep.appendChild(lb); chat.appendChild(sep);
    for(const el of pre) chat.appendChild(el);
    lastDayKey="";
    newCount=0; pinned=true; stickBottom();
  }catch{}
}
setTimeout(histRestore,0);
