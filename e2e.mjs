import { chromium } from "playwright";
import * as at from "@coderline/alphatab";
import { parse, demo } from "./engine.ts";
import assert from "node:assert/strict";
globalThis.alphaTab = at;
const score = parse(demo);
score.title = "Roundtrip";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.goto(process.env.URL || "http://localhost:5180");
  const wait = () => page.waitForSelector("header .primary:enabled");
  await wait();
  await page.setInputFiles("#files", {
    name: "sample.gp",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      new at.exporter.Gp7Exporter().export(score, new at.Settings()),
    ),
  });
  await page.waitForSelector('.strip b:text("Roundtrip")');
  await wait();
  await page.waitForSelector("#score svg");
  await page.locator("aside .name").nth(1).click();
  await page.keyboard.press("u");
  await page.keyboard.press("s");
  await page.keyboard.press("m");
  await page.keyboard.press("b");
  await page.locator("header .primary").click();
  await page.waitForFunction(
    () => document.querySelector("#progress").value > 30,
  );
  console.log("progress", await page.locator("#clock").textContent());
  await page.keyboard.press("Escape");
  await page.locator(".measure").first().click();
  await page.keyboard.press("]");
  const focus = page.getByRole("button", {name:"Focus score"});
  await focus.click();
  await page.waitForSelector("footer", {state:"hidden"});
  await focus.click();
  await page.waitForSelector("footer");
  if (!(await page.locator('[aria-label="Start %"]').isVisible()))
    await page.locator('[aria-label="Practice"]').click();
  await page.locator('[aria-label="Start %"]').fill("150");
  await page.locator('[aria-label="Target %"]').fill("160");
  await page.locator('[aria-label="Cycles per speed"]').fill("1");
  await page.locator('[aria-label="Cycles per speed"]').press("Enter");
  await page.getByText("Start training").click();
  await page.waitForFunction(
    () => document.querySelector("aside strong").textContent === "155%",
  );
  console.log("trainer advanced");
  if (process.env.URL) {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
  }
  page.on("requestfailed",r=>console.log(r.url(),r.failure()));page.on("console",m=>console.log(m.text().slice(0,180)));await page.reload();await page.waitForTimeout(2000);console.log((await page.locator("body").innerText()).slice(-180));
  await wait();
  assert.equal(await page.locator(".strip b").textContent(), "Roundtrip");
  assert.equal(
    await page.locator("aside .track").nth(1).locator(".on").count(),
    2,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

