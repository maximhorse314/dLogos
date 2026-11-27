import fs from "fs";
import path from "path";

/**
 * `legacy/` holds code that is kept but never built, type-checked, linted or tested
 * (docs/playbooks/page.md §17):
 *
 * - `legacy/pages-router/`: the retired Pages Router pages and routes, kept so one can be brought back.
 * - `legacy/to-port/`: the admin, the prototypes and the API routes they call, still needed and
 *   waiting to be ported to the App Router (its README lists them).
 * - `legacy/app-router/`: App Router API routes retired by the Architecture revision (their callers
 *   use Server Actions over services now).
 *
 * Nothing outside `legacy/` may import from either: tsc follows imports into excluded folders, so
 * one import would pull unbuilt code back into the build. Bring a module back with `git mv`, or
 * port it.
 *
 * ONE EXCEPTION, THE /ADMIN MOUNT (legacy/to-port/README.md): /admin runs as is from
 * `app/(app)/admin/page.tsx`, and the API routes it calls are one-line re-export stubs in
 * `pages/api/**` over `legacy/to-port/api` (and `legacy/app-router/api`), whose tests in
 * `__tests__/pages/api/**` import them. Each stub goes when its route is ported; the last port
 * deletes `pages/`, the page and `ADMIN_MOUNT`.
 */

const ROOT = path.resolve(__dirname, "..");
const LEGACY_DIRS = ["legacy/pages-router", "legacy/to-port", "legacy/app-router"].map((d) => path.join(ROOT, d));
const SKIP = new Set(["node_modules", ".git", "legacy", "ops-runner", "worker", "coverage", "storybook-static", "public", "docs"]);
const IMPORT = /(?:import|export)\s[^'"`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)|jest\.mock\(\s*["']([^"']+)["']/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name) || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const inside = (target: string, dir: string) => target === dir || target.startsWith(dir + path.sep);
const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

/** The files the /admin mount allows to import legacy/ (see the header). */
const ADMIN_MOUNT = (file: string) => rel(file) === "app/(app)/admin/page.tsx" || rel(file).startsWith("pages/api/");

/** The stubbed routes' own tests (`__tests__/pages/api/**`) may import those routes, and nothing else in legacy/. */
const MOUNTED_ROUTES = ["legacy/to-port/api", "legacy/app-router/api"].map((d) => path.join(ROOT, d));
const testsAMountedRoute = (file: string, target: string) =>
  rel(file).startsWith("__tests__/pages/api/") && MOUNTED_ROUTES.some((dir) => inside(target, dir));

/** A stub: its own comment, one default re-export from legacy/, and the route's config copied as is. */
const STUB =
  /^\/\/ Served from legacy\/(to-port|app-router) until \/admin is ported \(legacy\/to-port\/README\.md\)\.\nexport \{ default \} from "@\/legacy\/(to-port|app-router)\/api\/[^"\n]+";\n(\nexport const config = [^;]+;\n)?$/;

describe("nothing imports the unbuilt code in legacy/", () => {
  it("every legacy folder exists where this test expects them (guard against a silent pass)", () => {
    for (const dir of LEGACY_DIRS) expect(fs.existsSync(dir)).toBe(true);
  });

  it("pages/ holds only /admin's API route stubs: the App Router is the only router for pages", () => {
    const pagesDir = path.join(ROOT, "pages");
    const notStubs = walk(pagesDir).filter(
      (file) => !rel(file).startsWith("pages/api/") || !STUB.test(fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n")),
    );
    expect(notStubs.map(rel)).toEqual([]);
  });

  it.each(LEGACY_DIRS.map((d) => [path.relative(ROOT, d).split(path.sep).join("/"), d]))(
    "has no import that resolves into %s",
    (_label, dir) => {
      const offenders: string[] = [];
      for (const file of walk(ROOT)) {
        if (ADMIN_MOUNT(file)) continue;
        const text = fs.readFileSync(file, "utf8");
        for (const m of Array.from(text.matchAll(IMPORT))) {
          const spec = m[1] || m[2] || m[3] || m[4];
          const target = spec.startsWith("@/")
            ? path.join(ROOT, spec.slice(2))
            : spec.startsWith(".")
              ? path.resolve(path.dirname(file), spec)
              : null;
          if (target && inside(target, dir) && !testsAMountedRoute(file, target)) offenders.push(`${path.relative(ROOT, file).split(path.sep).join("/")}: ${spec}`);
        }
      }
      expect(offenders).toEqual([]);
    },
  );
});
