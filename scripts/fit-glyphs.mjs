#!/usr/bin/env node
/**
 * fit-glyphs — the advance widths behind `app/_shared/lib/textFit.ts`: every printable ASCII
 * character (and a few typographic ones) in each face and weight the skeleton fits size text in,
 * in 1/1000 em, measured in Chromium with the faces the page loads.
 *
 * Usage (against a running server):
 *   node scripts/fit-glyphs.mjs http://localhost:3223/podcasts/<show>/guests/<nominee>
 * Prints the `CHARS` string and the `TABLES` rows to paste into textFit.ts.
 */
import { chromium } from "playwright";

const [url] = process.argv.slice(2);
if (!url) {
  console.error("usage: node scripts/fit-glyphs.mjs <url of a page with an h1>");
  process.exit(2);
}
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const author = getComputedStyle(document.querySelector("h1")).fontFamily;
  const probe = document.createElement("span");
  probe.className = "font-dm-sans";
  document.body.appendChild(probe);
  const dm = getComputedStyle(probe).fontFamily;
  const sans = getComputedStyle(document.body).fontFamily;
  const faces = { sans: [sans, [400, 500, 600, 700]], author: [author, [400, 500, 550, 600, 700]], dm: [dm, [400, 500, 600]] };
  const chars = [];
  for (let c = 32; c < 127; c++) chars.push(String.fromCharCode(c));
  chars.push("’", "“", "”", "—", "–", "…", "é", "·");
  const span = document.createElement("span");
  span.style.cssText = "position:absolute;white-space:pre;font-size:100px;left:0;top:0;visibility:hidden";
  document.body.appendChild(span);
  const tables = {};
  for (const [name, [family, weights]] of Object.entries(faces)) {
    for (const w of weights) {
      span.style.fontFamily = family;
      span.style.fontWeight = String(w);
      // 50 copies at 100 px: the width of one, in 1/1000 em, to a tenth of a pixel at 100 px.
      tables[`${name}${w}`] = chars.map((ch) => {
        span.textContent = ch.repeat(50);
        return Math.round(span.getBoundingClientRect().width / 5);
      });
    }
  }
  return { chars: chars.join(""), tables };
});
console.log(`const CHARS = ${JSON.stringify(out.chars)};`);
for (const [key, widths] of Object.entries(out.tables)) console.log(`  ${key}: "${widths.map((n) => n.toString(36)).join(" ")}",`);
await browser.close();
