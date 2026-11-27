#!/usr/bin/env node
import { chromium } from "playwright";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const [,, ID1, ID2] = process.argv;
if (!ID1 || !ID2) { console.error("Usage: <id1> <id2>"); process.exit(1); }

async function scrollFull(page) {
  await page.evaluate(async () => {
    const delay = ms => new Promise(r => setTimeout(r, ms));
    const h = document.body.scrollHeight;
    for (let y = 0; y < h; y += 400) {
      window.scrollTo(0, y);
      await delay(100);
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(2000);
}

async function capture(page, id, label) {
  const ep = `https://mcp.figma.com/mcp/capture/${id}/submit`;
  console.log(`Capturing ${label}...`);
  await page.addScriptTag({ url: "https://mcp.figma.com/mcp/html-to-design/capture.js" });
  await page.waitForFunction(() => !!(window.figma?.captureForDesign), { timeout: 15000 });
  await page.waitForTimeout(1000);
  const r = await page.evaluate(({ id, ep }) =>
    window.figma.captureForDesign({ captureId: id, endpoint: ep, selector: "body" }), { id, ep });
  console.log(`${label}: success=${r?.success} ${r?.error || ""}`);
  return r;
}

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("console", m => { if (m.text().includes("Figma")) console.log(`  [b] ${m.text()}`); });

try {
  // Page 1: Landing
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 60000 });
  await scrollFull(page);
  await capture(page, ID1, "Landing /");

  // Click CTA → /explore
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('a[href="/explore"]').first().click();
  await page.waitForFunction(() => location.pathname.includes("/explore"), { timeout: 15000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await scrollFull(page);
  await capture(page, ID2, "Explore /explore");

  console.log("Done!");
} catch (e) { console.error("FAIL:", e.message); process.exit(1); }
finally { await browser.close(); }
