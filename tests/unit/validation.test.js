import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validatePacket,
  validateMessageId,
  validateNickname,
  sanitizeMime,
  sanitizeFilename,
  validateFileMetadata,
  isValidFileHash,
  makeReplayCache,
  SAFE_IMAGE_MIME,
} from "../../js/chat/core/validation.js";

test("validatePacket accepts only objects with a short string type", () => {
  assert.equal(validatePacket({ type: "msg" }), true);
  assert.equal(validatePacket({ type: "" }), false);
  assert.equal(validatePacket({ type: "x".repeat(33) }), false);
  assert.equal(validatePacket({ type: 5 }), false);
  assert.equal(validatePacket(null), false);
  assert.equal(validatePacket([]), false);
  assert.equal(validatePacket("msg"), false);
});

test("message ids are short alphanumeric strings", () => {
  assert.equal(validateMessageId("abc123"), true);
  assert.equal(validateMessageId("a".repeat(41)), false);
  assert.equal(validateMessageId("../x"), false);
  assert.equal(validateMessageId(12), false);
});

test("nicknames: 1–32 characters after trimming", () => {
  assert.equal(validateNickname("Alice"), true);
  assert.equal(validateNickname("  "), false);
  assert.equal(validateNickname("x".repeat(33)), false);
  assert.equal(validateNickname("طاها"), true);
});

test("sanitizeMime never lets a dangerous type through as an embeddable type", () => {
  assert.match(sanitizeMime("image/png"), SAFE_IMAGE_MIME);
  assert.doesNotMatch(sanitizeMime("image/svg+xml"), SAFE_IMAGE_MIME);
  assert.doesNotMatch(sanitizeMime('text/html"><script>'), /[<>"]/);
});

test("sanitizeFilename strips path separators and control characters", () => {
  assert.equal(sanitizeFilename("../a/b.txt"), ".._a_b.txt");
  assert.equal(sanitizeFilename("a\\b"), "a_b");
  assert.equal(sanitizeFilename("a\u0000b\u001f.png"), "ab.png");
  assert.equal(sanitizeFilename("   "), "file");
  assert.equal(sanitizeFilename(null), "file");
  assert.equal(sanitizeFilename("x".repeat(500)).length, 200);
});

test("validateFileMetadata enforces size and chunk limits", () => {
  const ok = { name: "a.png", mime: "image/png", size: 1000, totalChunks: 1 };
  assert.equal(validateFileMetadata(ok), true);
  assert.equal(validateFileMetadata({ ...ok, name: "" }), false);
  assert.equal(validateFileMetadata({ ...ok, size: -1 }), false);
  assert.equal(validateFileMetadata({ ...ok, size: Infinity }), false);
  assert.equal(validateFileMetadata({ ...ok, totalChunks: 0 }), false);
  assert.equal(validateFileMetadata({ ...ok, totalChunks: 1.5 }), false);
  assert.equal(validateFileMetadata({ ...ok, size: 10 ** 12 }), false);
  assert.equal(validateFileMetadata(null), false);
});

test("file hashes must be 64 hex characters", () => {
  assert.equal(isValidFileHash("a".repeat(64)), true);
  assert.equal(isValidFileHash("g".repeat(64)), false);
  assert.equal(isValidFileHash("a".repeat(63)), false);
  assert.equal(isValidFileHash(undefined), false);
});

test("replay cache remembers ids and forgets the oldest beyond its size", () => {
  const cache = makeReplayCache(2);
  cache.add("a");
  cache.add("b");
  assert.equal(cache.has("a"), true);
  cache.add("c");
  assert.equal(cache.has("a"), false);
  assert.equal(cache.has("b"), true);
  assert.equal(cache.has("c"), true);
});
