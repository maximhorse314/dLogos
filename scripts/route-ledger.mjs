#!/usr/bin/env node
// Writes docs/features/api/route-ledger.md: every API route (app/api route handlers; there is no
// Pages Router), the code that calls it, and its status. Callers are string literals (and `${CONST}/…` templates) naming the route,
// resolved like Next resolves a URL, then classed by what reaches the calling file through
// imports: App Router code, the admin and the prototypes waiting in legacy/to-port/, the retired
// code in legacy/pages-router/ (neither is served: they keep no route alive), other routes, the
// workers. `--legacy` lists the unserved legacy/pages-router/api and legacy/to-port/api routes too.
// Comments, tests, mocks and unreachable files never count as callers.
// Usage: npm run routes:ledger
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const ts = createRequire(path.join(ROOT, "package.json"))("typescript");
const OUT = path.join(ROOT, "docs/features/api/route-ledger.md");
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

// ---- what never counts, what is HTTP-only by nature, what the scan cannot see

/** HTTP-only by nature (CLAUDE.md §3 rule 14): kept whatever the scan finds. */
const KEEP = {
  "/api/sitemap.xml": "crawlers (next.config.js rewrite)",
  "/api/sitemap-static.xml": "crawlers (next.config.js rewrite)",
  "/api/sitemap-podcasts.xml": "crawlers (next.config.js rewrite)",
  "/api/sitemap-guests.xml": "crawlers (next.config.js rewrite)",
  "/api/sitemap-speakers.xml": "crawlers (next.config.js rewrite)",
  "/api/sitemap-blog.xml": "crawlers (next.config.js rewrite)",
  "/api/sitemap-episodes.xml": "crawlers (next.config.js rewrite)",
  "/api/llms-full.txt": "AI crawlers (public/llms.txt, robots.txt)",
  "/api/dev/reset": "demo-mode reset (docs/features/demo-mode)",
  "/api/v2/generate-jwt": "auth (short-lived API token, signed only for the identity cookie)",
  "/api/v2/mux/webhook": "Mux webhook (signed: `mux-signature`, `MUX_WEBHOOK_SECRET`)",
  "/api/v2/stripe/webhook": "Stripe webhook (signed: `stripe-signature`, `STRIPE_WEBHOOK_SECRET`): pledge and boost finalization",
  "/api/v2/partner/episodes/[id]": "partner API (API token)",
  "/api/v2/partner/episodes/latest": "partner API (API token)",
  "/api/v2/partner/episodes/process": "partner API (API token)",
  "/api/v2/partner/podcasts/resolve": "partner API (API token): an RSS feed URL to our podcast id and slug",
  "/api/v2/product/nominations/[slug]/[handle]": "orchestrator (PRODUCT_API_KEY)",
  "/api/v2/product/nominations/[slug]/[handle]/seeding-status": "orchestrator (PRODUCT_API_KEY)",
  "/api/v2/product/seeding/overview": "orchestrator (PRODUCT_API_KEY)",
  "/api/v2/product/speakers/from-web": "orchestrator (PRODUCT_API_KEY)",
  "/api/v2/external/upload-votes": "external vote import (x-api-key)",
  "/api/v2/share-images/draw": "the share-image generator: the one function that carries @napi-rs/canvas (internal, signed; app/_shared/share/draws.ts)",
  "/api/v2/blog/posts": "blog agent (create-dlogos-blog skill)",
  "/api/v2/blog/posts/[id]": "blog agent (create-dlogos-blog skill)",
  "/api/v2/blog/posts/by-slug/[slug]": "blog agent (create-dlogos-blog skill)",
  "/api/v2/admin/episodes/sync-watched": "cron (supabase/functions/episode-video-sweep-trigger)",
};

/** Callers the scan cannot resolve: the URL is assembled by a helper from a variable segment. */
const EXTRA_CALLERS = {
  "/api/v2/signatures/[id]/feature": ["components/petition/PetitionSignaturesTable.tsx"],
};

// ---- source files

const SKIP = new Set(["node_modules", ".git", "coverage", "storybook-static"]);
const SKIP_ROOT = new Set(["docs", "public", "design", "data", "mocks"]);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith(".next") || (dir === ROOT && (SKIP_ROOT.has(e.name) || e.name.startsWith(".")))) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(e.name)) out.push(p);
  }
  return out;
}
const SELF = "scripts/route-ledger.mjs";
const src = new Map(walk(ROOT).map((f) => [rel(f), fs.readFileSync(f, "utf8")]).filter(([f]) => f !== SELF));

// ---- routes

const isAppRoute = (f) => /^app\/api\/(?!.*__tests__).*\/route\.ts$/.test(f);
const LEGACY = "legacy/pages-router/";
const TO_PORT = "legacy/to-port/";
const WITH_LEGACY = process.argv.includes("--legacy");
const routes = [...src.keys()]
  .filter((f) => isAppRoute(f) || (WITH_LEGACY && (f.startsWith(LEGACY + "api/") || f.startsWith(TO_PORT + "api/"))))
  .map((file) => {
    const router = file.startsWith("app/") ? "app" : file.startsWith(LEGACY) ? "legacy" : "to-port";
    const url =
      router === "app"
        ? "/" + file.replace(/^app\//, "").replace(/\/route\.ts$/, "")
        : ("/" + file.replace(/^legacy\/(pages-router|to-port)\//, "").replace(/(\.preview)?\.(ts|tsx|js)$/, "")).replace(/\/index$/, "");
    // A route handler's own folder (route.ts and the handler.ts it runs) is the route, not a caller.
    const own = router === "app" ? file.replace(/route\.ts$/, "") : file;
    return { file, own, router, url, segs: url.split("/").filter(Boolean), callers: new Map() };
  })
  .sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));

function splitSegs(str) {
  const segs = [];
  let cur = "", d = 0;
  for (let k = 0; k < str.length; k++) {
    if (str.startsWith("${", k)) { d++; cur += "${"; k++; continue; }
    const c = str[k];
    if (d > 0) { if (c === "{") d++; if (c === "}") d--; cur += c; continue; }
    if (c === "/") { if (cur) segs.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur) segs.push(cur);
  return segs;
}
function resolveUrl(str) {
  const segs = splitSegs(str.replace(/(\.ts)?[.:]*$/, "").replace(/\/index$/, ""));
  const last = segs[segs.length - 1];
  if (last && /^[^$]+\$\{.*\}$/.test(last)) segs[segs.length - 1] = last.replace(/\$\{.*$/, "");
  let best = null, bestScore = -1;
  for (const r of routes) {
    if (r.segs.length !== segs.length) continue;
    let score = 0, ok = true;
    for (let k = 0; k < segs.length && ok; k++) {
      if (/^\[.*\]$/.test(r.segs[k])) continue;
      if (r.segs[k] === segs[k]) score += 2;
      else ok = false;
    }
    if (ok && score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}
/** `/api/…` substrings of a literal, up to the first query/fragment/quote. */
function apiPaths(text) {
  const out = [];
  let i = 0;
  while ((i = text.indexOf("/api/", i)) !== -1) {
    let j = i, d = 0, s = "";
    while (j < text.length) {
      if (d === 0 && text.startsWith("${", j)) { d = 1; s += "${"; j += 2; continue; }
      const c = text[j];
      if (d > 0) { if (c === "{") d++; if (c === "}") d--; s += c; j++; continue; }
      if (/["'`\s?#,)<>\\;]/.test(c)) break;
      s += c; j++;
    }
    out.push(s.replace(/\/$/, ""));
    i = j;
  }
  return out;
}
function literalPaths(file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const consts = {};
  const isLit = (n) => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n));
  (function collect(n) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && isLit(n.initializer)) {
      const t = n.initializer.getText().slice(1, -1);
      if (t.startsWith("/api/")) consts[n.name.text] = t;
    }
    ts.forEachChild(n, collect);
  })(sf);
  const out = [];
  // A Server Action's rate-limit key names the route whose budget it shares (`overLimit(path, max)`), not a call to it.
  const isLimitKey = (n) => ts.isCallExpression(n.parent) && ts.isIdentifier(n.parent.expression) && n.parent.expression.text === "overLimit";
  (function visit(n) {
    if (isLit(n) && isLimitKey(n)) return;
    if (isLit(n)) {
      let t = n.getText();
      const head = ts.isTemplateExpression(n) && n.head.text === "" && n.templateSpans[0].expression;
      if (head && ts.isIdentifier(head) && consts[head.text]) t = "`" + consts[head.text] + t.slice(t.indexOf("}") + 1);
      out.push(...apiPaths(t));
      return;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && ts.isIdentifier(n.left) && consts[n.left.text] && isLit(n.right)) {
      out.push(...apiPaths("`" + consts[n.left.text] + n.right.getText().slice(1)));
    }
    ts.forEachChild(n, visit);
  })(sf);
  return out;
}

// ---- import graph and what reaches each file

const EXTS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.js"];
const IMPORT = /(?:import|export)\s[^'"`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;
const graph = new Map();
for (const [f, t] of src) {
  const deps = new Set();
  for (const m of t.matchAll(IMPORT)) {
    const spec = m[1] || m[2] || m[3] || m[4];
    let base;
    if (spec.startsWith("@/")) base = spec.slice(2);
    else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(f), spec);
    else continue;
    base = path.posix.normalize(base);
    const hit = EXTS.map((e) => base + e).find((p) => src.has(p));
    if (hit) deps.add(hit);
  }
  graph.set(f, deps);
}
const isTest = (f) => /(__tests__|\.test\.|\.spec\.|\.stories\.|\.pglite\.)/.test(f);
function reach(roots) {
  const seen = new Set(roots), stack = [...roots];
  while (stack.length) for (const d of graph.get(stack.pop()) || []) if (!seen.has(d)) { seen.add(d); stack.push(d); }
  return seen;
}
const keys = [...src.keys()].filter((f) => !isTest(f));
const TIERS = {
  app: reach(keys.filter((f) => f.startsWith("app/") && !f.startsWith("app/api/")).concat(["proxy.ts", "next.config.js"])),
  admin: reach(keys.filter((f) => f.startsWith(TO_PORT + "admin/") || /^legacy\/to-port\/(_app|_document|_error)\.tsx$/.test(f))),
  prototype: reach(keys.filter((f) => f.startsWith(TO_PORT + "prototypes/"))),
  "to-port": reach(keys.filter((f) => f.startsWith(TO_PORT + "api/"))),
  route: reach(keys.filter((f) => f.startsWith("app/api/"))),
  legacy: reach(keys.filter((f) => f.startsWith(LEGACY))),
  worker: reach(keys.filter((f) => /^(ops-runner\/src|worker|supabase\/functions|scripts)\//.test(f))),
};
const tiersOf = (f) => (isTest(f) ? [] : Object.keys(TIERS).filter((k) => TIERS[k].has(f)));

for (const [f, t] of src) {
  if (isTest(f)) continue;
  for (const p of literalPaths(f, t)) {
    const r = resolveUrl(p);
    if (r && !(r.router === "app" ? f.startsWith(r.own) && !f.slice(r.own.length).includes("/") : r.file === f)) r.callers.set(f, tiersOf(f));
  }
}
for (const [url, files] of Object.entries(EXTRA_CALLERS)) {
  const r = routes.find((x) => x.url === url);
  if (!r) continue; // a route retired to legacy/
  for (const f of files) r.callers.set(f, tiersOf(f));
}

// ---- status

function classify(r) {
  const tiers = new Set([...r.callers.values()].flat());
  if (KEEP[r.url]) return ["keep", KEEP[r.url]];
  if (tiers.has("app") || tiers.has("route") || tiers.has("worker")) return ["app", ""];
  if (tiers.has("admin") || tiers.has("prototype") || tiers.has("to-port")) return ["to-port", ""];
  if (tiers.size) return ["legacy-only", ""];
  return ["deprecated", "no caller"];
}
const short = (f) =>
  f.replace(/^app\/\((app|standalone)\)\//, "app/…/").replace(/^legacy\/pages-router\//, "legacy/…/").replace(/^legacy\/to-port\//, "to-port/…/");
function callerCell(r) {
  const by = {};
  for (const [f, tiers] of r.callers) {
    if (!tiers.length) continue;
    const t = ["app", "admin", "prototype", "to-port", "legacy"].find((k) => tiers.includes(k)) ?? tiers[0];
    (by[t] = by[t] || []).push(f);
  }
  return Object.entries(by)
    .map(([t, fs]) => `${t}: ${fs.slice(0, 3).map((f) => "`" + short(f) + "`").join(", ")}${fs.length > 3 ? ` +${fs.length - 3}` : ""}`)
    .join("<br>");
}

/** App Router routes whose callers all wait in legacy/to-port, and why they stay served. */
const SERVED_ANYWAY = {};

function note(r, status) {
  if (r.router === "to-port") return "unserved: waits in legacy/to-port/api to be ported";
  if (r.router === "legacy") return "unserved: retired to legacy/pages-router/api";
  if (SERVED_ANYWAY[r.url]) return SERVED_ANYWAY[r.url];
  if (status === "to-port") return "only legacy/to-port calls it: move it to legacy/to-port/api";
  if (status === "legacy-only") return "only legacy/pages-router calls it: retire it to legacy/pages-router/api";
  if (status === "deprecated") return "deprecated, deleted in its own PR";
  return "";
}

const rows = routes.map((r) => ({ r, s: classify(r) }));
const counts = rows.reduce((a, { s }) => ((a[s[0]] = (a[s[0]] || 0) + 1), a), {});
const order = ["app", "keep", "to-port", "legacy-only", "deprecated"];
const served = routes.filter((r) => r.router === "app").length;
const unserved = routes.length - served;

const head = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8").split("<!-- ledger:begin -->")[0] : "";
const table = [
  "<!-- ledger:begin -->",
  `${routes.length} routes: ${order.map((k) => `${counts[k] || 0} ${k}`).join(" · ")}. Served (app/api): ${served}${unserved ? `; unserved (legacy/): ${unserved}` : ""}.`,
  "",
  "| Route | Router | Status | Callers | Note |",
  "|---|---|---|---|---|",
  ...rows.map(({ r, s }) => `| \`${r.url}\` | ${r.router} | ${s[0]} | ${callerCell(r) || "none"} | ${[s[1], note(r, s[0])].filter(Boolean).join("; ")} |`),
  "<!-- ledger:end -->",
  "",
].join("\n");
fs.writeFileSync(OUT, head + table);
console.log(`${routes.length} routes: ${order.map((k) => `${counts[k] || 0} ${k}`).join(", ")}; served: ${served}, unserved: ${unserved}`);
if (process.argv.includes("--list")) for (const { r, s } of rows) console.log(s[0].padEnd(11), r.router.padEnd(7), r.url);
