#!/usr/bin/env node
/**
 * Writes lib/fonts/author-fallback.css: the Arial faces that stand in for Author until it loads,
 * sized so the swap moves nothing (lib/fonts/index.ts says why next/font's own fallback could not).
 *
 * Usage, against a running build: node scripts/author-fallback.mjs http://localhost:3226
 *
 * 1. Per weight band, every glyph's Author/Arial width ratio is measured in Chromium (Playwright).
 * 2. Glyphs whose ratios lie within TOLERANCE share one face (`unicode-range`), sized to their mean;
 *    "0" gets its own, since it sets the `ch` unit.
 * 3. Kerning and glyph mix are calibrated on the real copy: every Author text run of PAGES is
 *    measured in both, and each band's faces are scaled until their total widths agree.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/author-fallback.mjs <running site origin>");
  process.exit(2);
}
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "lib/fonts/author-fallback.css");
const FAMILY = "Author Fallback";
const PAGES = ["/about-us", "/for-hosts", "/for-guests", "/sponsors", "/for-beneficiaries", "/links", "/"];
const TOLERANCE = 0.1;
/** [font-weight range, the weight measured for it]. */
const BANDS = [
  ["200 324", 300],
  ["325 374", 350],
  ["375 449", 400],
  ["450 549", 500],
  ["550 649", 600],
  ["650 900", 700],
];
const CHARS = [...Array(95).keys()].map((i) => String.fromCharCode(32 + i)).concat([..."·‘’“”–—…é"]);
/** Author's vertical metrics (hhea, per 1000 units), what next/font's fallback used too. */
const ASCENT = 0.83;
const DESCENT = 0.2;
const LINE_GAP = 0.08;

const pct = (x) => `${(x * 100).toFixed(2)}%`;
const hex = (n) => n.toString(16).toUpperCase();
function unicodeRange(chars) {
  const cps = chars.map((c) => c.codePointAt(0)).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < cps.length; ) {
    let j = i;
    while (j + 1 < cps.length && cps[j + 1] === cps[j] + 1) j++;
    out.push(i === j ? `U+${hex(cps[i])}` : `U+${hex(cps[i])}-${hex(cps[j])}`);
    i = j + 1;
  }
  return out.join(",");
}

/** The faces for one family name, from per-band glyph ratios and per-band calibration. */
function faces(ratios, calibration, family) {
  let css = "";
  for (const [range, weight] of BANDS) {
    const src = weight >= 550 ? "local('Arial Bold'),local(Arial-BoldMT)" : "local(Arial),local(ArialMT)";
    const face = (size, chars) =>
      `@font-face{font-family:"${family}";src:${src};font-weight:${range};size-adjust:${pct(size)};` +
      `ascent-override:${pct(ASCENT / size)};descent-override:${pct(DESCENT / size)};line-gap-override:${pct(LINE_GAP / size)}` +
      `${chars ? `;unicode-range:${unicodeRange(chars)}` : ""}}\n`;
    const k = calibration[weight] ?? 1;
    const r = (c) => ratios[weight][c] / k;
    const lower = [..."abcdefghijklmnopqrstuvwxyz"];
    // Everything outside the measured set: the lowercase mean.
    css += face(lower.reduce((sum, c) => sum + r(c), 0) / lower.length);
    const sorted = CHARS.filter((c) => c !== "0").sort((a, b) => r(a) - r(b));
    let group = [];
    const flush = () => {
      if (group.length) css += face(group.reduce((sum, c) => sum + r(c), 0) / group.length, group);
      group = [];
    };
    for (const c of sorted) {
      if (group.length && r(c) > r(group[0]) * (1 + TOLERANCE)) flush();
      group.push(c);
    }
    flush();
    css += face(r("0"), ["0"]);
  }
  return css;
}

const browser = await chromium.launch();
const page = await browser.newPage();

// The copy: every Author text run on the pages, with its weight and size (roman only; italics are synthesized).
const runs = [];
for (const route of PAGES) {
  await page.goto(base + route, { waitUntil: "load", timeout: 180_000 });
  runs.push(
    ...(await page.evaluate(() => {
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const cs = n.parentElement && getComputedStyle(n.parentElement);
        if (!cs || !n.textContent.trim() || !/^"?author\b/i.test(cs.fontFamily) || cs.fontStyle !== "normal") continue;
        const text = n.textContent.replace(/\s+/g, " ");
        out.push([cs.textTransform === "uppercase" ? text.toUpperCase() : text, Number(cs.fontWeight), cs.fontSize]);
      }
      return out;
    })),
  );
}

const font = fs.readFileSync(path.join(ROOT, "lib/fonts/Author-Variable.woff2")).toString("base64");
await page.setContent(
  `<style>@font-face{font-family:Author;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:200 700}</style>`,
);
const ratios = await page.evaluate(
  async ({ chars, weights }) => {
    const ctx = document.createElement("canvas").getContext("2d");
    const out = {};
    for (const w of weights) {
      await document.fonts.load(`${w} 100px Author`);
      out[w] = {};
      for (const c of chars) {
        ctx.font = `${w} 100px Author`;
        const author = ctx.measureText(c).width;
        ctx.font = `${w >= 550 ? 700 : 400} 100px Arial`;
        out[w][c] = author / ctx.measureText(c).width;
      }
    }
    return out;
  },
  { chars: CHARS, weights: BANDS.map(([, w]) => w) },
);

const calibration = {};
for (let pass = 0; pass < 3; pass++) {
  const probe = `Probe ${pass}`;
  const bias = await page.evaluate(
    async ({ css, probe, runs, bands }) => {
      document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
      const ctx = document.createElement("canvas").getContext("2d");
      const sums = {};
      for (const [text, weight, size] of runs) {
        const band = bands.find(([range]) => weight <= Number(range.split(" ")[1]))?.[1] ?? bands.at(-1)[1];
        await document.fonts.load(`${weight} 100px "${probe}"`, text);
        ctx.font = `${weight} ${size} Author`;
        const author = ctx.measureText(text).width;
        ctx.font = `${weight} ${size} "${probe}"`;
        const s = (sums[band] ??= [0, 0]);
        s[0] += ctx.measureText(text).width;
        s[1] += author;
      }
      return Object.fromEntries(Object.entries(sums).map(([band, [fallback, author]]) => [band, fallback / author]));
    },
    { css: faces(ratios, calibration, probe), probe, runs, bands: BANDS },
  );
  for (const [weight, b] of Object.entries(bias)) calibration[weight] = (calibration[weight] ?? 1) * b;
  console.log(`pass ${pass + 1}: width fallback/Author per band`, bias);
}
await browser.close();

const header = `/* GENERATED by scripts/author-fallback.mjs: do not edit. Arial sized glyph group by glyph group
   to Author's widths, so the swap to Author moves nothing (lib/fonts/index.ts). */\n`;
fs.writeFileSync(OUT, header + faces(ratios, calibration, FAMILY));
console.log(`wrote ${path.relative(ROOT, OUT)} (${runs.length} runs calibrated)`);
