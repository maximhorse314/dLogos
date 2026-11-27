#!/usr/bin/env node
/**
 * check:reveal — does each region stream as soon as its own data is ready? (docs/playbooks/page.md §5)
 *
 * Usage (a URL, or a running local server, e.g. `npx next start -p 3324`):
 *   npm run check:reveal -- <url> [<url> ...] [--runs=N] [--gap=MS] [--window=MS] [--cookie=name=value;...] [--json] [--strict]
 *   npm run check:reveal -- --sitemap=<origin>/sitemap-guests.xml --pick=3 [--host=<origin>]
 *
 * For each URL it reads the HTML stream with plain `fetch` (no browser, so the times are when the
 * server sent each part, not when React shows it) and prints:
 *
 * - the response (status, `x-vercel-cache`, `age`, `server-timing`), time to headers and each chunk;
 * - every Suspense boundary: React writes its fallback after `<!--$?--><template id="B:x">`, the
 *   content later as `<div hidden id="S:y">…</div>` and reveals it with `$RC("B:x","S:y")` (`$RR`
 *   with resources, `$RX` an error); a segment left open in a resumed (PPR) render is a
 *   `<template id="P:z">` filled by `$RS("S:z","P:z")`. A boundary's REGION is its fallback's
 *   `data-skeleton` id, else its content's `data-skeleton-target` id (`SectionSkeleton.tsx`
 *   `skeletonId` / `skeletonTarget`), else a label for the regions with no box (the skeleton-fit
 *   `<style>`s, JSON-LD), else `anon`. A boundary inside another is visible only once its parent is,
 *   so each has an ARRIVAL time (its `$RC` in the stream) and a VISIBLE time (the later of its own
 *   and its parent's). Regions already in the first HTML (a saved page) are listed as inline.
 * - BURSTS: regions whose reveals arrive in the same flush (within `--window` ms, default 20) that
 *   read different DATA SOURCES (the per-page table below). A region revealed beside another of a
 *   different source may have waited for it, a shared gate. It is a suspicion, not a proof (two
 *   reads can answer together): the render test proves it (`nominationReveal.pglite.ts`). Reveals
 *   in the first flush are left out: they were rendered before the response started (the
 *   prerendered shell, or every cached region of a saved page) and waited for nothing.
 *   `--strict` exits 1 when there is a burst.
 *
 * `--sitemap` picks `--pick` random URLs from a sitemap (fresh pairs, an uncached first visit) and
 * rewrites their host to `--host` (default: the sitemap's own origin; a preview's sitemap lists the
 * production host). `--runs=2` fetches each URL twice. On a detail route the first visit of an unlisted
 * URL gets the route's fallback shell (`x-nextjs-prerender: 1`, printed as `doc=fallback`) and Vercel
 * saves the URL's own page in the background 2-5 s later (measured 2026-10-21, #2555 preview); until
 * then a revisit gets the fallback shell again. `--gap=MS` waits between runs: `--runs=2 --gap=6000`
 * measures the saved page (`doc=saved`, the cached regions in the first flush).
 *
 * Note: React 19.2 batches reveals in the browser (`$RV` on a frame, then at most every 300 ms), so
 * a reader can see two regions appear together that arrived apart; this script reports arrival.
 */

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const value = (name, fallback) => {
  const f = flag(name);
  return f && f.includes("=") ? f.slice(f.indexOf("=") + 1) : fallback;
};
const runs = Number(value("runs", "1"));
const gapMs = Number(value("gap", "0"));
const windowMs = Number(value("window", "20"));
const asJson = Boolean(flag("json"));
const strict = Boolean(flag("strict"));
const cookie = value("cookie", "");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

/**
 * Each page's regions by data source: what the region renders from. Two regions of different
 * sources revealed in one flush is a burst. A region not listed has source "?" (never a burst).
 * Nomination page: `app/(app)/podcasts/[slug]/guests/[xHandle]` (regions.tsx, sectionRegistry.tsx).
 */
const PAGES = [
  {
    name: "nomination",
    path: /^\/podcasts\/[^/]+\/guests\/[^/]+\/?$/,
    sources: {
      // One boundary around the whole page (production before the region split): every read.
      page: "all",
      // Entity tier: the pair's identity (`core`).
      hero: "core",
      nav: "core",
      breadcrumbs: "core",
      head: "core",
      sponsor: "core",
      // Content tier: the sections bundle, discovery, catalysts, updates, voices, shape.
      "skeleton-fit": "content",
      sections: "content",
      context: "content",
      voices: "content",
      why: "content", // the voices section's legacy id (production before the region split)
      catalysts: "content",
      updates: "content",
      shape: "content",
      featured_videos: "content",
      deep_dive: "content",
      related: "content",
      share: "content",
      // The stats card's frame (cached); its numbers and ticker are the live hole inside it.
      pulse: "core",
      // Live tier (per request): counts, supporter lists, boards, the activity feed.
      "pulse > pulse": "live",
      pledges: "live",
      supporters: "live",
      // Viewer holes: the session, then the live model, and the viewer's own row when signed in
      // ("viewer" counts as "live" for a signed-out visit: no `--cookie`).
      banner: "viewer",
      "vote-card": "viewer",
      "vote-card-mobile": "viewer",
      "hub-card": "viewer",
      "champion-hub": "viewer",
      // Site-wide reads.
      "recent-votes": "recent-votes",
      "footer-strip": "layout",
    },
  },
];

function pageOf(url) {
  const path = new URL(url).pathname;
  return PAGES.find((p) => p.path.test(path)) ?? { name: "page", sources: {} };
}

/** Skips `<script>`, `<style>` and `<template>` bodies and comments when scanning markup. */
const RAW = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g;

/** The end offset of the element opened at `start` (`<div …>`), by `<div` / `</div>` depth. */
function elementEnd(html, start) {
  const re = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<div\b[^>]*>|<\/div>/g;
  re.lastIndex = start;
  let depth = 0;
  for (let m; (m = re.exec(html)); ) {
    if (m[0].startsWith("</div")) {
      if (--depth === 0) return re.lastIndex;
    } else if (m[0].startsWith("<div")) depth++;
  }
  return html.length;
}

/** The fallback after a boundary's template: up to its matching `<!--/$-->`. */
function fallbackEnd(html, start) {
  const re = /<!--(\$[?!~]?|\/\$)-->/g;
  re.lastIndex = start;
  let depth = 0;
  for (let m; (m = re.exec(html)); ) {
    if (m[1] === "/$") {
      if (depth-- === 0) return m.index;
    } else depth++;
  }
  return html.length;
}

/**
 * A region with no skeleton box, from its content: the whole page under one boundary (a page-wide
 * fallback, as before the region split), a list of sections, one section or block by its own id,
 * the skeleton-fit `<style>`s, the JSON-LD.
 */
function labelOf(content) {
  const bare = content.replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/g, "");
  const sections = (bare.match(/data-section-ref-key=/g) ?? []).length;
  if (sections >= 2 && /data-mobile-vote-card|<h1\b/.test(bare)) return "page";
  if (/<style>\[data-[a-z-]+-page\]\{--sk-/.test(bare)) return "skeleton-fit";
  if (sections >= 2) return "sections";
  const own = /^<div hidden id="S:[0-9a-f]+">\s*<(?:section|div)\b[^>]*?\sid="([^"]+)"/.exec(bare)?.[1];
  if (own) return own;
  if (/application\/ld\+json/.test(bare)) return "head";
  if (!bare.replace(RAW, "").replace(/<template id="[PB]:[0-9a-f]+"><\/template>/g, "").trim()) return "(empty)";
  return null;
}

async function measure(url) {
  const t0 = performance.now();
  const res = await fetch(url, { headers: { accept: "text/html", "user-agent": UA, ...(cookie ? { cookie } : {}) }, redirect: "manual" });
  const headersAt = performance.now() - t0;
  const head = (name) => res.headers.get(name);
  const chunks = []; // [ms, bytes, endOffset]
  let html = "";
  if (res.body) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { value: bytes, done } = await reader.read();
      if (done) break;
      html += dec.decode(bytes, { stream: true });
      chunks.push([performance.now() - t0, bytes.length, html.length]);
    }
  }
  const timeAt = (offset) => {
    for (let i = 0; i < chunks.length; i++) if (offset < chunks[i][2]) return { ms: chunks[i][0], chunk: i };
    return { ms: chunks.at(-1)?.[0] ?? headersAt, chunk: chunks.length - 1 };
  };

  // Segments: where each S:x's content sits, and the boundaries / placeholders inside it.
  const segments = new Map();
  for (const m of html.matchAll(/<div hidden id="(S:[0-9a-f]+)">/g)) {
    segments.set(m[1], { id: m[1], start: m.index, end: elementEnd(html, m.index) });
  }
  const segmentAt = (offset) => {
    for (const s of segments.values()) if (offset > s.start && offset < s.end) return s.id;
    return null;
  };
  const contentOf = (segId, seen = new Set()) => {
    // A segment's content, with each placeholder P:z replaced by the segment that fills it (S:z).
    const s = segments.get(segId);
    if (!s || seen.has(segId)) return "";
    seen.add(segId);
    const raw = html.slice(s.start, s.end);
    return raw.replace(/<template id="P:([0-9a-f]+)"><\/template>/g, (_, z) => contentOf(`S:${z}`, seen));
  };

  // Boundaries: their fallback's skeleton and the segment they sit in.
  const boundaries = new Map();
  for (const m of html.matchAll(/<!--\$\?--><template id="(B:[0-9a-f]+)"><\/template>/g)) {
    const from = m.index + m[0].length;
    const fallback = html.slice(from, fallbackEnd(html, from));
    const skeletons = [...new Set([...fallback.matchAll(/data-skeleton="([^"]+)"/g)].map((s) => s[1]))];
    // A viewer hole's hidden default names its hole when its root carries `data-viewer-hole` (proposed for `ViewerSlot`).
    const hole = /^<[a-z]+\b[^>]*\sdata-viewer-hole="([^"]+)"/.exec(fallback)?.[1];
    boundaries.set(m[1], {
      id: m[1],
      at: m.index,
      inSegment: segmentAt(m.index),
      // A list's fallback holds each item's skeleton: the list is its own region (named from its content).
      skeleton: hole ? `hole:${hole}` : skeletons.length === 1 ? skeletons[0] : null,
    });
  }
  // Which boundary owns a segment (`$RC`), and which segment a placeholder's filler belongs to.
  const instructions = [];
  for (const m of html.matchAll(/\$(RC|RR|RX|RS)\("([^"]+)"(?:,\s*"([^"]+)")?/g)) {
    const { ms, chunk } = timeAt(m.index);
    instructions.push({ op: m[1], a: m[2], b: m[3] ?? null, offset: m.index, ms, chunk });
  }
  const ownerOfSegment = new Map(); // S:y -> B:x
  for (const i of instructions) if ((i.op === "RC" || i.op === "RR") && i.b) ownerOfSegment.set(i.b, i.a);
  const fillerParent = new Map(); // S:z -> the segment its P:z sits in
  for (const s of segments.values()) {
    for (const m of html.slice(s.start, s.end).matchAll(/<template id="P:([0-9a-f]+)">/g)) fillerParent.set(`S:${m[1]}`, s.id);
  }
  /** The boundary a segment's content belongs to (through placeholders), or null for the shell. */
  const boundaryOfSegment = (segId) => {
    for (let s = segId, hops = 0; s && hops < 50; hops++) {
      if (ownerOfSegment.has(s)) return ownerOfSegment.get(s);
      s = fillerParent.get(s);
    }
    return null;
  };

  const page = pageOf(url);
  const reveals = [];
  for (const i of instructions) {
    if (i.op !== "RC" && i.op !== "RR" && i.op !== "RX") continue;
    const b = boundaries.get(i.a) ?? { id: i.a, inSegment: null, skeleton: null };
    const content = i.b ? contentOf(i.b) : "";
    const target = /data-skeleton-target="([^"]+)"/.exec(content)?.[1] ?? null;
    const region = b.skeleton ?? target ?? labelOf(content) ?? "anon";
    reveals.push({
      boundary: i.a,
      segment: i.b,
      region,
      error: i.op === "RX",
      parent: b.inSegment ? boundaryOfSegment(b.inSegment) : null,
      arrival: i.ms,
      chunk: i.chunk,
      bytes: content.length,
    });
  }
  const byBoundary = new Map(reveals.map((r) => [r.boundary, r]));
  const visibleAt = (r, depth = 0) => {
    const p = r.parent && byBoundary.get(r.parent);
    return p && depth < 50 ? Math.max(r.arrival, visibleAt(p, depth + 1)) : r.arrival;
  };
  const pathOf = (r, depth = 0) => {
    const p = r.parent && byBoundary.get(r.parent);
    return p && depth < 50 ? `${pathOf(p, depth + 1)} > ${r.region}` : r.region;
  };
  for (const r of reveals) {
    r.visible = visibleAt(r);
    r.path = pathOf(r);
    const source = page.sources[r.path] ?? page.sources[r.region] ?? (r.region.startsWith("hole:") ? "viewer" : "?");
    r.source = source === "viewer" && !cookie ? "live" : source;
    // In the first flush: rendered before the response started (the prerendered shell or a saved page), waiting for nothing.
    r.inShell = r.arrival - (chunks[0]?.[0] ?? 0) <= windowMs;
  }

  // Regions in the first HTML: a target outside every segment (the shell or a saved page).
  const shellEnd = Math.min(...[...segments.values()].map((s) => s.start), html.length);
  const inline = [...new Set([...html.slice(0, shellEnd).matchAll(/data-skeleton-target="([^"]+)"/g)].map((m) => m[1]))];

  // Bursts: reveals of page regions (known source) in one flush (chained within the window), more than one source.
  const known = reveals.filter((r) => r.source !== "?" && r.source !== "layout" && !r.inShell).sort((x, y) => x.arrival - y.arrival);
  const flushes = [];
  for (const r of known) {
    const last = flushes.at(-1);
    if (last && r.arrival - last.at(-1).arrival <= windowMs) last.push(r);
    else flushes.push([r]);
  }
  const bursts = flushes
    .filter((f) => new Set(f.map((r) => r.source)).size > 1)
    .map((f) => ({
      at: Math.round(f[0].arrival),
      regions: f.map((r) => `${r.region}(${r.source})`),
      sources: [...new Set(f.map((r) => r.source))],
    }));

  return {
    url,
    page: page.name,
    status: res.status,
    cache: head("x-vercel-cache"),
    age: head("age"),
    cacheControl: head("cache-control"),
    serverTiming: head("server-timing"),
    vercelId: head("x-vercel-id"),
    // A build-time prerender (a page without params, the one saved page, or a detail route's fallback
    // shell) carries `x-nextjs-prerender: 1`; a URL's own page saved after its first visit does not.
    prerendered: head("x-nextjs-prerender") === "1",
    headersAt: Math.round(headersAt),
    firstChunk: Math.round(chunks[0]?.[0] ?? 0),
    lastChunk: Math.round(chunks.at(-1)?.[0] ?? 0),
    chunks: chunks.length,
    bytes: html.length,
    inline,
    reveals: reveals.map((r) => ({ ...r, arrival: Math.round(r.arrival), visible: Math.round(r.visible) })),
    bursts,
  };
}

/**
 * What the CDN served: a detail route's fallback shell (a build-time prerender with no page region in
 * its first HTML), another build-time prerender, a URL's own page saved after a visit, or a dynamic
 * render (`no-store`).
 */
function docOf(m) {
  if (m.prerendered) return m.inline.length ? "prerender" : "fallback";
  return /public/.test(m.cacheControl ?? "") ? "saved" : "dynamic";
}

function print(m) {
  const lines = [];
  lines.push(`\n${m.url}`);
  lines.push(
    `  ${m.status} cache=${m.cache ?? "-"} doc=${docOf(m)} age=${m.age ?? "-"} cache-control=${m.cacheControl ?? "-"}${m.vercelId ? ` id=${m.vercelId}` : ""}`,
  );
  if (m.serverTiming) lines.push(`  server-timing: ${m.serverTiming}`);
  lines.push(`  headers ${m.headersAt} ms, first chunk ${m.firstChunk} ms, last ${m.lastChunk} ms, ${m.chunks} chunks, ${(m.bytes / 1024).toFixed(0)} KB`);
  if (m.inline.length) lines.push(`  inline (in the first HTML): ${m.inline.join(", ")}`);
  lines.push(`  ${"arrive".padStart(6)} ${"visible".padStart(7)}  ${"source".padEnd(12)} region (boundary)`);
  for (const r of [...m.reveals].sort((a, b) => a.visible - b.visible || a.arrival - b.arrival)) {
    if (r.region === "anon" || r.region === "(empty)") continue;
    lines.push(
      `  ${String(r.arrival).padStart(6)} ${String(r.visible).padStart(7)}  ${r.source.padEnd(12)} ${r.path} (${r.boundary}${r.error ? ", ERROR" : ""}${r.inShell ? ", first flush" : ""})`,
    );
  }
  const hidden = m.reveals.filter((r) => r.region === "anon" || r.region === "(empty)");
  if (hidden.length) {
    lines.push(`  + ${hidden.length} boundaries with no region (layout, side effects, empty holes): ${hidden.map((r) => `${r.boundary}@${r.arrival}`).join(" ")}`);
  }
  if (m.bursts.length) {
    for (const b of m.bursts) lines.push(`  BURST @ ${b.at} ms: ${b.regions.length} regions, ${b.sources.length} sources [${b.sources.join(", ")}]: ${b.regions.join(" ")}`);
  } else lines.push(`  no bursts (window ${windowMs} ms)`);
  console.log(lines.join("\n"));
}

async function pickFromSitemap() {
  const sitemap = value("sitemap", null);
  if (!sitemap) return [];
  const host = value("host", new URL(sitemap).origin);
  const xml = await (await fetch(sitemap, { headers: { "user-agent": UA } })).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const n = Number(value("pick", "3"));
  const picked = [];
  while (picked.length < Math.min(n, locs.length)) {
    const loc = locs.splice(Math.floor(Math.random() * locs.length), 1)[0];
    const u = new URL(loc);
    picked.push(`${host}${u.pathname}${u.search}`);
  }
  return picked;
}

const urls = [...args.filter((a) => !a.startsWith("--")), ...(await pickFromSitemap())];
if (urls.length === 0) {
  console.error(
    "usage: npm run check:reveal -- <url> [<url> ...] [--runs=N] [--gap=MS] [--window=MS] [--cookie=...] [--json] [--strict]\n" +
      "       npm run check:reveal -- --sitemap=<origin>/sitemap-guests.xml --pick=3 [--host=<origin>]",
  );
  process.exit(2);
}

const results = [];
for (const url of urls) {
  for (let run = 0; run < runs; run++) {
    if (run > 0 && gapMs > 0) await new Promise((r) => setTimeout(r, gapMs));
    const m = await measure(url);
    m.run = run + 1;
    results.push(m);
    if (!asJson) print(m);
  }
}
if (asJson) console.log(JSON.stringify(results, null, 2));
if (strict && results.some((m) => m.bursts.length)) process.exit(1);
