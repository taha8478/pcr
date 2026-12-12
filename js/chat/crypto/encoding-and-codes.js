/* crypto/encoding-and-codes.js
   base64 helpers, compressed invite/reply codes, invite links */

import { S } from "../core/state.js";
import { bytesToB64Url, b64UrlToBytes } from "./host-identity.js";

/* ---------------- crypto / encoding helpers ---------------- */

export function b64(obj) {
  const u = new Uint8Array(new TextEncoder().encode(JSON.stringify(obj)));
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64(s) {
  s = String(s || "")
    .trim()
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const u = Uint8Array.from(bin, c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(u));
}

/* ---- compressed codes + invite links ---- */
export async function packCode(obj) {
  const plain = b64(obj);
  try {
    if (typeof CompressionStream === "function") {
      const cs = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      const c = "~" + bytesToB64Url(new Uint8Array(await new Response(cs).arrayBuffer()));
      if (c.length < plain.length) return c;
    }
  } catch {}
  return plain;
}
export function codeFromInput(s) {
  s = String(s || "").trim();
  let i = s.lastIndexOf("#j=");
  if (i >= 0) s = s.slice(i + 3);
  else {
    i = s.lastIndexOf("#");
    if (i >= 0) s = s.slice(i + 1);
  }
  try {
    s = decodeURIComponent(s);
  } catch {}
  return s.replace(/\s+/g, "");
}
export async function unpackCode(s) {
  s = codeFromInput(s);
  if (s[0] === "~") {
    const ds = new Blob([b64UrlToBytes(s.slice(1))])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    return JSON.parse(await new Response(ds).text());
  }
  return unb64(s);
}
export function inviteLink() {
  let base;
  try {
    base = parent.location.href;
  } catch {
    base = location.href;
  }
  return base.split("#")[0] + "#j=" + S.hostCode;
}
