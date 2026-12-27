// Two tabs sharing one library must not lose each other's changes.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext();
  context.setDefaultTimeout(15000);
  const errors = [];
  const url = process.env.URL || "http://localhost:5180";
  const tab = async () => {
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(url);
    await page.waitForSelector("header .primary:enabled");
    return page;
  };
  const tex = (title) => `\\title "${title}"\n.\n:4 0.6 1.6 2.6 3.6`;
  const send = (page, title) =>
    page.setInputFiles("#files", {
      name: title + ".alphatex",
      mimeType: "text/plain",
      buffer: Buffer.from(tex(title)),
    });
  const opened = (page, title) =>
    page.waitForSelector(`.strip b:text-is("${title}")`);
  const row = (page, title) =>
    page.locator("[role=dialog] .row", { hasText: title });
  const library = (page) => page.locator('header [aria-label="Library"]').click();
  // Raw database access, bypassing the app.
  const stored = (page) =>
    page.evaluate(
      () =>
        new Promise((done, fail) => {
          const r = indexedDB.open("keyval-store");
          r.onerror = fail;
          r.onsuccess = () => {
            const s = r.result.transaction("keyval").objectStore("keyval");
            const keys = s.getAllKeys(),
              values = s.getAll();
            values.onsuccess = () => {
              r.result.close();
              done(
                keys.result.map((key, i) => {
                  const { data, ...rest } = values.result[i];
                  return { key, bytes: data?.length, ...rest };
                }),
              );
            };
          };
        }),
    );
  const names = async (page) => (await stored(page)).map((s) => s.name).sort();

  // Start from a library in the old single-array format.
  const seed = await context.newPage();
  await seed.goto(url + "/icon.svg");
  await seed.evaluate(
    (songs) =>
      new Promise((done, fail) => {
        const r = indexedDB.open("keyval-store");
        r.onupgradeneeded = () => r.result.createObjectStore("keyval");
        r.onerror = fail;
        r.onsuccess = () => {
          const t = r.result.transaction("keyval", "readwrite");
          for (const s of songs) s.data = new TextEncoder().encode(s.data);
          t.objectStore("keyval").put(songs, "songs");
          t.oncomplete = () => (r.result.close(), done());
        };
      }),
    ["Old One", "Old Two"].map((name, i) => ({
      id: "old" + i,
      name,
      file: name,
      fav: !i,
      last: 2 - i,
      data: tex(name),
    })),
  );
  await seed.close();
  const a = await tab();
  const b = await tab();
  let songs = await stored(a);
  assert.deepEqual(songs.map((s) => s.key), ["song:old0", "song:old1"]);
  assert.equal(songs[0].fav, true);
  assert.ok(songs.every((s) => s.bytes));
  console.log("old library migrated");

  // The original bug: B imports, then A saves.
  await send(b, "From B");
  await opened(b, "From B");
  await a.keyboard.press("m");
  await send(a, "From A");
  await opened(a, "From A");
  await b.keyboard.press("m");
  const four = ["From A", "From B", "Old One", "Old Two"];
  await b.waitForTimeout(300);
  assert.deepEqual(await names(a), four);
  console.log("imports in both tabs kept");

  // Both libraries update without a reload.
  await library(a);
  await library(b);
  await row(a, "From B").waitFor();
  await row(b, "From A").waitFor();

  // B favorites the song A has open; A's practice saves must not undo it.
  await row(b, "From A").getByLabel("Favorite").click();
  await row(a, "From A").locator('[aria-label="Favorite"].on').waitFor();
  await a.keyboard.press("Escape");
  await a.locator("[role=dialog] h2 button").click();
  await a.keyboard.press("l");
  await a.waitForTimeout(300);
  songs = await stored(a);
  const mine = songs.find((s) => s.name === "From A");
  assert.equal(mine.fav, true);
  assert.equal(mine.practice.loop, true);
  console.log("favorite and practice data both kept");

  // B opens the song after A practiced it, and sees A's loop.
  await row(b, "From A").locator("button").nth(1).click();
  await opened(b, "From A");
  await b.waitForSelector("header .primary:enabled");
  await b.waitForSelector('header [aria-label="Loop (L)"].on');
  console.log("latest practice data loaded on open");

  // A removal in B sticks, even for the song open in A.
  await library(a);
  await row(a, "Old Two").locator("button").nth(1).click();
  await opened(a, "Old Two");
  await library(b);
  await row(b, "Old Two").getByText("×").click();
  await a.waitForTimeout(300);
  await a.keyboard.press("l");
  await a.waitForTimeout(300);
  assert.deepEqual(await names(a), ["From A", "From B", "Old One"]);
  console.log("removal kept");

  // Restoring a backup in B replaces the library for both tabs.
  const download = b.waitForEvent("download");
  await b.getByText("Export backup").click();
  const path = await (await download).path();
  await send(a, "Extra");
  await opened(a, "Extra");
  await b.setInputFiles('[role=dialog] input[accept=".json"]', path);
  await a.getByText("removed in another tab").waitFor();
  await a.keyboard.press("m");
  await a.waitForTimeout(300);
  assert.deepEqual(await names(a), ["From A", "From B", "Old One"]);
  assert.ok((await stored(a)).every((s) => s.bytes));
  console.log("backup restored");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
