import fs from "fs";
import path from "path";
import { ROOT_SHELL_PREFETCH } from "@/app/_shared/lib/rootShellPrefetch";

/**
 * THE BROWSER AUTH CLIENT LOADS ON USE (docs/playbooks/caching.md §7, "Idle JS").
 *
 * The root layout prefetches every `ROOT_SHELL_PREFETCH` shell, and the router loads each shell's
 * client JS at idle on every page. So no client module those shells (or the layouts) import
 * statically may import the browser auth client (`services/frontendAuthService`) or supabase-js:
 * that is ~51 KB gzip in every page's idle download. Code that needs it goes through
 * `services/frontendAuthLoader.ts` (`loadFrontendAuth`, a dynamic import on use).
 *
 * The walk follows static, non-type imports; from a "use client" module on, everything ships to
 * the browser. A "use server" module is a reference only, and `import()` / `next/dynamic` are lazy
 * chunks, so neither is followed.
 */

const ROOT = path.resolve(__dirname, "../../..");
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");
const FORBIDDEN = ["services/frontendAuthService", "@supabase/supabase-js", "@supabase/auth-js"];
const STATIC_IMPORT = /^\s*(?:import|export)\s+(type\s+)?([^'"`;]*?)\s*from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "__tests__" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

/** A page file's URL pattern: the path under app/ without route groups. */
const PAGES = new Map(
  walk(path.join(ROOT, "app")).map((f) => {
    const url = "/" + rel(f).replace(/^app\//, "").replace(/\/?page\.tsx$/, "").split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/");
    return [url, f];
  }),
);

/** `SAVED_PAGES` keys to their route, read from the source (the module itself reads the database). */
const SAVED_ROUTES = new Map(
  Array.from(fs.readFileSync(path.join(ROOT, "app/_shared/lib/savedPages.ts"), "utf8").matchAll(/^\s*(\w+): (?:picked|viewerScreen)\("([^"]+)"/gm)).map((m) => [m[1], m[2]]),
);

function resolveSpec(from: string, spec: string): string {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return spec;
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  for (const ext of [".tsx", ".ts", ".js", "/index.tsx", "/index.ts", "/index.js"]) if (fs.existsSync(base + ext)) return base + ext;
  return spec;
}

const parsed = new Map<string, { directive: "client" | "server" | null; deps: string[] }>();
function parse(file: string) {
  const hit = parsed.get(file);
  if (hit) return hit;
  const text = fs.readFileSync(file, "utf8");
  const head = /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use (client|server)["']/.exec(text);
  const deps: string[] = [];
  for (const m of Array.from(text.matchAll(STATIC_IMPORT))) {
    // A type-only import ships no code.
    if (m[1] || (m[2] && /^\{\s*(?:type\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*,?\s*)+\}$/.test(m[2].trim()))) continue;
    deps.push(resolveSpec(file, m[3] ?? m[4]));
  }
  const out = { directive: (head?.[1] as "client" | "server" | undefined) ?? null, deps };
  parsed.set(file, out);
  return out;
}

const name = (dep: string) => (path.isAbsolute(dep) ? rel(dep).replace(/\.(tsx?|js)$/, "") : dep);

/** Every client module reachable from `entry` that statically imports a forbidden module, as "importer -> module". */
function offenders(entry: string): string[] {
  const found = new Set<string>();
  const seen = new Set<string>();
  const queue: Array<[string, boolean]> = [[entry, false]];
  while (queue.length) {
    const [file, client] = queue.shift()!;
    if (seen.has(`${file}|${client}`)) continue;
    seen.add(`${file}|${client}`);
    const { directive, deps } = parse(file);
    if (client && directive === "server") continue;
    const inClient = client || directive === "client";
    if (FORBIDDEN.includes(name(file))) continue;
    for (const dep of deps) {
      if (inClient && FORBIDDEN.some((f) => name(dep) === f || name(dep).startsWith(`${f}/`))) found.add(`${rel(file)} -> ${name(dep)}`);
      if (path.isAbsolute(dep)) queue.push([dep, inClient]);
    }
  }
  return Array.from(found).sort();
}

const shellUrl = (e: (typeof ROOT_SHELL_PREFETCH)[number]) => (e.kind === "saved" ? SAVED_ROUTES.get(e.route) : e.href);

describe("the browser auth client loads on use, not with a prefetched shell", () => {
  it("finds the page of every root-prefetched shell", () => {
    const missing = ROOT_SHELL_PREFETCH.map(shellUrl).filter((url) => !url || !PAGES.has(url));
    expect(missing).toEqual([]);
  });

  const entries = [
    "app/layout.tsx",
    "app/(app)/layout.tsx",
    "app/(standalone)/nominate/layout.tsx",
    ...ROOT_SHELL_PREFETCH.map((e) => rel(PAGES.get(shellUrl(e) ?? "") ?? "")).filter(Boolean),
  ];

  it.each(entries)("%s: no client module imports the auth client or supabase-js", (entry) => {
    expect(offenders(path.join(ROOT, entry))).toEqual([]);
  });

  it("would catch a static import (the walk reaches the auth hooks)", () => {
    // The chain the fix cut: a flow step -> the OTP hook. If the walk stopped short of it, the
    // guard above would pass for nothing.
    const reached = new Set<string>();
    const queue = [path.join(ROOT, "app/(standalone)/nominate/pledge/page.tsx")];
    while (queue.length) {
      const file = queue.shift()!;
      if (reached.has(file)) continue;
      reached.add(file);
      for (const dep of parse(file).deps) if (path.isAbsolute(dep)) queue.push(dep);
    }
    expect(Array.from(reached).map(rel)).toEqual(expect.arrayContaining(["hooks/useOtpVerification.ts", "hooks/useAuth.ts"]));
  });

  it("only the loader reaches the auth client, by a dynamic import", () => {
    const loader = fs.readFileSync(path.join(ROOT, "services/frontendAuthLoader.ts"), "utf8");
    expect(loader).toMatch(/import\("@\/services\/frontendAuthService"\)/);
    expect(parse(path.join(ROOT, "services/frontendAuthLoader.ts")).deps).toEqual([]);
  });
});
