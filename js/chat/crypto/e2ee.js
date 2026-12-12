/* crypto/e2ee.js
   Application-level end-to-end encryption (ECDH + AES-GCM) */

import { bytesToB64Url, b64UrlToBytes } from "./host-identity.js";
import { randomBytes } from "./auth-proof.js";

/* ---------------- application-level end-to-end encryption ----------------
   WebRTC's DTLS already encrypts data in transit, but the Host still sees
   every plaintext message before relaying it (Host relays for Peer A and
   Peer B are two separate connections — there's no direct Peer-to-Peer
   link in this star topology). This layer adds a second, application-level
   encryption step using each participant's own ephemeral ECDH keypair, so:

     - room-wide chat/me messages are encrypted with a shared room key that
       the Host generates and distributes — the Host CAN still read these
       (it's a genuine room member, and this enables moderation), but they
       are otherwise opaque to anyone else on the network path.
     - private messages between two PEERS are encrypted with a key derived
       directly between those two peers via ECDH. The Host relays the
       ciphertext byte-for-byte without ever holding the key to open it.
     - a DM addressed to/from the Host itself is naturally readable by the
       Host, since it's the actual sender or recipient — that's not a gap,
       that's just the message being for them.

   See the /security command for the honest, explicit version of this. */

const E2EE_DOMAIN = "PRIVATE_CHAT_E2EE_V1";

export async function generateEcdhKeyPair() {
  return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
}

export async function exportEcdhPublicKeyB64(publicKey) {
  const raw = await crypto.subtle.exportKey("raw", publicKey);
  return bytesToB64Url(new Uint8Array(raw));
}

export async function importEcdhPublicKeyB64(b64str) {
  const bytes = b64UrlToBytes(b64str);
  return crypto.subtle.importKey("raw", bytes, { name: "ECDH", namedCurve: "P-256" }, true, []);
}

// sorted so it doesn't matter which side computes it first — both
// participants of a pair always land on the identical domain string
export function e2eeInfoDm(idA, idB) {
  return E2EE_DOMAIN + "|dm-pairwise|" + [String(idA), String(idB)].sort().join(":");
}

export function e2eeInfoRoomWrap(hostId, peerId) {
  return E2EE_DOMAIN + "|room-key-wrap|" + hostId + ":" + peerId;
}

export async function deriveSharedAesKey(myPrivateKey, otherPublicKey, infoStr) {
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: otherPublicKey }, myPrivateKey, 256);
  const hkdfBase = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode(infoStr) },
    hkdfBase,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function aesEncryptJson(key, obj) {
  const iv = randomBytes(12); // fresh nonce every single call — never reuse an IV with the same AES-GCM key
  const pt = new TextEncoder().encode(JSON.stringify(obj));
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, pt);
  return { iv: bytesToB64Url(iv), ciphertext: bytesToB64Url(new Uint8Array(ctBuf)) };
}

export async function aesDecryptJson(key, ivB64, ctB64) {
  const iv = b64UrlToBytes(String(ivB64 || ""));
  const ct = b64UrlToBytes(String(ctB64 || ""));
  const ptBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct); // throws on any tampering/wrong key — caller must catch
  return JSON.parse(new TextDecoder().decode(ptBuf));
}
