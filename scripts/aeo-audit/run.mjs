// scripts/aeo-audit/run.mjs
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";
import { ROUTE_EXPECTATIONS, CRAWL_USER_AGENTS } from "./expectations.ts";
import { htmlToMarkdown } from "./htmlToMarkdown.ts";

const BASE_URL = process.env.AEO_BASE_URL || "http://localhost:3100";
const OUT = process.env.AEO_OUT_DIR || "/tmp/aeo-audit";
const STRICT = process.env.AEO_STRICT === "1"; // exit non-zero on regression
const ROUTE_FILTER = process.env.AEO_ROUTE || null; // substring match against expectations.name
mkdirSync(OUT, { recursive: true });

function matcherHits(m, html, md) {
  if (m instanceof RegExp) return m.test(html) || m.test(md);
  return html.includes(m) || md.includes(m);
}

async function evaluateRoute(page, html, expected) {
  const md = htmlToMarkdown(html);
  const bodyText = md.replace(/^---[\s\S]*?---/, "").replace(/!\[[^\]]*\]/g, "");
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  const headingCount = (md.match(/^#{1,6} /gm) || []).length;
  const linkCount = (md.match(/\]\(\//g) || []).length;
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const jsonLdMatches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const seenTypes = new Set();
  for (const m of jsonLdMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const collect = (n) => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) {
          for (const item of n) collect(item);
          return;
        }
        if (n["@type"]) {
          if (Array.isArray(n["@type"])) n["@type"].forEach((t) => seenTypes.add(t));
          else seenTypes.add(n["@type"]);
        }
        for (const value of Object.values(n)) {
          if (value && typeof value === "object") collect(value);
        }
      };
      collect(parsed);
    } catch {}
  }

  const failures = [];
  if (wordCount < expected.minWords) failures.push(`words ${wordCount} < ${expected.minWords}`);
  if (headingCount < expected.minHeadings) failures.push(`headings ${headingCount} < ${expected.minHeadings}`);
  if (linkCount < expected.minInternalLinks) failures.push(`internalLinks ${linkCount} < ${expected.minInternalLinks}`);
  if (h1Count !== expected.h1Count) failures.push(`h1Count ${h1Count} !== ${expected.h1Count}`);
  for (const t of expected.jsonLdTypes) {
    if (!seenTypes.has(t)) failures.push(`missing JSON-LD @type "${t}" (have: ${[...seenTypes].join(", ") || "none"})`);
  }
  for (const m of expected.mustContain || []) {
    if (!matcherHits(m, html, md)) failures.push(`missing matcher: ${m}`);
  }
  for (const m of expected.mustNotContain || []) {
    if (matcherHits(m, html, md)) failures.push(`forbidden matcher present: ${m}`);
  }
  for (const sel of expected.mustHaveSelectors || []) {
    const count = await page.locator(sel).count();
    if (count < 1) failures.push(`selector "${sel}" not found in DOM`);
  }
  return { wordCount, headingCount, linkCount, h1Count, jsonLdTypes: [...seenTypes], failures };
}

const filteredRoutes = ROUTE_FILTER
  ? ROUTE_EXPECTATIONS.filter((r) => r.name.includes(ROUTE_FILTER))
  : ROUTE_EXPECTATIONS;
if (ROUTE_FILTER && filteredRoutes.length === 0) {
  console.error(`AEO_ROUTE="${ROUTE_FILTER}" matched no routes. Available: ${ROUTE_EXPECTATIONS.map((r) => r.name).join(", ")}`);
  process.exit(2);
}

const browser = await chromium.launch();
const report = [];

try {
  for (const { label, ua } of CRAWL_USER_AGENTS) {
    const ctx = await browser.newContext({ javaScriptEnabled: false, userAgent: ua });
    const page = await ctx.newPage();
    for (const expected of filteredRoutes) {
      let result;
      try {
        const resp = await page.goto(BASE_URL + expected.url, { waitUntil: "domcontentloaded", timeout: 45000 });
        const html = await page.content();
        const md = htmlToMarkdown(html);
        writeFileSync(`${OUT}/${expected.name}.${label}.html`, html);
        writeFileSync(`${OUT}/${expected.name}.${label}.md`, md);
        result = {
          name: expected.name,
          ua: label,
          url: expected.url,
          status: resp?.status(),
          ...(await evaluateRoute(page, html, expected)),
        };
      } catch (e) {
        result = { name: expected.name, ua: label, url: expected.url, error: e.message, failures: ["fetch error"] };
      }
      report.push(result);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

writeFileSync(`${OUT}/_report.json`, JSON.stringify(report, null, 2));
const totalFailures = report.reduce((acc, r) => acc + (r.failures?.length || 0), 0);

console.log("\n=== AEO AUDIT REPORT ===");
for (const r of report) {
  const status = r.failures?.length ? "✗" : "✓";
  console.log(
    `${status} [${r.ua}] ${r.name}: words=${r.wordCount ?? "-"} h1=${r.h1Count ?? "-"} headings=${r.headingCount ?? "-"} links=${r.linkCount ?? "-"} jsonLd=[${(r.jsonLdTypes || []).join(",")}]`,
  );
  if (r.failures?.length) for (const f of r.failures) console.log(`   - ${f}`);
}
console.log(`\nTotal failures: ${totalFailures}`);

if (STRICT && totalFailures > 0) process.exit(1);
