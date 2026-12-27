// A custom sound font loads, persists, survives a bad file, and can be removed.
// Pass font paths to try others: node fonts.mjs ~/Downloads/some.sf3
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { basename } from "node:path";
import { readFileSync } from "node:fs";
const paths = process.argv.slice(2);
if (!paths.length)
  paths.push("node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf3");
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const idle = () =>
    page.waitForSelector('[aria-label="Sound font file"]:enabled');
  const start = async () => {
    await page.goto(process.env.URL || "http://localhost:5180");
    await page.waitForSelector("header .primary:enabled");
    await page.getByRole("button", { name: "Sound", exact: true }).click();
    await idle();
  };
  const input = page.locator('[aria-label="Sound font file"]');
  const active = (name) =>
    page.waitForSelector(`[role=dialog] p:text-is("${name}")`);
  const plays = async () => {
    await page.locator("[role=dialog] h2 button").click();
    await page.locator("header .primary").click();
    await page.waitForFunction(
      () => document.querySelector("#progress").value > 20,
    );
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Sound", exact: true }).click();
  };
  await start();
  await active("Built-in (SONiVOX)");
  for (const path of paths) {
    const name = basename(path);
    const began = Date.now();
    await input.setInputFiles(path);
    await active(name);
    await idle();
    console.log(name, "loaded in", Date.now() - began, "ms");
    await plays();
    await start();
    await active(name);
    await plays();
    console.log(name, "kept after reload");
  }
  await input.setInputFiles({
    name: "bad.sf2",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("not a sound font"),
  });
  await page.getByText("Cannot use bad.sf2").waitFor();
  await active(basename(paths.at(-1)));
  await plays();
  console.log("bad file rejected");
  await page.getByText("Use built-in").click();
  await active("Built-in (SONiVOX)");
  await start();
  await active("Built-in (SONiVOX)");
  await plays();
  console.log("built-in restored");

  // A valid header with scrambled instrument tables loads, then fails.
  const buffer = readFileSync("public/soundfont/sonivox.sf2");
  const table = buffer.lastIndexOf("pbag");
  for (let i = table + 8; i < table + 4000; i++) buffer[i] = (i * 7919) % 251;
  await input.setInputFiles({
    name: "damaged.sf2",
    mimeType: "application/octet-stream",
    buffer,
  });
  await page.getByText("That sound font is damaged").waitFor();
  await active("Built-in (SONiVOX)");
  await plays();
  await start();
  await active("Built-in (SONiVOX)");
  console.log("damaged font replaced by built-in");

  // The app can show a font's name while playing another, so compare the audio
  // that the app's own font code produces.
  await page.route("**/audio-check", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<div id="paper"><div id="score" style="width:800px"></div></div>
        <script src="/alphaTab.min.js"></script>`,
    }),
  );
  await page.goto(new URL("/audio-check", page.url()).href);
  await page.evaluate(async () => {
    const { engine, parse, demo } = await import("/engine.ts");
    const font = await import("/font.ts");
    const api = engine(document.getElementById("score"));
    font.init(api, () => {});
    api.renderScore(parse(demo), [0]);
    font.attach();
    const settled = async () => {
      while (font.busy || !api.isReadyForPlayback)
        await new Promise((r) => setTimeout(r, 50));
    };
    window.choose = async (input) => {
      await settled();
      if (input) await font.choose(input.files[0]);
      await settled();
      const options = new alphaTab.synth.AudioExportOptions();
      options.masterVolume = 1;
      const out = await api.exportAudio(options);
      let sum = 0,
        n = 0,
        hash = 0;
      for (let i = 0; i < 10; i++)
        for (const x of (await out.render(500))?.samples || []) {
          sum += x * x;
          n++;
          hash = (hash * 31 + Math.round(x * 1e5)) | 0;
        }
      out.destroy();
      return { font: font.name, loudness: Math.sqrt(sum / n), hash };
    };
    document.body.append(
      Object.assign(document.createElement("input"), { type: "file" }),
    );
  });
  const heard = [await page.evaluate(() => choose())];
  for (const path of paths) {
    await page.setInputFiles("input", path);
    heard.push(
      await page.evaluate(() => choose(document.querySelector("input"))),
    );
  }
  for (const h of heard) {
    console.log(h.font || "built-in", "loudness", h.loudness.toFixed(3));
    assert.ok(h.loudness > 0.005);
  }
  assert.equal(new Set(heard.map((h) => h.hash)).size, heard.length);
  console.log("each font sounds different");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
