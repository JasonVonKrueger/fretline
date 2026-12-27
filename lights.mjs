// Fretboard and piano must light exactly the notes in the score.
import { chromium } from "playwright";
import * as at from "@coderline/alphatab";
import assert from "node:assert/strict";
import { parse, demo } from "./engine.ts";
globalThis.alphaTab = at;
const score = parse(demo);
const names = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
const beats = (track, bar) =>
  score.tracks[track].staves[0].bars[bar].voices[0].beats;
const frets = (beat, track) =>
  beat.notes
    .map(
      (n) =>
        score.tracks[track].staves[0].tuning.length - n.string + ":" + n.fret,
    )
    .sort()
    .join(" ");
const keys = (...list) =>
  [...new Set(list.flatMap((b) => b.notes).map((n) => n.realValue))]
    .sort((a, b) => a - b)
    .map((v) => names[v % 12])
    .join(" ");
const browser = await chromium.launch({ channel: "msedge" });
// What is lit now: "row:fret" on the fretboard, note names on the piano.
const read = () => {
  const rows = [...document.querySelectorAll(".board > div")];
  return rows
    .flatMap((r, i) =>
      [...r.children].flatMap((c, j) =>
        c.classList.contains("on")
          ? [rows.length > 1 ? i + ":" + j : c.textContent]
          : [],
      ),
    )
    .join(" ");
};
const open = async (
  key,
  options = { viewport: { width: 1280, height: 800 } },
) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto(process.env.URL || "http://localhost:5180");
  await page.waitForSelector("button.primary:enabled");
  await page.waitForSelector("#score svg");
  await page.keyboard.press(key);
  await page.waitForSelector(".board");
  return page;
};
const lit = (page, want, label) =>
  page
    .waitForFunction(`(${read})() === ${JSON.stringify(want)}`, null, {
      timeout: 4000,
    })
    .catch(async () =>
      assert.fail(
        `${label}: want "${want}", got "${await page.evaluate(read)}"`,
      ),
    );
// Play from the start and collect each change until `n` have been seen.
const play = async (page, n) => {
  await page.evaluate((read) => {
    const f = eval("(" + read + ")");
    window.seen = [];
    let last;
    new MutationObserver(() => {
      const now = f();
      const ids = [...document.querySelectorAll(".board .on")];
      if (now !== last || ids.some((e) => !e.old)) seen.push(now);
      ids.forEach((e) => (e.old = true));
      last = now;
    }).observe(document.querySelector(".board"), {
      subtree: true,
      childList: true,
      attributes: true,
    });
  }, read.toString());
  await page.keyboard.press(" ");
  await page.waitForFunction((n) => seen.length >= n, n);
  await page.keyboard.press(" ");
  return page.evaluate((n) => seen.slice(0, n), n);
};
// The first note is already lit before playing, so it may not be reported.
const follows = (seen, want) => {
  const from = seen.every((s, i) => s === want[i]) ? 0 : 1;
  assert.deepEqual(seen, want.slice(from, from + seen.length));
};
const lead = [0, 1].flatMap((bar) => beats(0, bar));
const track = (page, i) => page.locator("aside .name").nth(i).click();
try {
  await Promise.all([
    (async () => {
      const page = await open("b");
      await lit(page, frets(lead[0], 0), "fretboard when opened");
      await page.keyboard.press("ArrowRight");
      await lit(page, frets(lead[8], 0), "fretboard after moving a bar");
      await page.mouse.click(810, 330); // Somewhere in bar 3 of the score.
      await page.getByText("3/16 ·").waitFor();
      assert.ok(
        beats(0, 2).some((b) => frets(b, 0)) && (await page.evaluate(read)),
      );
      await page.keyboard.press("Home");
      await lit(page, frets(lead[0], 0), "fretboard back at the start");
      const seen = await play(page, 11);
      follows(
        seen,
        lead.map((b) => frets(b, 0)),
      );
      console.log("fretboard follows every note");
    })(),
    (async () => {
      const page = await open("p");
      await lit(page, keys(lead[0]), "piano when opened");
      const seen = await play(page, 11);
      follows(
        seen,
        lead.map((b) => keys(b)),
      );
      console.log("piano follows every note");
    })(),
    (async () => {
      const page = await open("p");
      await track(page, 2);
      await lit(page, keys(beats(2, 0)[0]), "low bass note on piano");
      const seen = await play(page, 3);
      follows(
        seen,
        beats(2, 0).map((b) => keys(b)),
      );
      console.log("bass notes light and rests go dark");
    })(),
    (async () => {
      const page = await open("p");
      await page.locator("aside [aria-label=Visibility]").nth(1).click();
      await lit(page, keys(lead[0], beats(1, 0)[0]), "two tracks on piano");
      await page.keyboard.press("b");
      await lit(page, frets(beats(1, 0)[0], 1), "chord on fretboard");
      console.log("piano shows all visible tracks");
    })(),
    (async () => {
      const page = await open("p", {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press(" ");
      for (let i = 0; i < 20; i++) {
        await page.waitForTimeout(100);
        assert.ok(
          await page.evaluate(() => {
            const r = document
              .querySelector(".board .on")
              ?.getBoundingClientRect();
            return !r || (r.left >= -1 && r.right <= innerWidth + 1);
          }),
        );
      }
      console.log("lit keys stay in view on a phone");
    })(),
  ]);
} finally {
  await browser.close();
}
