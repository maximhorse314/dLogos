import fs from "fs";
import path from "path";
import { nextStepPrefetchable, PAGE_CLASSES, prefetchable } from "../lib/routes";
import { ROOT_SHELL_PREFETCH, ROOT_SHELL_PREFETCH_CAP } from "../lib/rootShellPrefetch";
import { SAVED_PAGES } from "../lib/savedPages";

/**
 * EVERY PAGE WITHOUT URL PARAMS IS CLASSIFIED (CLAUDE.md §3 rules 5 and 9, docs/playbooks/page.md
 * "New page checklist").
 *
 * `PAGE_CLASSES` (`app/_shared/lib/routes.ts`) decides whether links prefetch a page: a `static`
 * page is built at deploy, so its prefetch is a CDN hit; anything else would start a server
 * render. This fails when a page has no class, when a class names no page, when a `static` page
 * (or a prefetched flow step) reads the request above its first boundary (which would make it
 * `ƒ`, so a prefetch would render it), when a detail route lists static params that are not
 * its `SAVED_PAGES` entry, when a route with params lists none without a reason in `NOT_SAVED`,
 * when the root layout's shell prefetch (`ROOT_SHELL_PREFETCH`) holds more than its cap, an entry
 * that is not a saved page or a static or flow page, a flow entry not in `ROOT_FLOW_ENTRIES`, or is
 * bypassed, and when a step not in `NEXT_STEP_CONTROLS` prefetches its next page.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

function pageFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : pageFiles(full);
    return entry.name === "page.tsx" ? [full] : [];
  });
}

/** `app/(app)/learn/(x)/foo/page.tsx` → `/learn/foo`: route groups dropped. */
function urlOf(file: string): string {
  const segments = path.relative(APP, path.dirname(file)).split(path.sep).filter((s) => s && !/^\(.*\)$/.test(s));
  return `/${segments.join("/")}`;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

/**
 * THE FLOW PAGES THE ROOT LAYOUT PREFETCHES, in `ROOT_SHELL_PREFETCH`'s order: each bare path's
 * static shell, a CDN hit, reused by every `?…` link to the step (the engineer's list, 2026-10-22,
 * `/nominate/boost` added the same day; docs/playbooks/caching.md §7). Any other flow entry fails.
 */
const ROOT_FLOW_ENTRIES = ["/nominate", "/nominate/comment", "/nominate/pledge", "/nominate/rally", "/nominate/boost"];

/**
 * THE ONE EXCEPTION TO RULE 9 (docs/playbooks/page.md §11): the steps that prefetch the page the fan
 * goes to next (`useNextStepPrefetch`, the whole page), each with where it leads. A new step's
 * prefetch is added here in the same PR.
 */
const NEXT_STEP_CONTROLS: Record<string, string> = {
  "app/(standalone)/nominate/_components/islands/PickerStage.tsx": "Vote now → /nominate/pledge on a pair that offers one, else /nominate/comment (in the flow only, not the landing hero)",
  "app/(standalone)/nominate/_components/islands/CommentStepIsland.tsx": "Shape and Shape after money → /nominate/rally with the vote's ?sig=",
  "app/(standalone)/nominate/_components/islands/PledgeStepIsland.tsx": "Skip for now → /nominate/comment (the journey); a confirmed pledge → /nominate/backing-comment (or /rally) with ?pl=",
  "app/(standalone)/nominate/_components/islands/BoostStepIsland.tsx": "a paid boost → /nominate/backing-comment with ?bo=",
  "app/(standalone)/nominate/_components/islands/RallyControls.tsx": "Done (Share later) → /nominate/done",
};

/**
 * The routes with params that have no saved page (`SAVED_PAGES`, docs/playbooks/caching.md §4), each
 * with its reason. Every other one has an entry picked by query.
 */
const NOT_SAVED: Record<string, string> = {
  "/c/[identifier]": "the catalyst page reads per request: its words follow the link (?claim, nom=) and its counts are live (docs/routes/catalyst-claim.md)",
  "/d/[alias]": "a short link: a server redirect with no body",
  "/prototypes/speakers/[speaker]": "a preview-gated, noindex demo whose speakers are in code (a 404 on dlogos.xyz)",
};

const pages = pageFiles(APP).map((file) => ({ file, url: urlOf(file), source: fs.readFileSync(file, "utf8") }));
const paramless = pages.filter((p) => !p.url.includes("["));

/** Request data or a blocking opt-out in the page file itself: the route would be `ƒ`. */
const BLOCKING = [/export const instant = false/, /\bcookies\(\)/, /\bheaders\(\)/, /\bconnection\(\)/, /\bsearchParams\b/, /export default async function/];

describe("static page registry", () => {
  it("every page without URL params has a class in routes.ts", () => {
    expect(paramless.filter((p) => !PAGE_CLASSES[p.url]).map((p) => p.url)).toEqual([]);
  });

  it("every class names a page that exists", () => {
    const urls = new Set(paramless.map((p) => p.url));
    expect(Object.keys(PAGE_CLASSES).filter((url) => !urls.has(url))).toEqual([]);
  });

  it("a prefetched page reads no request data above its first boundary", () => {
    const fromRoot = new Set(ROOT_SHELL_PREFETCH.flatMap((e) => (e.kind === "saved" ? [] : [e.href])));
    const prefetched = paramless.filter((p) => {
      const c = PAGE_CLASSES[p.url];
      return c?.kind === "static" || (c?.kind === "flow" && c.prefetch !== false) || fromRoot.has(p.url);
    });
    const blocking = prefetched.flatMap((p) => BLOCKING.filter((re) => re.test(p.source)).map((re) => `${p.url}: ${re.source}`));
    expect(blocking).toEqual([]);
  });

  it("no link prefetches a flow step, and the root prefetches only the approved flow shells", () => {
    const flows = Object.keys(PAGE_CLASSES).filter((url) => PAGE_CLASSES[url].kind === "flow");
    expect(flows.length).toBeGreaterThan(0);
    expect(flows.filter((url) => prefetchable(url) || prefetchable(`${url}?back=/podcasts/x`))).toEqual([]);
    expect(ROOT_SHELL_PREFETCH.flatMap((e) => (e.kind === "flow" ? [e.href] : []))).toEqual(ROOT_FLOW_ENTRIES);
  });

  it("a next-step route is prefetched by no ordinary link: entry links, rails and the rest stay off", () => {
    const nextStep = Object.keys(PAGE_CLASSES).filter((url) => nextStepPrefetchable(url));
    expect(nextStep.length).toBeGreaterThan(0);
    expect(nextStep.filter((url) => prefetchable(url) || prefetchable(`${url}?back=/podcasts/x`))).toEqual([]);
  });

  it("only the listed steps prefetch their next page, and only they and the root shell prefetch by hand", () => {
    const sources = sourceFiles(APP).map((file) => ({ file: path.relative(ROOT, file).split(path.sep).join("/"), source: fs.readFileSync(file, "utf8") }));
    const users = sources.filter((f) => /useNextStepPrefetch\(/.test(f.source)).map((f) => f.file);
    expect(users.filter((f) => f !== "app/_shared/primitives/nextStepPrefetch.ts").sort()).toEqual(Object.keys(NEXT_STEP_CONTROLS).sort());
    const byHand = sources.filter((f) => /\.prefetch\(/.test(f.source)).map((f) => f.file);
    // The root layout's shell prefetch (`ShellPrefetch`, which only `ROOT_SHELL_PREFETCH` feeds) and
    // a step's prefetch of the page it leads to (`useNextStepPrefetch`).
    expect(byHand.sort()).toEqual(["app/_shared/primitives/nextStepPrefetch.ts", "app/_shared/primitives/shellPrefetch.tsx"]);
  });

  it("the root prefetches only what ROOT_SHELL_PREFETCH lists", () => {
    const sources = sourceFiles(APP).map((file) => ({ file: path.relative(ROOT, file).split(path.sep).join("/"), source: fs.readFileSync(file, "utf8") }));
    const host = "app/_shared/primitives/SavedShellPrefetch.tsx";
    // `ShellPrefetch` is rendered by one file...
    expect(sources.filter((f) => /from "[^"]*\/shellPrefetch"/.test(f.source)).map((f) => f.file)).toEqual([host]);
    // ...which reads the registry, names no path of its own and exports only `RootShellPrefetch`...
    const hostSource = sources.find((f) => f.file === host)!.source;
    expect(hostSource).toMatch(/import \{ ROOT_SHELL_PREFETCH \} from "\.\.\/lib\/rootShellPrefetch"/);
    expect(hostSource.match(/["'`]\/[\w-]/g) ?? []).toEqual([]);
    expect(Array.from(hostSource.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm), (m) => m[1])).toEqual(["RootShellPrefetch"]);
    // ...mounted once, by the root layout.
    expect(sources.filter((f) => /from "[^"]*\/SavedShellPrefetch"/.test(f.source)).map((f) => f.file)).toEqual(["app/layout.tsx"]);
    expect(sources.filter((f) => /<RootShellPrefetch\b/.test(f.source)).map((f) => f.file)).toEqual(["app/layout.tsx"]);
  });

  it("a detail route's static params are its SAVED_PAGES entry", () => {
    const listed = pages.filter((p) => /generateStaticParams/.test(p.source));
    expect(listed.filter((p) => !/SAVED_PAGES\.\w+\.params/.test(p.source)).map((p) => p.url)).toEqual([]);
  });

  it("every route with params has a saved page, or is a named exception", () => {
    const withParams = pages.filter((p) => p.url.includes("["));
    expect(withParams.filter((p) => !/generateStaticParams/.test(p.source)).map((p) => p.url).sort()).toEqual(Object.keys(NOT_SAVED).sort());
  });
});

describe("root shell prefetch registry", () => {
  it(`holds at most ${ROOT_SHELL_PREFETCH_CAP} routes`, () => {
    expect(ROOT_SHELL_PREFETCH.length).toBeLessThanOrEqual(ROOT_SHELL_PREFETCH_CAP);
  });

  it("lists each route once, with a reason", () => {
    const keys = ROOT_SHELL_PREFETCH.map((e) => (e.kind === "saved" ? e.route : e.href));
    expect(new Set(keys).size).toBe(keys.length);
    expect(ROOT_SHELL_PREFETCH.filter((e) => !e.reason.trim())).toEqual([]);
  });

  it("every entry is a saved detail page, or the bare path of a static or flow page", () => {
    const invalid = ROOT_SHELL_PREFETCH.filter((e) => {
      if (e.kind === "saved") return !Object.keys(SAVED_PAGES).includes(e.route);
      return !/^\/[\w/-]*$/.test(e.href) || PAGE_CLASSES[e.href]?.kind !== e.kind;
    });
    expect(invalid).toEqual([]);
  });

  it("every saved entry's route keeps a static App Shell, so its prefetch is keyed by the target alone", () => {
    // Without `ensureStatic = "shell"`, a session read in a viewer hole makes the shell a runtime one:
    // keyed per source page and device, so a cold pair is a function render (caching.md §7).
    const saved = ROOT_SHELL_PREFETCH.flatMap((e) => (e.kind === "saved" ? [SAVED_PAGES[e.route].route] : []));
    const notStatic = saved.filter((url) => !/^export const ensureStatic = "shell";$/m.test(pages.find((p) => p.url === url)?.source ?? ""));
    expect(saved.length).toBeGreaterThan(0);
    expect(notStatic).toEqual([]);
  });
});
