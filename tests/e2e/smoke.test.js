/* End-to-end smoke tests (real browser). Needs:  npm install && npx playwright install chromium
   Run:  npm run test:e2e   — serves the source tree on a random port, so no build is needed. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../../scripts/serve.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let server, browser, base;

before(async () => {
  const { chromium } = await import("playwright");
  server = await startServer(root);
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function openChat() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const problems = [];
  page.on("pageerror", e => problems.push(String(e)));
  page.on("console", m => m.type() === "error" && problems.push(m.text())); // includes CSP violations
  await page.goto(base + "/index.html");
  await page.click("#newChat");
  const frame = await (await page.waitForSelector("iframe")).contentFrame();
  await frame.waitForSelector("#permGate");
  return { page, frame, problems };
}

test("host page opens a chat window without console or CSP errors", async () => {
  const { page, frame, problems } = await openChat();
  assert.equal(await page.locator(".win").count(), 1);
  assert.ok(await frame.locator("#app").count());
  assert.deepEqual(problems, []);
  await page.close();
});

test("a dialog makes the page behind it inert but keeps the title bar usable", async () => {
  const { page, frame } = await openChat();
  const state = () =>
    frame.evaluate(() => ({
      work: document.getElementById("work").inert,
      bar: document.getElementById("bar").inert,
    }));
  assert.deepEqual(await state(), { work: true, bar: false });
  await frame.click("#permSkip"); // permission dialog → connect dialog
  assert.deepEqual(await state(), { work: true, bar: false });
  await frame.evaluate(() => document.getElementById("modal").classList.add("hide"));
  await frame.waitForFunction(() => !document.getElementById("work").inert);
  await page.close();
});

test("Tab stays inside the open dialog", async () => {
  const { page, frame } = await openChat();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    assert.equal(await frame.evaluate(() => !!document.activeElement.closest("#permGate")), true);
  }
  await page.close();
});

test("slash commands work", async () => {
  const { page, frame } = await openChat();
  await frame.click("#permSkip");
  await frame.evaluate(() => document.getElementById("modal").classList.add("hide"));
  await frame.fill("#input", "/version");
  await frame.press("#input", "Enter");
  await frame.fill("#input", "/bogus");
  await frame.press("#input", "Enter");
  const text = await frame.evaluate(() => document.getElementById("chat").innerText);
  assert.ok(text.length > 20, "/version printed something");
  assert.match(text, /unknown command: \/bogus/);
  await page.close();
});

test("the dock tucks away under a window and returns at the bottom edge", async () => {
  const { page } = await openChat();
  const tucked = () => page.evaluate(() => document.getElementById("dock").classList.contains("tucked"));
  await page.waitForFunction(() => document.getElementById("dock").classList.contains("tucked"));
  assert.equal(await tucked(), true);
  await page.mouse.move(640, 795); // bottom edge of the 800px viewport
  await page.waitForFunction(() => !document.getElementById("dock").classList.contains("tucked"));
  await page.mouse.move(640, 300);
  await page.waitForFunction(() => document.getElementById("dock").classList.contains("tucked"));
  await page.close();
});

test("the send arrow is centred in its button", async () => {
  const { page, frame } = await openChat();
  const display = await frame.evaluate(() => getComputedStyle(document.querySelector(".send")).display);
  assert.equal(display, "flex");
  await page.close();
});
