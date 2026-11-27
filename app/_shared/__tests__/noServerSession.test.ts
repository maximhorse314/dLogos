import fs from "fs";
import path from "path";
import { DETAIL_ROUTES, SERVER_SESSION_EXCEPTIONS, VIEWER_FIT_ROUTES } from "./serverSessionExceptions";

/**
 * ONLY A DETAIL PAGE'S VIEWER HOLES READ THE SESSION IN A RENDER (CLAUDE.md §3 rule 5,
 * docs/playbooks/caching.md §3).
 *
 * The shell, the layouts and every page without URL params are the same HTML for every visitor
 * (a prefetch is a CDN hit; the viewer loads in the browser, `loadViewerAction`). A detail page
 * reads the session only in its viewer holes: `ViewerSlot` (`lib/viewer/slots.tsx`) reads it
 * inside the `<Suspense>` it renders. This fails when a file under `app/` reads cookies, request
 * headers or the identity, or imports a module that does, unless it is:
 *
 * - a Server Action module (`"use server"`), which runs per request by design;
 * - a session helper (`SESSION_FILES`), which only those modules may import;
 * - a route handler (`route.ts`, or any module under `app/api/`, which never renders);
 * - a documented exception (`serverSessionExceptions.ts`), for the reads it names;
 *
 * and when the viewer-hole module is rendered by a layout, or outside a detail route
 * (`DETAIL_ROUTES`, from `SAVED_PAGES`) or another page that reads the viewer in server holes
 * (`VIEWER_FIT_ROUTES`: the pages that belong to one visitor, and `/c/[identifier]`).
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

const valueImport = (module: string) => new RegExp(String.raw`import\s+(?!type\b)[^;]*from ["'][^"']*/${module}["']`);

/** The modules that read the request; imported only by Server Action modules. */
const SESSION_MODULES: Record<string, RegExp> = {
  "lib/viewer/session": valueImport("viewer/session"),
  "lib/viewerApi": valueImport("viewerApi"),
  "lib/actionGuards": valueImport("actionGuards"),
  "lib/inquiries": valueImport("inquiries"),
  // The request pipe (lib/guard): it reads the request's headers and identity cookie.
  "@/lib/guard": valueImport("lib/guard"),
};

/** The viewer-hole module: it reads the session inside the `<Suspense>` each `ViewerSlot`
 *  renders, and only detail routes render it. */
const SLOTS_FILE = "app/_shared/lib/viewer/slots.tsx";
const rendersSlots = valueImport("viewer/slots");

const SESSION_FILES = new Set([
  "app/_shared/lib/viewer/session.ts",
  "app/_shared/lib/viewerApi.ts",
  "app/_shared/lib/actionGuards.ts",
  "app/_shared/lib/inquiries.ts",
  SLOTS_FILE,
]);

/** What a render may not do, by label. */
const READS: Record<string, RegExp> = {
  "cookies()": /\bcookies\(\)/,
  "headers()": /\bheaders\(\)/,
  "next/headers": /from ["']next\/headers["']/,
  readServerIdentity: /\breadServerIdentity\b/,
  "@/utils/serverIdentity": /import\s+(?!type\b)[^;]*from ["']@\/utils\/serverIdentity["']/,
  ...SESSION_MODULES,
};

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");
const isServerActionModule = (source: string) => /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use server["']/.test(source);

/** Code only: a comment that names `cookies()` is not a read. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const files = sourceFiles(APP).map((file) => ({ file: rel(file), source: code(fs.readFileSync(file, "utf8")) }));

/** Every App Router page folder and its route path (route groups dropped). */
const ROUTES = files
  .filter(({ file }) => /\/page\.tsx$/.test(file))
  .map(({ file }) => {
    const dir = path.posix.dirname(file);
    return { dir, route: "/" + dir.split("/").slice(1).filter((seg) => !/^\(.*\)$/.test(seg)).join("/") };
  });
const PAGE_DIRS = new Set(ROUTES.map(({ dir }) => dir));
const DETAIL_DIRS = new Set(ROUTES.filter(({ route }) => DETAIL_ROUTES.includes(route)).map(({ dir }) => dir));
const HOLE_DIRS = new Set([...Array.from(DETAIL_DIRS), ...ROUTES.filter(({ route }) => VIEWER_FIT_ROUTES.includes(route)).map(({ dir }) => dir)]);

/** The route a file belongs to: its nearest folder with a `page.tsx`. */
function ownerOf(file: string): string | null {
  for (let dir = path.posix.dirname(file); dir.startsWith("app"); dir = path.posix.dirname(dir)) if (PAGE_DIRS.has(dir)) return dir;
  return null;
}
const inHoleRoute = (file: string) => HOLE_DIRS.has(ownerOf(file) ?? "");

describe("no render reads the session outside a detail page's viewer holes", () => {
  it("only Server Actions, session helpers, route handlers and the documented exceptions read the request", () => {
    const exceptions = new Map(SERVER_SESSION_EXCEPTIONS.map((e) => [e.file, new Set(e.reads)]));
    const violations = files.flatMap(({ file, source }) => {
      if (isServerActionModule(source) || SESSION_FILES.has(file) || /\/route\.ts$/.test(file) || file.startsWith("app/api/")) return [];
      const allowed = exceptions.get(file) ?? new Set<string>();
      return Object.entries(READS)
        .filter(([label, re]) => !allowed.has(label) && re.test(source))
        .map(([label]) => `${file}: ${label}`);
    });
    expect(violations).toEqual([]);
  });

  it("every exception names a file that still makes the reads it lists, with a reason", () => {
    const stale = SERVER_SESSION_EXCEPTIONS.flatMap((e) => {
      const found = files.find((f) => f.file === e.file);
      if (!found) return [`${e.file}: no such file`];
      if (!e.reason || !e.where) return [`${e.file}: no reason`];
      return e.reads.filter((label) => !READS[label]?.test(found.source)).map((label) => `${e.file}: ${label} not read`);
    });
    expect(stale).toEqual([]);
  });

  it("an exception never covers a session read", () => {
    const session = ["cookies()", "readServerIdentity", "@/utils/serverIdentity", ...Object.keys(SESSION_MODULES)];
    expect(SERVER_SESSION_EXCEPTIONS.flatMap((e) => e.reads.filter((r) => session.includes(r)).map((r) => `${e.file}: ${r}`))).toEqual([]);
  });

  it("every detail route and viewer fit route has its page folder", () => {
    expect(DETAIL_DIRS.size).toBe(DETAIL_ROUTES.length);
    expect(HOLE_DIRS.size).toBe(DETAIL_ROUTES.length + VIEWER_FIT_ROUTES.length);
  });

  it("viewer holes render only in detail routes and viewer fit routes, never in a layout", () => {
    // How other files import a module: its own path, or its folder's when its `index.ts` re-exports it.
    const aliasesOf = (file: string) => {
      const bare = file.replace(/\.tsx?$/, "");
      const dir = path.posix.dirname(file);
      const index = files.find((f) => f.file === `${dir}/index.ts`);
      const viaIndex = index?.source.includes(`"./${path.posix.basename(bare)}"`) ? [`"@/${dir}"`] : [];
      return [`"@/${bare}"`, ...viaIndex];
    };
    const violations = files.flatMap(({ file, source }) => {
      if (file === SLOTS_FILE || isServerActionModule(source) || !rendersSlots.test(source)) return [];
      if (/\/layout\.tsx$/.test(file)) return [`${file}: a layout renders viewer holes`];
      if (inHoleRoute(file)) return [];
      // A shared module: every file that imports it must be a detail route's.
      const aliases = aliasesOf(file);
      const importers = files.filter((f) => aliases.some((a) => f.source.includes(a))).map((f) => f.file);
      const outside = importers.filter((f) => !inHoleRoute(f));
      return importers.length && !outside.length ? [] : [`${file}: viewer holes outside a detail or viewer fit route (${outside.join(", ") || "no importer"})`];
    });
    expect(violations).toEqual([]);
  });

  it("the viewer-hole module reads the session once, inside the boundary it renders", () => {
    const source = files.find((f) => f.file === SLOTS_FILE)?.source ?? "";
    expect(source.match(/readSessionViewer\(/g)).toHaveLength(1);
    expect(source).toMatch(/<Suspense fallback=\{fallback\}>\s*<Hole\b/);
    expect(source).toMatch(/async function Hole\([^)]*\)[^{]*\{\s*const viewer = await readSessionViewer\(\);/);
  });
});
