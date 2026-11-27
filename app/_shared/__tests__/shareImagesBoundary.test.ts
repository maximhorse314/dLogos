import fs from "fs";
import path from "path";

/**
 * ONE WAY TO GENERATE, ONE WAY TO PREVIEW (CLAUDE.md §3 rule 15, docs/features/share-cards/playbook.md):
 *
 * 1. Only the draw route's graph draws on the server: nothing else imports the native renderer
 *    (`services/shareCards/draw/**`) or `@napi-rs/canvas`, so no other function ships it.
 * 2. No browser code uploads an image: no client module writes to the share-image bucket or posts
 *    a drawn canvas to a route. The browser draws only to preview, through the preview modules
 *    allowed below (they import the browser renderer, `lib/share-templates/render.ts`).
 * 3. Templates live in `lib/share-templates/` only (`lib/canvas-share/` is gone), and the
 *    registry is their one list (pinned in lib/share-templates/__tests__/shareImageRegistry.test.ts:
 *    every template is an entry's, every entry has a builder and a draw function).
 */

const ROOT = path.resolve(__dirname, "../../..");
const SCAN = ["app", "lib", "services", "components", "hooks", "prototypes", "utils"];
const IMPORT = /(?:import|export)\s[^'"`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");
const isTest = (f: string) => /__tests__|\.test\.|\.stories\./.test(f);
const FILES = SCAN.flatMap((d) => walk(path.join(ROOT, d))).filter((f) => !isTest(rel(f)));

function importsOf(file: string): string[] {
  const text = fs.readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of Array.from(text.matchAll(IMPORT))) {
    // A type-only import ships no code.
    if (/^(import|export)\s+type\s/.test(m[0])) continue;
    const spec = m[1] || m[2] || m[3];
    if (spec.startsWith("@/")) out.push(spec.slice(2));
    else if (spec.startsWith(".")) out.push(rel(path.resolve(path.dirname(file), spec)));
    else out.push(spec);
  }
  return out;
}

const isClient = (file: string) => /^\s*["']use client["']/m.test(fs.readFileSync(file, "utf8").slice(0, 200));

describe("share images: one way to generate (the server), one way to preview (the browser canvas)", () => {
  it("only the draw route's graph imports the native renderer or @napi-rs/canvas", () => {
    const offenders = FILES.filter((f) => {
      const r = rel(f);
      if (r === "app/api/v2/share-images/draw/route.ts" || r.startsWith("services/shareCards/draw/")) return false;
      return importsOf(f).some((s) => s.startsWith("services/shareCards/draw") || s === "@napi-rs/canvas");
    }).map(rel);
    expect(offenders).toEqual([]);
  });

  /**
   * The browser renderer's importers: the preview modules. A new preview component is added here
   * in the PR that adds it. Nothing else may draw a card in the browser.
   */
  const PREVIEW_MODULES = [
    // LIVE EDITING previews only (the playbook's "Browser canvas"): the share carousel's preview
    // slide (Spin/Swipe's "Your comment" while the words are the fan's own, loaded on demand), and
    // the Admin Hub's gallery tiles and composer (CandidateCanvas). Finished cards are server images.
    "app/_shared/share/ShareImageCarousel.tsx",
    "components/admin/hub/CandidateCanvas.tsx",
    // Not served: a prototype nothing in app/** imports.
    "prototypes/spin/components/useSpinShareCard.ts",
    // The renderer's own home.
    "lib/share-templates/render.ts",
  ];

  it("only the preview modules import the browser renderer", () => {
    const importers = FILES.filter((f) => importsOf(f).includes("lib/share-templates/render")).map(rel);
    expect(importers.filter((r) => !PREVIEW_MODULES.includes(r) && !r.startsWith("services/shareCards/draw/"))).toEqual([]);
  });

  it("no browser code uploads an image", () => {
    const UPLOAD = /["'`][^"'`]*\/api\/v2\/(share-image\/upload|admin\/hub\/card-upload)|\/moment-card["'`]|\.storage\s*\.from\([^)]*\)\s*\.upload\(/;
    const offenders = FILES.filter((f) => {
      const r = rel(f);
      if (r.startsWith("app/api/") || r.startsWith("services/")) return false;
      const text = fs.readFileSync(f, "utf8");
      return (isClient(f) || r.startsWith("lib/") || r.startsWith("hooks/") || r.startsWith("components/")) && UPLOAD.test(text);
    })
      .map(rel)
      .filter((r) => r !== "lib/share-templates/registry.ts" && r !== "lib/share-templates/storage.ts");
    expect(offenders).toEqual([]);
  });

  it("lib/canvas-share is gone (every template is in lib/share-templates)", () => {
    expect(fs.existsSync(path.join(ROOT, "lib/canvas-share"))).toBe(false);
  });
});
