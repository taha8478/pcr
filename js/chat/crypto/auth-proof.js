/* crypto/auth-proof.js
   Random ids, nickname/password helpers, password-derived auth proof */

import { b64, unb64 } from "./encoding-and-codes.js";

export function randomBytes(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
}

export function hex(a) {
  return [...a].map(x => x.toString(16).padStart(2, "0")).join("");
}

export function rid() {
  return hex(randomBytes(9)).slice(0, 12);
}

export function validNick(n) {
  n = String(n ?? "").trim();
  return n.length > 0 && [...n].length <= 32;
}

export function normalizePassword(p) {
  return String(p ?? "");
}

async function deriveAuthKey(password, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 120000, hash: "SHA-256" },
    base,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign", "verify"]
  );
}

export async function makeProof(password, salt, message) {
  const key = await deriveAuthKey(password, salt);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return b64({ b: [...new Uint8Array(sig)] });
}

export async function verifyProof(password, salt, message, proof) {
  try {
    const obj = unb64(proof);
    if (!obj?.b) return false;
    const key = await deriveAuthKey(password, salt);
    return await crypto.subtle.verify("HMAC", key, new Uint8Array(obj.b), new TextEncoder().encode(message));
  } catch {
    return false;
  }
}
