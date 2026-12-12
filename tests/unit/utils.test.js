import { test } from "node:test";
import assert from "node:assert/strict";
import { esc, linkify, humanSize, isSafeMid, sanitizeReplyTo } from "../../js/chat/core/utils.js";

test("esc escapes every HTML-significant character", () => {
  assert.equal(
    esc(`<img src=x onerror="a('b')">&`),
    "&lt;img src=x onerror=&quot;a(&#039;b&#039;)&quot;&gt;&amp;"
  );
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
  assert.equal(esc(42), "42");
});

test("linkify turns http(s) URLs into safe links (apply it to already-escaped text)", () => {
  const out = linkify(esc("see https://example.com/a?b=1 now"));
  assert.match(out, /<a href="https:\/\/example\.com\/a\?b=1" target="_blank" rel="noopener noreferrer">/);
  assert.equal(linkify("no links here"), "no links here");
  assert.doesNotMatch(linkify(esc('https://x.test/"onmouseover="alert(1)')), /onmouseover="/);
});

test("humanSize", () => {
  assert.equal(humanSize(0), "0 B");
  assert.equal(humanSize(1023), "1023 B");
  assert.equal(humanSize(1536), "1.5 KB");
  assert.equal(humanSize(5 * 1024 * 1024), "5.0 MB");
  assert.equal(humanSize("junk"), "0 B");
});

test("isSafeMid", () => {
  assert.equal(isSafeMid("a1B2"), true);
  assert.equal(isSafeMid(""), false);
  assert.equal(isSafeMid("a b"), false);
  assert.equal(isSafeMid(null), false);
});

test("sanitizeReplyTo keeps a short nick + snippet and rejects junk", () => {
  assert.equal(sanitizeReplyTo(null), null);
  assert.equal(sanitizeReplyTo("x"), null);
  assert.equal(sanitizeReplyTo({ nick: "", text: "hi" }), null);
  const r = sanitizeReplyTo({ nick: "n".repeat(100), text: "t".repeat(1000) });
  assert.equal(r.nick.length, 32);
  assert.ok(r.text.length < 1000);
});
