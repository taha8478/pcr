/* crypto/auth-proof.js
   Random ids, nickname/password helpers, password-derived auth proof
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

function randomBytes(n){
  const a=new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
}

function hex(a){
  return [...a].map(x=>x.toString(16).padStart(2,"0")).join("");
}

function rid(){
  return hex(randomBytes(9)).slice(0,12);
}

function validNick(n){
  n=String(n??"").trim();
  return n.length>0 && [...n].length<=32;
}

function normalizePassword(p){
  return String(p??"");
}

async function deriveAuthKey(password,salt){
  const base=await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password),
    "PBKDF2", false, ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:120000,hash:"SHA-256"},
    base,
    {name:"HMAC",hash:"SHA-256",length:256},
    false,
    ["sign","verify"]
  );
}

async function makeProof(password,salt,message){
  const key=await deriveAuthKey(password,salt);
  const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(message));
  return b64({b:[...new Uint8Array(sig)]});
}

async function verifyProof(password,salt,message,proof){
  try{
    const obj=unb64(proof);
    if(!obj?.b) return false;
    const key=await deriveAuthKey(password,salt);
    return await crypto.subtle.verify(
      "HMAC",key,new Uint8Array(obj.b),new TextEncoder().encode(message)
    );
  }catch{
    return false;
  }
}
