// The phone layout fits, responds to touch, and survives rotation. A narrow
// desktop window must not get it. Set SHOTS to a folder to save screenshots.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = process.env.URL || "http://localhost:5173";
const browser = await chromium.launch({ channel: "msedge" });
const open = async (width, height, touch = true) => {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector("button.primary:enabled");
  await page.waitForSelector("#score svg");
  return page;
};
const phone = async (name, width, height) => {
  const page = await open(width, height);
  const shot = async (label) =>
    process.env.SHOTS &&
    (await page.waitForTimeout(300),
    page.screenshot({ path: `${process.env.SHOTS}/${name}-${label}.png` }));
  // Nothing may stick out sideways or be too small to tap.
  const fits = async (label) => {
    const bad = await page.evaluate(() => {
      const out = [];
      for (const e of document.querySelectorAll(
        ".mobile button, .mobile select, .mobile input:not([hidden])",
      )) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue;
        const text = e.ariaLabel || e.textContent || e.type;
        if (r.left < -1 || r.right > innerWidth + 1) out.push("off: " + text);
        if (e.tagName === "BUTTON" && (r.width < 43 || r.height < 43))
          out.push(`small: ${text} ${r.width}x${r.height}`);
      }
      const a = document.querySelector("article");
      if (a && a.scrollWidth > a.clientWidth + 1) out.push("sheet scrolls");
      if (document.documentElement.scrollWidth > innerWidth) out.push("page");
      return out;
    });
    assert.deepEqual(bad, [], `${name} ${label}`);
    await shot(label);
  };
  const dock = (label) => page.locator(`.dock [aria-label="${label}"]`);
  const close = () => page.locator('[aria-label="Close"]').tap();
  await fits("main");
  for (const sheet of ["Tracks", "Practice", "Sound", "More"]) {
    await dock(sheet).tap();
    await fits(sheet);
    await close();
  }
  await page.locator('header [aria-label="Library"]').tap();
  await fits("Library");
  // Tapping outside the sheet closes it.
  await page.touchscreen.tap(width / 2, 8);
  await page.waitForSelector("[role=dialog]", { state: "detached" });
  await dock("More").tap();
  await page.getByRole("button", { name: "Settings" }).tap();
  await fits("Settings");
  // The playback cursor must not show through an open sheet.
  assert.ok(
    await page.evaluate(() => {
      const c = document.querySelector(".at-cursor-beat");
      c.style.pointerEvents = "auto";
      const r = document.querySelector("article").getBoundingClientRect();
      for (let y = r.top + 5; y < r.bottom; y += 10)
        for (let x = r.left + 2; x < r.right; x += 2)
          if (document.elementFromPoint(x, y) === c) return false;
      c.style.pointerEvents = "";
      return true;
    }),
  );
  await close();
  await dock("More").tap();
  await page.getByRole("button", { name: "Fretboard" }).tap();
  await page.waitForSelector(".board");
  assert.equal(await page.locator("[role=dialog]").count(), 0);
  await shot("fretboard");

  await dock("Tracks").tap();
  await page.locator("article .name").nth(1).tap();
  await page.locator('article [aria-label="Mute Lead Guitar"].on').count();
  await page.locator('article [aria-label="Mute Lead Guitar"]').tap();
  await page.waitForSelector('article [aria-label="Mute Lead Guitar"].on');
  await page.locator("article .wide", { hasText: "Verse" }).tap();
  await page.getByText("Rhythm Guitar · Bar 5/16").waitFor();
  await dock("Practice").tap();
  await page.getByRole("button", { name: "Start at bar 5" }).tap();
  await page.getByRole("button", { name: "End at bar 5" }).tap();
  await close();
  await page.waitForSelector('.dock [aria-label="Loop"].on');
  await dock("Loop").tap();

  await dock("Play").tap();
  const clock = page.locator("#clock");
  await page.waitForFunction(
    () => document.querySelector("#progress").value > 280,
  );
  // Rotating keeps the same score element and keeps playing.
  await page.evaluate(() => (document.querySelector("#score").kept = true));
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => document.querySelector("#score").kept));
  const before = await clock.textContent();
  await page.waitForFunction(
    (t) => document.querySelector("#clock").textContent !== t,
    before,
  );
  await fits("rotated");
  await dock("Pause").tap();
  await dock("Play").waitFor();
  assert.deepEqual(page.errors, []);
  console.log(name, "ok");
};
try {
  await Promise.all([
    phone("phone", 390, 844),
    phone("small", 320, 568),
    (async () => {
      const page = await open(700, 900, false);
      assert.equal(await page.locator(".mobile, .dock").count(), 0);
      assert.ok(await page.locator("nav").isVisible());
      console.log("narrow desktop window keeps desktop layout");
    })(),
    (async () => {
      const page = await open(1180, 820);
      assert.equal(await page.locator(".mobile, .dock").count(), 0);
      if (process.env.SHOTS)
        await page.screenshot({ path: process.env.SHOTS + "/tablet.png" });
      console.log("tablet keeps desktop layout");
    })(),
  ]);
} finally {
  await browser.close();
}
