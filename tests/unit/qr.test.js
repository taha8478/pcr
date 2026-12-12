import { test } from "node:test";
import assert from "node:assert/strict";
import { QR } from "../../js/chat/qr/qr-encoder.js";

const at = (r, x, y) => r.matrix[y][x];

test("encode returns a square matrix whose size matches the version (17 + 4·version)", () => {
  for (const text of ["a", "hello world", "x".repeat(100), "y".repeat(1000)]) {
    const r = QR.encode(text);
    assert.equal(r.size, 17 + 4 * r.version);
    assert.equal(r.matrix.length, r.size);
    assert.ok(r.matrix.every(row => row.length === r.size));
  }
});

test("version 1 is used for short text, bigger versions grow with the payload", () => {
  assert.equal(QR.encode("hi").version, 1);
  assert.ok(QR.encode("x".repeat(500)).version > QR.encode("x".repeat(50)).version);
});

test("the three finder patterns are present (7×7 ring with a 3×3 centre)", () => {
  const r = QR.encode("finder patterns");
  for (const [ox, oy] of [
    [0, 0],
    [r.size - 7, 0],
    [0, r.size - 7],
  ]) {
    for (let i = 0; i < 7; i++) {
      assert.equal(at(r, ox + i, oy), 1);
      assert.equal(at(r, ox + i, oy + 6), 1);
      assert.equal(at(r, ox, oy + i), 1);
      assert.equal(at(r, ox + 6, oy + i), 1);
    }
    assert.equal(at(r, ox + 1, oy + 1), 0);
    assert.equal(at(r, ox + 3, oy + 3), 1);
  }
});

test("timing patterns alternate along row 6 and column 6", () => {
  const r = QR.encode("timing");
  for (let i = 8; i < r.size - 8; i++) {
    assert.equal(at(r, i, 6), i % 2 === 0 ? 1 : 0);
    assert.equal(at(r, 6, i), i % 2 === 0 ? 1 : 0);
  }
});

test("encoding is deterministic and unicode-safe", () => {
  const t = "ü🙂طاها";
  assert.deepEqual(QR.encode(t), QR.encode(t));
});

test("too much data returns null instead of throwing", () => {
  assert.equal(QR.encode("z".repeat(5000)), null);
});
