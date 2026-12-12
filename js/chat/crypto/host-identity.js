/* crypto/host-identity.js
   Host identity (ECDSA), trust-on-first-use known hosts, invite-code verification */

import { S } from "../core/state.js";
import { hex } from "./auth-proof.js";

/* ---------------- host identity (ECDSA) ----------------
   There is no certificate authority here — the Host generates a
   persistent local keypair once, and Peers pin its public key on first
   contact (trust-on-first-use), the same trust model SSH uses for host
   keys. This lets a Peer detect "this isn't the same Host I talked to
   last time" without ever touching a server. */

export const SIGNALING_VERSION = 5; // bumped from 4 — invite code/reply code/confirmation code now carry identity fields
const AUTH_DOMAIN = "PRIVATE_CHAT_AUTH_V1";
const HOSTCODE_DOMAIN = "PRIVATE_CHAT_HOSTCODE_V1";
const HOSTANSWER_DOMAIN = "PRIVATE_CHAT_HOSTANS_V1";
const IDENTITY_DB_NAME = "pcr_identity_db";
const IDENTITY_STORE = "keys";
const IDENTITY_KEY_ID = "host_identity_v1";
const KNOWN_HOSTS_KEY = "pcr_known_hosts_v1";

export function bytesToB64Url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64UrlToBytes(str) {
  str = String(str || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

export function formatFingerprint(hexStr) {
  const m = String(hexStr || "")
    .toUpperCase()
    .match(/.{1,4}/g);
  return m ? m.join(":") : "";
}

// domain-separated, versioned transcripts — every security-sensitive
// signature/proof in this app signs one of these, never a bare field
export function hostCodeTranscript(room, nick, salt, challenge, hostFp) {
  return [HOSTCODE_DOMAIN, SIGNALING_VERSION, room, nick, salt, challenge, hostFp].join("|");
}
export function authTranscript(room, pid, nick, challenge, hostFp) {
  return [AUTH_DOMAIN, SIGNALING_VERSION, room, pid, nick, challenge, hostFp || ""].join("|");
}
export function hostAnswerTranscript(room, pid, nick, sdp, hostFp) {
  return [HOSTANSWER_DOMAIN, SIGNALING_VERSION, room, pid, nick, hostFp, sdp].join("|");
}

function openIdentityDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("no indexeddb"));
      return;
    }
    const req = indexedDB.open(IDENTITY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDENTITY_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  const db = await openIdentityDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDENTITY_STORE, "readonly");
    const req = tx.objectStore(IDENTITY_STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openIdentityDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDENTITY_STORE, "readwrite");
    tx.objectStore(IDENTITY_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function exportPublicKeyB64(publicKey) {
  const raw = await crypto.subtle.exportKey("raw", publicKey);
  return bytesToB64Url(new Uint8Array(raw));
}

async function importPublicKeyB64(b64str) {
  const bytes = b64UrlToBytes(b64str);
  return crypto.subtle.importKey("raw", bytes, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
}

export async function fingerprintOfPublicKeyB64(b64str) {
  const bytes = b64UrlToBytes(b64str);
  const hashBuf = await crypto.subtle.digest("SHA-256", bytes);
  return hex(new Uint8Array(hashBuf));
}

export async function signWithIdentity(privateKey, message) {
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(message)
  );
  return bytesToB64Url(new Uint8Array(sig));
}

export async function verifyWithPublicKey(publicKey, message, sigB64) {
  try {
    const sigBytes = b64UrlToBytes(String(sigB64 || ""));
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      sigBytes,
      new TextEncoder().encode(message)
    );
  } catch {
    return false;
  }
}

// loads (or creates, once) this browser's persistent Host identity.
// The private key is generated non-extractable — its raw bytes are never
// exposed to JS at any point — and IndexedDB can store a non-extractable
// CryptoKey directly via structured clone, so it survives reloads without
// ever having been serialized as plaintext key material.
export async function getOrCreateHostIdentity() {
  if (S.hostIdentityKeyPair) return { kp: S.hostIdentityKeyPair, persisted: S.identityPersisted };
  try {
    const stored = await idbGet(IDENTITY_KEY_ID);
    if (stored && stored.publicKey && stored.privateKey) {
      S.hostIdentityKeyPair = stored;
      S.identityPersisted = true;
      return { kp: stored, persisted: true };
    }
  } catch {
    /* IndexedDB unavailable (private browsing, storage disabled, etc.) —
       fall through and use a fresh identity for this session only */
  }
  const kp = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false, // non-extractable private key
    ["sign", "verify"]
  );
  S.hostIdentityKeyPair = kp;
  try {
    await idbSet(IDENTITY_KEY_ID, kp);
    S.identityPersisted = true;
  } catch {
    S.identityPersisted = false; // identity will not survive a page reload, but works fine for this session
  }
  return { kp, persisted: S.identityPersisted };
}

// trust-on-first-use store for Host identities, keyed by the Host's
// chosen nickname (the only stable label available offline). This is
// deliberately public, non-secret bookkeeping — plain localStorage is fine.
function loadKnownHosts() {
  try {
    const raw = localStorage.getItem(KNOWN_HOSTS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

function saveKnownHosts(map) {
  try {
    localStorage.setItem(KNOWN_HOSTS_KEY, JSON.stringify(map));
  } catch {}
}

export function checkKnownHost(nickname, fingerprint) {
  const hosts = loadKnownHosts();
  const key = String(nickname || "")
    .trim()
    .toLowerCase();
  if (!key) return { status: "new" };
  const prev = hosts[key];
  if (!prev) return { status: "new" };
  if (prev === fingerprint) return { status: "match" };
  return { status: "mismatch", previousFp: prev };
}

export function trustHost(nickname, fingerprint) {
  const key = String(nickname || "")
    .trim()
    .toLowerCase();
  if (!key) return;
  const hosts = loadKnownHosts();
  hosts[key] = fingerprint;
  saveKnownHosts(hosts);
}

// verifies a received invite code is self-consistent: its declared
// fingerprint really matches its declared public key, and its signature
// really was produced by the matching private key. This alone doesn't
// prove trustworthiness (anyone can generate a keypair) — it only proves
// "whoever wrote this code controls the private key for the identity it
// claims". Trust itself comes from the TOFU check afterward.
export async function verifyHostCode(room) {
  if (!room.identPub || !room.identFp || !room.sig) {
    return {
      ok: false,
      reason:
        "this invite code is missing identity fields — it may be from an older/incompatible version of this app",
    };
  }
  const computedFp = await fingerprintOfPublicKeyB64(room.identPub);
  if (computedFp !== room.identFp) {
    return {
      ok: false,
      reason:
        "the invite code's fingerprint doesn't match its own public key — it's corrupted or was tampered with",
    };
  }
  let pubKey;
  try {
    pubKey = await importPublicKeyB64(room.identPub);
  } catch {
    return { ok: false, reason: "could not read the host public key in this invite code" };
  }
  const transcript = hostCodeTranscript(room.room, room.nick, room.salt, room.challenge, room.identFp);
  const sigOk = await verifyWithPublicKey(pubKey, transcript, room.sig);
  if (!sigOk) {
    return {
      ok: false,
      reason: "the invite code's signature is invalid — it's corrupted or was tampered with",
    };
  }
  return { ok: true, pubKey, fingerprint: room.identFp };
}
