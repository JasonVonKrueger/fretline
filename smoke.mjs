import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log(e.message));
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 180));
});
await page.goto("http://localhost:5173");
await page.waitForTimeout(2400);
console.log((await page.locator("body").innerText()).slice(-350));
await page.screenshot({ path: "check.png" });
await browser.close();
