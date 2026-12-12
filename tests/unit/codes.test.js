import { test } from "node:test";
import assert from "node:assert/strict";
import { b64, unb64, packCode, unpackCode, codeFromInput } from "../../js/chat/crypto/encoding-and-codes.js";

const sample = { v: 4, sdp: "v=0\r\no=- 123 2 IN IP6 ::1\r\n".repeat(30), nick: "طاها", n: [1, 2, 3] };

test("b64 / unb64 round-trip (URL-safe, no padding, unicode)", () => {
  const s = b64(sample);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(unb64(s), sample);
});

test("packCode compresses large codes and unpackCode restores them", async () => {
  const packed = await packCode(sample);
  assert.ok(packed.startsWith("~"), "large payloads use the compressed form");
  assert.ok(packed.length < b64(sample).length);
  assert.deepEqual(await unpackCode(packed), sample);
});

test("small payloads stay in the plain form", async () => {
  const small = { a: 1 };
  const packed = await packCode(small);
  assert.equal(packed, b64(small));
  assert.deepEqual(await unpackCode(packed), small);
});

test("codeFromInput accepts a bare code, an invite link or a link with other hashes", () => {
  assert.equal(codeFromInput("  abc def\n"), "abcdef");
  assert.equal(codeFromInput("https://host.example/index.html#j=XYZ123"), "XYZ123");
  assert.equal(codeFromInput("https://host.example/#top"), "top");
  assert.equal(codeFromInput(null), "");
});

test("unpackCode works on an invite link", async () => {
  const packed = await packCode(sample);
  assert.deepEqual(await unpackCode("https://x.test/index.html#j=" + packed), sample);
});
