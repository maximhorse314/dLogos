#!/usr/bin/env node
/**
 * first-visit: the first-visit scoreboard for the nomination page. One harness for every
 * before/after: the same fresh pairs logic, the same stages, the same medians, on any host.
 *
 * Usage:
 *   node scripts/first-visit.mjs --host=<origin>[,<sha>] [--host=...] [--pairs=3] [--modes=fetch,1440,390]
 *        [--repeat=<s>] [--sitemap=<url>] [--ledger=<file>] [--gap=<s>] [--label=<text>] [--csv=<file>] [--out=<file>]
 *
 *   # production for reference, and a fresh deployment of a pushed probe branch (cold instance):
 *   node scripts/first-visit.mjs --host=https://dlogos.xyz --host=https://dlogos-git-perf-fv-x-probe-dlogos.vercel.app,$(git rev-parse HEAD)
 *
 * What one run does:
 * 1. A host given as `<origin>,<sha>` WAITS for that commit's Vercel deployment (GitHub deployment
 *    status `success`, polled with `gh api`, never a request to the host) and then measures the
 *    deployment's own URL (`environment_url`): the first visit is the first request that deployment
 *    ever served, a COLD instance. Push a no-op commit to get a new one. Without a sha the host is
 *    measured as it is (warm or not: a fresh URL only).
 *    Every host's HOSTNAME is warmed first with `/favicon.ico` (static: CDN only, no proxy, no function),
 *    so a new deployment URL's DNS/TLS/edge setup is not counted as the instance's cold start.
 * 2. Picks fresh nomination pairs from `sitemap-guests.xml`, rewritten to the host (`--host`
 *    rewriting). A pair is never reused: every picked path goes into a LEDGER (default
 *    `<tmp>/dlogos-first-visit-ledger.json`, shared by every agent on this machine) under a scope,
 *    `production` (dlogos.xyz) or `preview` (every preview shares the staging database and its caches,
 *    so a path visited on one preview is not fresh on another). The sitemap is read from a host that
 *    is NOT being measured cold (default: dlogos.xyz for production, the #2555 preview, CDN-cached,
 *    for previews), because a sitemap miss would start the very function being measured.
 * 3. Visits: for each of `--pairs` slots, for each mode, every host once (hosts interleaved, so
 *    time-of-day noise hits them alike; each host's first visit is its cold one). `--gap=<s>` waits
 *    between slots (an idle gap, to let instances go cold without a redeploy). `--repeat=<s>` visits
 *    each slot's URLs again <s> seconds later, as a new visitor (kind `repeat`: the URL's second visit,
 *    e.g. a saved page on a static route).
 *    - `fetch`: `scripts/check-reveal.mjs --json` (plain fetch from a new process, desktop UA: the
 *      times the server SENT each part; connection setup included).
 *    - `1440` / `390`: Chromium via playwright, a new context per visit (empty cache), 1440x900
 *      desktop or 390x844 iPhone UA (the server picks mobile markup from the UA). The times the
 *      browser SHOWED each part.
 * 4. Prints one line per visit, then per host x mode the cold visit, the median of the other fresh
 *    visits and the median of the repeats, and a
 *    CSV row each (`--csv=<file>` appends them; `--out=<file>` writes every visit as JSON).
 *
 * Stages (ms from the request start; connection setup included in both modes):
 *   ttfb   response headers (fetch) / navigation `responseStart` (browser)
 *   shell  first body chunk (fetch) / first contentful paint (browser)
 *   hero   the hero region revealed: check-reveal region `hero` (or `page`, the one boundary around
 *          the whole page on `main`), else `hero` inline in the first HTML / the first `<h1>` in the
 *          visible DOM (browser)
 *   vote   the vote card revealed: region `vote-card`, `vote-card-mobile` or `page` / the first
 *          `[data-skeleton-target^="vote-card"]` or `[data-keyboard-warmer]` in the visible DOM
 *   last   the last named region revealed / the last Suspense reveal in the DOM (a removed
 *          `<div hidden id="S:…">`, or the hero / vote card if later)
 *   done   the stream's last chunk / max(load event end, last reveal)
 * plus, in the line: status, `x-vercel-cache`, `x-vercel-id` (edge::function region), `server-timing`,
 * and any region that rendered its error fallback (fetch: `$RX`; browser: "couldn't load", plus the
 * number of sections shown), e.g. code that fails on the data or a pooler refusing connections.
 * A non-200 visit is printed and left out of the medians.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const all = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
const value = (name, fallback) => all(name).at(-1) ?? fallback;

const PRODUCTION = /^(www\.)?dlogos\.xyz$/;
const SITEMAPS = {
  production: "https://dlogos.xyz/sitemap-guests.xml",
  preview: "https://dlogos-git-perf-nomination-data-path-dlogos.vercel.app/sitemap-guests.xml",
};
const REPO = value("repo", "dLogosOrg/dLogos");
const pairs = Number(value("pairs", "3"));
const modes = value("modes", "fetch,1440,390").split(",");
const gapMs = Number(value("gap", "0")) * 1000;
const repeatMs = Number(value("repeat", "0")) * 1000;
const label = value("label", "");
const ledgerFile = value("ledger", path.join(os.tmpdir(), "dlogos-first-visit-ledger.json"));
const checkReveal = path.join(path.dirname(fileURLToPath(import.meta.url)), "check-reveal.mjs");
const STAGES = ["ttfb", "shell", "hero", "vote", "last", "done"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Hosts: wait for a fresh deployment when a sha is given ─────────────────────

async function deploymentOf(sha) {
  const timeoutAt = Date.now() + Number(value("wait-timeout", "1800")) * 1000;
  for (;;) {
    const ids = JSON.parse(execFileSync("gh", ["api", `repos/${REPO}/deployments?sha=${sha}`], { encoding: "utf8" }));
    for (const d of ids) {
      const statuses = JSON.parse(execFileSync("gh", ["api", `repos/${REPO}/deployments/${d.id}/statuses`], { encoding: "utf8" }));
      const ok = statuses.find((s) => s.state === "success" && s.environment_url);
      if (ok) return ok.environment_url.replace(/\/$/, "");
      if (statuses[0]?.state === "failure" || statuses[0]?.state === "error") throw new Error(`deployment of ${sha} failed`);
    }
    if (Date.now() > timeoutAt) throw new Error(`no deployment of ${sha} after --wait-timeout`);
    process.stderr.write(`waiting for the deployment of ${sha.slice(0, 9)}…\n`);
    await sleep(20_000);
  }
}

const hosts = [];
for (const spec of all("host")) {
  const [alias, sha] = spec.split(",");
  const origin = new URL(alias).origin;
  const scope = PRODUCTION.test(new URL(origin).hostname) ? "production" : "preview";
  const target = sha ? await deploymentOf(sha) : origin;
  // Warm the HOSTNAME (DNS, TLS, the edge's first request for a new deployment URL) on a static file:
  // CDN only, no proxy and no function, so the instance stays cold. A real visitor's hostname is warm.
  const t0 = performance.now();
  await fetch(`${target}/favicon.ico`).catch(() => {});
  const warmMs = Math.round(performance.now() - t0);
  hosts.push({ name: new URL(origin).hostname.replace(/^dlogos-git-|-dlogos\.vercel\.app$/g, ""), alias: origin, target, scope, cold: Boolean(sha), warmMs });
}
if (!hosts.length) {
  console.error("usage: node scripts/first-visit.mjs --host=<origin>[,<sha>] [--host=...] [--pairs=3] [--modes=fetch,1440,390] (see the header)");
  process.exit(2);
}

// ─── Fresh pairs: sitemap minus the ledger ───────────────────────────────────

const readLedger = () => {
  try {
    return JSON.parse(fs.readFileSync(ledgerFile, "utf8"));
  } catch {
    return {};
  }
};
const sitemapPaths = {};
async function freshPath(scope) {
  if (!sitemapPaths[scope]) {
    const url = value("sitemap", SITEMAPS[scope]);
    const xml = await (await fetch(url)).text();
    sitemapPaths[scope] = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  }
  // Re-read the ledger every time: other agents append to it.
  const ledger = readLedger();
  const used = new Set(ledger[scope] ?? []);
  const left = sitemapPaths[scope].filter((p) => !used.has(p));
  if (!left.length) throw new Error(`no fresh pairs left in the ${scope} sitemap (ledger ${ledgerFile})`);
  const pick = left[Math.floor(Math.random() * left.length)];
  ledger[scope] = [...used, pick];
  fs.writeFileSync(ledgerFile, JSON.stringify(ledger, null, 1));
  return pick;
}

// ─── Fetch mode: check-reveal ────────────────────────────────────────────────

function runCheckReveal(url) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [checkReveal, url, "--json"], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("close", (code) => (code === 0 ? resolve(JSON.parse(out)[0]) : reject(new Error(`check-reveal exited ${code}`))));
  });
}

async function visitFetch(url) {
  const m = await runCheckReveal(url);
  const named = m.reveals.filter((r) => r.region !== "anon" && r.region !== "(empty)" && !r.error);
  const first = (regions) => {
    const hits = named.filter((r) => regions.includes(r.region.replace(/^hole:/, ""))).map((r) => r.visible);
    return hits.length ? Math.min(...hits) : null;
  };
  return {
    status: m.status,
    cache: m.cache,
    vercelId: m.vercelId,
    serverTiming: m.serverTiming,
    ttfb: m.headersAt,
    shell: m.firstChunk,
    hero: first(["hero", "page"]) ?? (m.inline.includes("hero") ? m.firstChunk : null),
    vote: first(["vote-card", "vote-card-mobile", "page"]) ?? (m.inline.some((r) => r.startsWith("vote-card")) ? m.firstChunk : null),
    last: named.length ? Math.max(...named.map((r) => r.visible)) : m.firstChunk,
    done: m.lastChunk,
    extra: `${m.chunks} chunks ${(m.bytes / 1024).toFixed(0)} KB${m.reveals.some((r) => r.error) ? ` ERRORS ${m.reveals.filter((r) => r.error).length} ($RX)` : ""}`,
  };
}

// ─── Browser mode: playwright ────────────────────────────────────────────────

/** Runs in the page before any of its scripts: when the hero, the vote card and each reveal reach the visible DOM. */
const PROBE = `(() => {
  const t = { hero: null, vote: null, reveals: [], fcp: null, lcp: null };
  window.__fv = t;
  const shown = (sel) => [...document.querySelectorAll(sel)].some((el) => !el.closest("[hidden], template"));
  new MutationObserver((records) => {
    const now = performance.now();
    for (const r of records) for (const n of r.removedNodes) if (n.nodeType === 1 && n.hidden && /^S:/.test(n.id)) t.reveals.push(now);
    if (t.hero === null && shown("h1")) t.hero = now;
    if (t.vote === null && shown('[data-skeleton-target^="vote-card"], [data-keyboard-warmer]')) t.vote = now;
  }).observe(document, { childList: true, subtree: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") t.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
  new PerformanceObserver((l) => { t.lcp = l.getEntries().at(-1).startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
})();`;

let browser;
let devices;
async function visitBrowser(url, mode) {
  if (!browser) {
    const pw = await import("playwright");
    devices = pw.devices;
    browser = await pw.chromium.launch();
    // Warm the browser's own first-navigation cost on a static file (CDN only: no proxy, no function).
    const warm = await browser.newContext();
    for (const h of hosts) await (await warm.newPage()).goto(`${h.target}/favicon.ico`).catch(() => {});
    await warm.close();
  }
  const mobile = mode === "390";
  const context = await browser.newContext(
    mobile ? { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } },
  );
  await context.addInitScript(PROBE);
  const page = await context.newPage();
  try {
    const res = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    // Settle: until no reveal for 1 s (cap 15 s), so a late region is not missed.
    for (let i = 0, seen = -1; i < 15; i++) {
      const n = await page.evaluate(() => window.__fv.reveals.length);
      if (n === seen) break;
      seen = n;
      await sleep(1000);
    }
    const r = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      // `responseStart` is a 103 Early Hints' arrival when there is one; the real headers are `finalResponseHeadersStart`.
      const headersAt = nav.finalResponseHeadersStart || nav.responseStart;
      // Degraded page checks: sections shown, and regions that rendered their error fallback (`SectionFailed`).
      const sections = new Set([...document.querySelectorAll("[data-section-ref-key]")].map((el) => el.getAttribute("data-section-ref-key"))).size;
      const failed = (document.body.innerText.match(/couldn't load\./g) ?? []).length;
      return { ...window.__fv, headersAt, sections, failed, loadEnd: nav.loadEventEnd, connect: nav.connectEnd - nav.domainLookupStart };
    });
    const h = res.headers();
    const lastReveal = r.reveals.length ? Math.max(...r.reveals) : null;
    const round = (v) => (v === null || v === undefined ? null : Math.round(v));
    return {
      status: res.status(),
      cache: h["x-vercel-cache"] ?? null,
      vercelId: h["x-vercel-id"] ?? null,
      serverTiming: h["server-timing"] ?? null,
      ttfb: round(r.headersAt),
      shell: round(r.fcp),
      hero: round(r.hero),
      vote: round(r.vote),
      last: round(Math.max(lastReveal ?? r.fcp, r.hero ?? 0, r.vote ?? 0)),
      done: round(Math.max(r.loadEnd, lastReveal ?? 0)),
      extra: `lcp ${round(r.lcp)} connect ${round(r.connect)} reveals ${r.reveals.length} sections ${r.sections}${r.failed ? ` FAILED ${r.failed} (couldn't load)` : ""}`,
    };
  } finally {
    await context.close();
  }
}

// ─── Run ─────────────────────────────────────────────────────────────────────

const visits = [];
const fmt = (v) => (v === null || v === undefined ? "-" : String(v)).padStart(6);
console.log(`first-visit ${label} ${new Date().toISOString()} pairs=${pairs} modes=${modes.join(",")}`);
for (const h of hosts) console.log(`  ${h.name}: ${h.target}${h.cold ? " (fresh deployment: first visit is cold)" : ""}, hostname warm-up ${h.warmMs} ms`);
console.log(`${"host".padEnd(28)} ${"mode".padEnd(5)} kind   ${STAGES.map((s) => s.padStart(6)).join(" ")}  status cache      path / x-vercel-id / extra`);

async function visit(h, mode, p, kind) {
  let m;
  try {
    m = mode === "fetch" ? await visitFetch(h.target + p) : await visitBrowser(h.target + p, mode);
  } catch (e) {
    m = { status: `ERR ${e.message}` };
  }
  const v = { label, host: h.name, mode, kind, path: p, at: new Date().toISOString(), ...m };
  visits.push(v);
  console.log(
    `${h.name.slice(0, 28).padEnd(28)} ${mode.padEnd(5)} ${kind.padEnd(6)} ${STAGES.map((s) => fmt(v[s])).join(" ")}  ${String(v.status).padEnd(6)} ${String(v.cache ?? "-").padEnd(10)} ${p}`,
  );
  console.log(`${"".padEnd(36)}${v.vercelId ?? "-"}  ${v.extra ?? ""}${v.serverTiming ? `  server-timing: ${v.serverTiming}` : ""}`);
}

let slot = 0;
for (let i = 0; i < pairs; i++) {
  for (const mode of modes) {
    if (slot++ > 0 && gapMs) await sleep(gapMs);
    const done = [];
    for (const h of hosts) {
      const p = await freshPath(h.scope);
      await visit(h, mode, p, h.cold && !visits.some((v) => v.host === h.name) ? "cold" : "fresh");
      done.push([h, p]);
    }
    if (!repeatMs) continue;
    // The same URLs again, by a new visitor (fetch: a new process; browser: an empty context).
    await sleep(repeatMs);
    for (const [h, p] of done) await visit(h, mode, p, "repeat");
  }
}
await browser?.close();

const median = (xs) => {
  const s = xs.filter((x) => typeof x === "number").sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};
const rows = [];
console.log("\nSUMMARY (ms; cold = the deployment's first request, fresh = median of the other fresh pairs, repeat = median of the same URLs revisited)");
console.log(`${"host".padEnd(28)} ${"mode".padEnd(5)} kind    n ${STAGES.map((s) => s.padStart(6)).join(" ")}`);
for (const h of hosts) {
  for (const mode of modes) {
    for (const kind of ["cold", "fresh", "repeat"]) {
      const vs = visits.filter((v) => v.host === h.name && v.mode === mode && v.kind === kind && v.status === 200);
      if (!vs.length) continue;
      const med = Object.fromEntries(STAGES.map((s) => [s, median(vs.map((v) => v[s]))]));
      console.log(`${h.name.slice(0, 28).padEnd(28)} ${mode.padEnd(5)} ${kind.padEnd(6)} ${String(vs.length).padStart(3)} ${STAGES.map((s) => fmt(med[s])).join(" ")}`);
      rows.push([label, h.name, mode, kind, vs.length, ...STAGES.map((s) => med[s] ?? "")].join(","));
    }
  }
}
const header = ["label", "host", "mode", "kind", "n", ...STAGES].join(",");
console.log(`\nCSV\n${header}\n${rows.join("\n")}`);
const csv = value("csv", null);
if (csv) fs.appendFileSync(csv, `${fs.existsSync(csv) ? "" : `${header}\n`}${rows.join("\n")}\n`);
const out = value("out", null);
if (out) fs.writeFileSync(out, JSON.stringify(visits, null, 1));
