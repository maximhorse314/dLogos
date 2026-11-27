import fs from "fs";
import path from "path";

/**
 * NO `loading.tsx` ANYWHERE UNDER `app/` (CLAUDE.md §3 rule 7, docs/playbooks/page.md §5).
 *
 * A page's own shell is its loading state: a static frame, each region in its own `<Suspense>`
 * with a skeleton of its final size. A `loading.tsx` is a page-wide fallback instead: it wraps its
 * segment's page AND every page nested below it (route groups included), becomes the saved HTML
 * for bots and JavaScript-off readers, hides every region's own skeleton, and, because it commits
 * the response before a child page runs, turns that page's `notFound()` into a 200
 * (`podcasts/loading.tsx` once did this to every podcast, episode and nomination page).
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

function loadingFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return loadingFiles(full);
    return /^loading\.(tsx|ts|jsx|js|mdx)$/.test(entry.name) ? [full] : [];
  });
}

describe("no loading.tsx", () => {
  it("app/ has no route-level loading boundary", () => {
    expect(loadingFiles(APP).map(rel)).toEqual([]);
  });
});
