#!/usr/bin/env node
/**
 * Usage: node scripts/capture-to-figma.mjs <captureId> [path]
 * Example: node scripts/capture-to-figma.mjs abc123 /explore
 */
import { chromium } from "playwright";

const CAPTURE_ID = process.argv[2];
const PATH = process.argv[3] || "/";
const URL = `${process.env.BASE_URL || "http://localhost:3000"}${PATH}`;
const ENDPOINT = `https://mcp.figma.com/mcp/capture/${CAPTURE_ID}/submit`;

if (!CAPTURE_ID) { console.error("Usage: capture-to-figma.mjs <captureId> [path]"); process.exit(1); }

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on("console", m => { if (m.text().includes("Figma")) console.log(`  ${m.text()}`); });

try {
  console.log(`Loading ${URL}...`);
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(8000);

  // Scroll full page to trigger lazy loading
  console.log("Scrolling full page...");
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 150));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(2000);

  // Inject and capture
  await page.addScriptTag({ url: "https://mcp.figma.com/mcp/html-to-design/capture.js" });
  await page.waitForFunction(() => !!window.figma?.captureForDesign, { timeout: 15000 });
  await page.waitForTimeout(500);

  console.log("Capturing...");
  const r = await page.evaluate(({ id, ep }) =>
    window.figma.captureForDesign({ captureId: id, endpoint: ep, selector: "body" }),
    { id: CAPTURE_ID, ep: ENDPOINT });
  console.log(r?.success ? "SUCCESS" : `FAILED: ${r?.error}`);
} catch (e) { console.error("Error:", e.message); process.exit(1); }
finally { await browser.close(); }
