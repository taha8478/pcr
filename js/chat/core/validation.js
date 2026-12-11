/* core/validation.js
   Centralised validation + sanitising of everything a remote peer sends (packets, nicknames, MIME, filenames, file hashes, replay cache)
   (part of the chat window — all chat scripts share one global scope and must load in the order listed in chat.html) */
"use strict";

/* ---------------- centralized packet / input validation ----------------
   Every message arriving over a datachannel is untrusted input, from a
   peer we may not fully trust (or a bug on their end). These helpers are
   the single place that decides whether a field is well-formed; nothing
   downstream should assume a field is safe just because it parsed as JSON. */

function isPlainObject(x){
  return x!==null && typeof x==="object" && !Array.isArray(x);
}

function validatePacket(m){
  return isPlainObject(m) && typeof m.type==="string" && m.type.length>0 && m.type.length<=32;
}

function validateMessageId(id){
  return isSafeMid(id);
}

function validateNickname(n){
  return validNick(n);
}

const SAFE_MIME_GENERIC = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i;
const SAFE_IMAGE_MIME = /^image\/(png|jpe?g|gif|webp|bmp|x-icon)$/i;
const SAFE_VIDEO_MIME = /^video\/(mp4|webm|ogg|quicktime)$/i;
const SAFE_AUDIO_MIME = /^audio\/(mpeg|mp3|wav|wave|x-wav|ogg|webm|aac|flac|x-m4a|mp4|3gpp)$/i;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

// never trust a remote-supplied MIME type enough to embed it — anything
// outside the strict whitelist above renders as a plain download link
// instead of an <img>/<video>/<audio> element (closes off e.g. SVG-with-script
// shenanigans via a mislabeled image/* type)
function sanitizeMime(mime){
  mime=String(mime||"").trim().toLowerCase();
  if(!SAFE_MIME_GENERIC.test(mime) || mime.length>100) return "application/octet-stream";
  return mime;
}

function sanitizeFilename(name){
  name=String(name??"file").replace(/[\/\\]/g,"_").replace(/[\x00-\x1f\x7f]/g,"").trim();
  if(!name) name="file";
  return name.slice(0,200);
}

function validateFileMetadata(info){
  if(!info) return false;
  const {name,mime,size,totalChunks}=info;
  if(typeof name!=="string" || name.length===0 || name.length>200) return false;
  if(typeof mime!=="string" || mime.length===0 || mime.length>100) return false;
  if(!Number.isFinite(size) || size<0 || size>MAX_FILE_BYTES) return false;
  if(!Number.isInteger(totalChunks) || totalChunks<1 || totalChunks>MAX_FILE_CHUNKS) return false;
  return true;
}

function validateChunk(index,data,totalChunks){
  const idx=Number(index);
  if(!Number.isInteger(idx) || idx<0 || idx>=totalChunks) return false;
  if(typeof data!=="string" || data.length===0 || data.length>FILE_CHUNK_CHARS+8) return false;
  if(!BASE64_RE.test(data)) return false;
  return true;
}

function validateTransferId(id){
  return isSafeMid(id);
}

// §FILE-INTEGRITY: a file-start's declared hash must be exactly a
// lowercase-or-uppercase 64-hex-char SHA-256 digest — anything else is
// either not a real hash or an attempt to smuggle something odd through
// a field we're about to compare byte-for-byte later.
const SHA256_HEX_RE=/^[0-9a-f]{64}$/i;
function isValidFileHash(h){
  return typeof h==="string" && SHA256_HEX_RE.test(h);
}

// Hashes the reassembled base64 payload the same way sendFile() hashes
// the original file bytes (see sha256HexOfArrayBuffer below) so the two
// can be compared directly: decode base64 -> raw bytes -> SHA-256 -> hex.
async function sha256HexOfBase64(b64str){
  const bin=atob(b64str);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return hex(new Uint8Array(digest));
}

async function sha256HexOfArrayBuffer(buf){
  const digest=await crypto.subtle.digest("SHA-256",buf);
  return hex(new Uint8Array(digest));
}

// bounded FIFO set — rejects a repeated message id (replay of a captured
// packet, or a relay bug) without ever growing without limit
function makeReplayCache(maxSize){
  const seen=new Set();
  const order=[];
  return {
    has(id){ return seen.has(id); },
    add(id){
      if(seen.has(id)) return;
      seen.add(id);
      order.push(id);
      if(order.length>maxSize){
        const old=order.shift();
        seen.delete(old);
      }
    }
  };
}
