#!/usr/bin/env node
/**
 * check:skeletons — does every skeleton have its region's final size, and what does a page
 * show with JavaScript off? (docs/playbooks/page.md §5, §13)
 *
 * Usage (against a running server, e.g. `npx next start -p 3223`):
 *   npm run check:skeletons -- <url> [<url> ...] [--viewports=1440x900,390x844] [--no-cls] [--no-nojs]
 *     [--cookie=name=value;name=value]  (e.g. a signed-in session: the identity and hint cookies)
 *     [--first-visit]  (skip the warm GET below: measure what an unsaved URL's first visit holds)
 *   npm run check:skeletons -- http://localhost:3223/podcasts/<show>/guests/<nominee>
 *
 * The contract: a skeleton root carries `data-skeleton="<id>"`, the region that replaces it
 * `data-skeleton-target="<id>"` (`app/_shared/primitives/SectionSkeleton.tsx` `skeletonId` /
 * `skeletonTarget`). Each URL is first visited once by a plain GET (with the cookies), so a page
 * saved on its first visit is measured saved: a fit `<style>` applies only once React puts it in
 * place (docs/playbooks/page.md §5), so with every reveal held an unsaved URL shows the default
 * skeletons until its batched reveal. `--first-visit` skips the warm GET. For each URL and viewport
 * (default 1440×900 and 390×844):
 *
 * (a) Fallback geometry. Every Suspense reveal is held: an init script traps React's streaming
 *     instructions (`$RC` / `$RR` complete a boundary, `$RS` a segment, `$RX` an error) with
 *     `Object.defineProperty` setters and queues their calls, and the app's script files are
 *     blocked so hydration cannot reveal one either (the CSS still loads). Each visible
 *     `[data-skeleton]` box is measured (page top, height). This is what the reader sees until
 *     a region streams in.
 * (b) Final geometry. The same URL loaded as a visitor gets it (every reveal, hydration, the
 *     network settled); each visible `[data-skeleton-target]` box is measured. A skeleton whose
 *     region's top or height differs
 *     by more than 4 px fails (exit code 1). A skeleton with no region is reported ("gone": the
 *     region rendered nothing, a shift too). A region with no skeleton was in place.
 * (c) JavaScript off: which regions have their content in the HTML and which show a skeleton.
 *     That HTML is what crawlers and no-JS readers get.
 * (d) CLS: the sum of `layout-shift` entries without recent input (PerformanceObserver,
 *     buffered), loaded under CPU throttling 4× and Fast 3G (CDP), with the largest shifts'
 *     nodes.
 *
 * Needs the installed `playwright` and its Chromium (`npx playwright install chromium`).
 */
import { chromium } from "playwright";

const TOLERANCE = 4;
/** Sections below the fold use `content-visibility: auto` with a placeholder size; every box is
 *  laid out for real so the two measurements compare like with like. */
const LAY_OUT_ALL = "*{content-visibility:visible!important}";
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}`));
const urls = args.filter((a) => !a.startsWith("--"));
const viewports = (flag("viewports")?.split("=")[1] ?? "1440x900,390x844").split(",").map((v) => {
  const [width, height] = v.split("x").map(Number);
  return { width, height };
});
/** `--cookie=name=value;name=value`: sent with every request, so a signed-in page can be measured. */
const cookies = (flag("cookie")?.slice("--cookie=".length) ?? "")
  .split(";")
  .map((c) => c.trim())
  .filter(Boolean)
  .map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1) }));
async function newContext(browser, url, options) {
  const context = await browser.newContext(options);
  if (cookies.length) await context.addCookies(cookies.map((c) => ({ ...c, url: new URL(url).origin })));
  return context;
}
const withCls = !flag("no-cls");
const withNoJs = !flag("no-nojs");
const warm = !flag("first-visit");

/** A plain GET read to its end, so the page is saved before it is measured (`--first-visit` skips it). */
async function warmUp(url) {
  const headers = cookies.length ? { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } : {};
  const response = await fetch(url, { headers, redirect: "follow" });
  await response.text();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return response.status;
}

if (urls.length === 0) {
  console.error("usage: npm run check:skeletons -- <url> [<url> ...] [--viewports=1440x900,390x844] [--no-cls] [--no-nojs] [--cookie=name=value;...] [--first-visit]");
  process.exit(2);
}

/** Runs in the page before any of its scripts: hold every reveal until `__releaseReveals()`. */
const HOLD_REVEALS = `(() => {
  const held = [];
  let holding = true;
  for (const name of ["$RC", "$RR", "$RS", "$RX"]) {
    let original;
    Object.defineProperty(window, name, {
      configurable: true,
      get() {
        if (!original) return undefined;
        return (...a) => (holding ? held.push([name, a]) : original(...a));
      },
      set(fn) { original = fn; },
    });
  }
  window.__heldReveals = () => held.length;
  window.__releaseReveals = () => {
    holding = false;
    for (const [name, a] of held.splice(0)) window[name](...a);
  };
})();`;

/** Page-side: the visible boxes of one attribute, by id (first visible wins). */
function boxes(attr) {
  const out = {};
  for (const el of document.querySelectorAll(`[${attr}]`)) {
    const id = el.getAttribute(attr);
    if (id in out) continue;
    if (!el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) continue;
    if (el.closest("[hidden]")) continue;
    const r = el.getBoundingClientRect();
    out[id] = { top: Math.round(r.top + window.scrollY), height: Math.round(r.height) };
  }
  return out;
}

/** Waits for `domcontentloaded` plus a settle period, never `load`: an image request that never
 *  settles (a slow artwork host) keeps `load` from firing at all. */
async function settle(page, ms = 1500) {
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

async function geometry(browser, url, viewport) {
  // (a) Reveals held, and the app's own scripts blocked so hydration cannot reveal a boundary
  // either: only the server HTML, its CSS and React's inline instructions run.
  const held = await newContext(browser, url, { viewport });
  await held.addInitScript(HOLD_REVEALS);
  await held.route((u) => u.pathname.startsWith("/_next/static/") && u.pathname.endsWith(".js"), (route) => route.abort());
  const heldPage = await held.newPage();
  await heldPage.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await heldPage.waitForTimeout(1500);
  await heldPage.addStyleTag({ content: LAY_OUT_ALL });
  const heldCount = await heldPage.evaluate(() => window.__heldReveals());
  const skeletons = await heldPage.evaluate(boxes, "data-skeleton");
  await held.close();
  // (b) The same URL as a visitor gets it: every reveal, hydration, the network settled.
  const context = await newContext(browser, url, { viewport });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle(page);
  await page.addStyleTag({ content: LAY_OUT_ALL });
  await page.waitForTimeout(300);
  const targets = await page.evaluate(boxes, "data-skeleton-target");
  await context.close();

  const rows = [];
  let failed = 0;
  for (const [id, s] of Object.entries(skeletons)) {
    const t = targets[id];
    if (!t) {
      rows.push({ region: id, skeleton: `${s.top} / ${s.height}`, final: "gone", dTop: "", dHeight: "", result: s.height > 0 ? "FAIL" : "ok" });
      if (s.height > 0) failed++;
      continue;
    }
    const dTop = t.top - s.top;
    const dHeight = t.height - s.height;
    const bad = Math.abs(dTop) > TOLERANCE || Math.abs(dHeight) > TOLERANCE;
    if (bad) failed++;
    rows.push({ region: id, skeleton: `${s.top} / ${s.height}`, final: `${t.top} / ${t.height}`, dTop, dHeight, result: bad ? "FAIL" : "ok" });
  }
  for (const [id, t] of Object.entries(targets)) {
    if (!(id in skeletons)) rows.push({ region: id, skeleton: "in place", final: `${t.top} / ${t.height}`, dTop: "", dHeight: "", result: "ok" });
  }
  return { held: heldCount, rows, failed };
}

async function noJs(browser, url, viewport) {
  const context = await newContext(browser, url, { viewport, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(1500);
  const content = await page.evaluate(boxes, "data-skeleton-target");
  const skeletons = await page.evaluate(boxes, "data-skeleton");
  const h1 = await page.evaluate(
    () => Array.from(document.querySelectorAll("h1")).find((h) => !h.closest("[hidden]") && h.checkVisibility())?.textContent?.trim() ?? null,
  );
  const sections = await page.evaluate(
    () => Array.from(document.querySelectorAll("h2")).filter((h) => !h.closest("[hidden]") && h.checkVisibility()).length,
  );
  await context.close();
  const ids = Array.from(new Set([...Object.keys(content), ...Object.keys(skeletons)]));
  return {
    h1,
    sections,
    rows: ids.map((id) => ({ region: id, "JS off": content[id] ? "content" : "skeleton" })),
  };
}

/** Fast 3G as Chrome DevTools defines it. */
const FAST_3G = { offline: false, latency: 562.5, downloadThroughput: (1.44 * 1024 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 };

async function cls(browser, url, viewport) {
  const context = await newContext(browser, url, { viewport });
  await context.addInitScript(() => {
    window.__cls = { value: 0, shifts: [] };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__cls.value += entry.value;
        const nodes = (entry.sources ?? [])
          .map((s) => s.node)
          .filter((n) => n && n.nodeType === 1)
          .map((n) => n.getAttribute("data-skeleton-target") || n.getAttribute("data-skeleton") || n.id || `${n.tagName.toLowerCase()}.${String(n.className).split(" ").slice(0, 2).join(".")}`);
        window.__cls.shifts.push({ value: Number(entry.value.toFixed(4)), at: Math.round(entry.startTime), nodes: nodes.slice(0, 3).join(", ") });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", FAST_3G);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await settle(page, 3000);
  const result = await page.evaluate(() => window.__cls);
  await context.close();
  result.shifts.sort((a, b) => b.value - a.value);
  return { value: Number(result.value.toFixed(4)), top: result.shifts.slice(0, 5) };
}

const browser = await chromium.launch();
let failures = 0;
try {
  for (const url of urls) {
    if (warm) console.log(`
warm GET ${url}: ${await warmUp(url)}`);
    for (const viewport of viewports) {
      const label = `${viewport.width}×${viewport.height}`;
      console.log(`\n=== ${url} @ ${label}`);
      const g = await geometry(browser, url, viewport);
      failures += g.failed;
      console.log(`(a/b) skeleton vs final geometry, page px (top / height); ${g.held} reveals held`);
      console.table(g.rows);
      if (withNoJs) {
        const n = await noJs(browser, url, viewport);
        console.log(`(c) JavaScript off — visible h1: ${JSON.stringify(n.h1)}; visible section headings (h2): ${n.sections}`);
        console.table(n.rows);
      }
      if (withCls) {
        const c = await cls(browser, url, viewport);
        console.log(`(d) CLS (4× CPU, Fast 3G): ${c.value}`);
        if (c.top.length) console.table(c.top);
      }
    }
  }
} finally {
  await browser.close();
}
if (failures > 0) {
  console.error(`\n${failures} skeleton(s) differ from their region by more than ${TOLERANCE}px.`);
  process.exit(1);
}
console.log("\nEvery skeleton matches its region.");
