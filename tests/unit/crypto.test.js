import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateEcdhKeyPair,
  exportEcdhPublicKeyB64,
  importEcdhPublicKeyB64,
  deriveSharedAesKey,
  aesEncryptJson,
  aesDecryptJson,
} from "../../js/chat/crypto/e2ee.js";
import { makeProof, verifyProof, rid, hex, validNick } from "../../js/chat/crypto/auth-proof.js";

test("two parties derive the same AES key and can read each other's messages", async () => {
  const a = await generateEcdhKeyPair();
  const b = await generateEcdhKeyPair();
  const keyA = await deriveSharedAesKey(
    a.privateKey,
    await importEcdhPublicKeyB64(await exportEcdhPublicKeyB64(b.publicKey)),
    "room"
  );
  const keyB = await deriveSharedAesKey(
    b.privateKey,
    await importEcdhPublicKeyB64(await exportEcdhPublicKeyB64(a.publicKey)),
    "room"
  );
  const payload = { text: "سلام 👋", n: [1, 2, 3] };
  const enc = await aesEncryptJson(keyA, payload);
  assert.deepEqual(await aesDecryptJson(keyB, enc.iv, enc.ciphertext), payload);
});

test("a third party with a different key cannot decrypt", async () => {
  const a = await generateEcdhKeyPair();
  const b = await generateEcdhKeyPair();
  const eve = await generateEcdhKeyPair();
  const keyAB = await deriveSharedAesKey(a.privateKey, b.publicKey, "room");
  const keyEve = await deriveSharedAesKey(eve.privateKey, b.publicKey, "room");
  const enc = await aesEncryptJson(keyAB, { secret: 1 });
  await assert.rejects(() => aesDecryptJson(keyEve, enc.iv, enc.ciphertext));
});

test("a different context string gives a different key", async () => {
  const a = await generateEcdhKeyPair();
  const b = await generateEcdhKeyPair();
  const k1 = await deriveSharedAesKey(a.privateKey, b.publicKey, "one");
  const k2 = await deriveSharedAesKey(a.privateKey, b.publicKey, "two");
  const enc = await aesEncryptJson(k1, { x: 1 });
  await assert.rejects(() => aesDecryptJson(k2, enc.iv, enc.ciphertext));
});

test("password proof verifies only with the same password, salt and message", async () => {
  const salt = "salt-123";
  const proof = await makeProof("pw", salt, "hello");
  assert.equal(await verifyProof("pw", salt, "hello", proof), true);
  assert.equal(await verifyProof("wrong", salt, "hello", proof), false);
  assert.equal(await verifyProof("pw", salt, "other message", proof), false);
  assert.equal(await verifyProof("pw", "other salt", "hello", proof), false);
  assert.equal(await verifyProof("pw", salt, "hello", "not-a-proof"), false);
});

test("rid / hex / validNick", () => {
  assert.match(rid(), /^[0-9a-f]{12}$/);
  assert.notEqual(rid(), rid());
  assert.equal(hex(new Uint8Array([0, 15, 255])), "000fff");
  assert.equal(validNick("ok"), true);
  assert.equal(validNick(""), false);
});
