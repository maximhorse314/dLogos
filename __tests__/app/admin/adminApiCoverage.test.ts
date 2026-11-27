import fs from "fs";
import path from "path";

/**
 * EVERY API CALL /ADMIN MAKES HAS A ROUTE THAT ANSWERS ITS METHOD (legacy/to-port/README.md,
 * "/admin is mounted"). The mount once counted a call served because its PATH matched a route,
 * while that route answered GET only: Add New Podcast POSTed to the public typeahead and got an
 * empty 405. So this walks the browser code /admin bundles (from `app/(app)/admin/page.tsx`,
 * stopping at "use server" modules, which run on the server), finds every `/api/…` URL, reads the
 * method of the `fetch(` it sits in, and checks a route (an `app/api` route handler or a
 * `pages/api` stub over legacy/) serves that path and that method.
 *
 * A URL outside a `fetch(` (a cache key, a helper's argument) is checked for its path only. One
 * that is not a call /admin makes is listed in `NOT_CALLED` with the reason.
 */

const ROOT = path.resolve(__dirname, "../../..");
const ENTRY = path.join(ROOT, "app/(app)/admin/page.tsx");
const EXTS = [".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"];
const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

/** `file|url` → why it is not a call /admin makes. Each entry must still occur (checked below). */
const NOT_CALLED: Record<string, string> = {
  "hooks/useBlogPosts.ts|/api/v2/blog/posts/by-slug/X": "useBlogPost(slug): /admin's blog tab never calls it",
  "lib/images/renderable.ts|/api/v2/image-proxy": "the retired proxy's path, matched to unwrap old stored URLs",
  "hooks/usePledges.ts|/api/v2/pledges": "a backer's own pledges (useUserPledges): not used by /admin",
  "hooks/usePledges.ts|/api/v2/pledges/X": "a backer's pledge detail: not used by /admin",
  "hooks/usePledges.ts|/api/v2/pledges/X/cancel-later": "a backer's revoke: not used by /admin",
  "hooks/usePledges.ts|/api/v2/pledges/organizations": "the public directory; /admin reads the admin one",
  "utils/swrKeys.ts|/api/v2/podcast-favorites/X": "an SWR cache key, not a request",
  "utils/swrKeys.ts|/api/v2/podcast-nomination": "an SWR cache key, not a request",
  "utils/swrKeys.ts|/api/v2/podcast-nomination/X/votes": "an SWR cache key, not a request",
  "utils/swrKeys.ts|/api/v2/podcasts/X/favorites": "an SWR cache key, not a request",
  "utils/swrKeys.ts|/api/v2/podcasts/X/nominations": "an SWR cache key, not a request",
  "components/admin/SetHostsPodcastModal.tsx|/api/v2/profiles": "a cache-key prefix it revalidates, not a request",
  "components/nomination/EditNominationLayoutModal.tsx|/api/v2/podcasts/X/nominations/X/metadata":
    "imported for its section helpers (sectionTitleHelpers); /admin never renders the modal",
  "components/admin/InfographicGenerator.tsx|/api/v2/infographic-preview": "the Graphics tab, offline",
  "components/admin/InfographicGenerator.tsx|/api/v2/podcasts/X/infographic": "the Graphics tab, offline",
  "components/admin/InfographicGenerator.tsx|/api/v2/podcasts/X/infographic-figma": "the Graphics tab, offline",
  "components/admin/InfographicGenerator.tsx|/api/v2/podcasts/X/infographic-figma-topics": "the Graphics tab, offline",
  "components/admin/InfographicGenerator.tsx|/api/v2/podcasts/X/nominations": "the Graphics tab, offline",
};

function resolve(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  for (const e of EXTS) if (fs.existsSync(base + e)) return base + e;
  return null;
}

/** The browser graph: value imports only, cut at "use server" modules. */
function clientFiles(): string[] {
  const seen = new Set([ENTRY]);
  const queue = [ENTRY];
  const out: string[] = [];
  while (queue.length) {
    const file = queue.shift() as string;
    const src = fs.readFileSync(file, "utf8");
    if (/^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use server["']/.test(src)) continue;
    out.push(file);
    const re = /(import|export)(\s+type)?\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (let m = re.exec(src); m; m = re.exec(src)) {
      if (m[2]) continue;
      const target = resolve(file, m[3] ?? m[4]);
      if (target && !seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return out;
}

/** The URL starting at `at`, every `${…}` (nesting included) read as one segment `X`. */
function urlAt(src: string, at: number): string {
  let out = "";
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (c === "$" && src[i + 1] === "{") {
      let depth = 0;
      for (; i < src.length; i++) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}" && --depth === 0) break;
      }
      out += "X";
      continue;
    }
    if (/[`'"?\s#]/.test(c)) break;
    out += c;
  }
  return out.replace(/\/$/, "").replace(/X+/g, "X").replace(/([^/])X$/, "$1");
}

/** The method of the `fetch(` call `at` sits in (GET by default), or null when it is in none. */
function methodAt(src: string, at: number): string | null {
  const before = src.slice(Math.max(0, at - 160), at);
  const call = before.lastIndexOf("fetch(");
  if (call < 0 || /[;}]\s*$/.test(before.slice(call)) || before.slice(call).includes(";")) return null;
  let depth = 0;
  let end = at;
  for (let i = at - before.length + call + "fetch".length; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && --depth === 0) {
      end = i;
      break;
    }
  }
  const m = src.slice(at, end).match(/method:\s*["'`](\w+)["'`]/);
  return m ? m[1].toUpperCase() : "GET";
}

interface Route {
  url: string;
  re: RegExp;
  methods: Set<string>;
  file: string;
}

function methodsOf(src: string): Set<string> {
  const ms = new Set<string>();
  const add = (re: RegExp, group = 1) => {
    for (let m = re.exec(src); m; m = re.exec(src)) ms.add(m[group]);
  };
  for (const list of src.match(/allowedMethods:\s*\[[^\]]*\]/g) ?? []) for (const x of list.match(/["'](\w+)["']/g) ?? []) ms.add(x.slice(1, -1));
  add(/req\.method\s*[!=]==?\s*["'](\w+)["']/g);
  add(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g);
  for (const block of src.match(/export\s+(?:const\s*)?\{[^}]*\}/g) ?? []) for (const x of block.match(/\b(GET|POST|PUT|PATCH|DELETE)\b/g) ?? []) ms.add(x);
  return ms;
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "__tests__") walk(p, out);
    } else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

function routes(): Route[] {
  const out: Route[] = [];
  const push = (url: string, file: string, src: string) =>
    out.push({ url, file: rel(file), methods: methodsOf(src), re: new RegExp(`^${url.replace(/\[[^\]]+\]/g, "[^/]+")}$`) });
  for (const f of walk(path.join(ROOT, "app/api"))) {
    if (!f.endsWith("route.ts")) continue;
    push(`/api/${rel(f).replace(/^app\/api\//, "").replace(/\/route\.ts$/, "")}`, f, fs.readFileSync(f, "utf8"));
  }
  for (const f of walk(path.join(ROOT, "pages/api"))) {
    const target = fs.readFileSync(f, "utf8").match(/from "(@\/[^"]+)"/)?.[1];
    const source = target ? resolve(f, target) : f;
    push(`/api/${rel(f).replace(/^pages\/api\//, "").replace(/\.ts$/, "").replace(/\/index$/, "")}`, source ?? f, fs.readFileSync(source ?? f, "utf8"));
  }
  // A static segment wins over a dynamic one, as Next routes it.
  return out.sort((a, b) => Number(a.url.includes("[")) - Number(b.url.includes("[")));
}

describe("/admin's API calls", () => {
  const files = clientFiles();
  const table = routes();
  const sites: Array<{ key: string; url: string; method: string | null; where: string }> = [];
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const lines = src.split("\n");
    for (let at = src.indexOf("/api/"); at >= 0; at = src.indexOf("/api/", at + 1)) {
      if (!/[`'"]/.test(src[at - 1] ?? "")) continue;
      const line = src.slice(0, at).split("\n").length;
      const text = lines[line - 1].trim();
      if (text.startsWith("//") || text.startsWith("*") || text.startsWith("/*")) continue;
      const url = urlAt(src, at);
      sites.push({ key: `${rel(file)}|${url}`, url, method: methodAt(src, at), where: `${rel(file)}:${line}` });
    }
  }

  it("finds the admin's calls at all (so an empty walk cannot pass)", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(sites.length).toBeGreaterThan(150);
  });

  it("serves every call's path and method", () => {
    const gaps = sites
      .filter((s) => !(s.key in NOT_CALLED))
      .flatMap((s) => {
        const route = table.find((r) => r.re.test(s.url));
        if (!route) return [`${s.where} ${s.method ?? "?"} ${s.url}: no route`];
        if (s.method && route.methods.size > 0 && !route.methods.has(s.method)) {
          return [`${s.where} ${s.method} ${s.url}: ${route.file} answers ${Array.from(route.methods).join(", ")}`];
        }
        return [];
      });
    expect(gaps).toEqual([]);
  });

  it("keeps NOT_CALLED to URLs still in the admin's code", () => {
    const keys = new Set(sites.map((s) => s.key));
    expect(Object.keys(NOT_CALLED).filter((k) => !keys.has(k))).toEqual([]);
  });
});
