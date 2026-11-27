import fs from "fs";
import path from "path";

/**
 * EVERY WRITE A PAGE VIEW STARTS IS CLAIMED ONCE ACROSS INSTANCES (docs/playbooks/services.md §9,
 * "Production scale").
 *
 * Work a page starts after its response (`after()` outside a Server Action or route handler) runs
 * for every visitor, crawlers included, on every instance. The podcast page's episode sync claimed
 * its slot in a per-instance memory map, so each instance re-synced the shows a crawler walked
 * (2026-10-29). Each such `after()` is listed here with how one visit wins: a claim in the database,
 * a deterministic address, a dedupe in ops-runner. A new one is reviewed and added with its claim.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

/** `file` → the after-response work it starts and how one visit across every instance wins. */
const REGISTERED: Record<string, string> = {
  "app/(app)/podcasts/[slug]/_components/regions.tsx":
    "the episode catalog refresh (services/episodes claimEpisodeCatalogSync: one UPDATE stamps the show when due; a visit not due writes nothing) and the topics seeding ensure (ops-runner dedupes an ensure in flight)",
  "app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_components/regions.tsx": "the episode catalog refresh, claimed as on the podcast page",
  "app/_shared/share/ogImage.ts": "missing share images: drawn once at a deterministic slug address (docs/features/share-cards/playbook.md); a draw in flight is not asked for again",
  "app/_shared/share/draws.ts": "drawLater: requestShareImages answers only the images not yet stored, at deterministic addresses",
  "app/_shared/lib/seedMissingTaxonomy.ts": "the taxonomy seeding ensure: ops-runner dedupes an ensure in flight and enforces the seeding switch",
  "app/_shared/votes/effects.ts": "a vote action's effects (called from Server Actions only, never from a render)",
};

const AFTER_CALL = /\bafter\(\s*(?:\(|async\b)/;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

const isActionOrRoute = (file: string, source: string) => /\/route\.ts$/.test(file) || /^\s*["']use server["']/m.test(source.split("\n").slice(0, 5).join("\n"));

describe("a page view's after-response writes", () => {
  const starters = sourceFiles(APP)
    .map((file) => ({ file: path.relative(ROOT, file).split(path.sep).join("/"), source: fs.readFileSync(file, "utf8") }))
    .filter(({ file, source }) => !isActionOrRoute(file, source) && AFTER_CALL.test(source))
    .map(({ file }) => file);

  test("each is registered with how one visit wins", () => {
    expect(starters.filter((file) => !REGISTERED[file])).toEqual([]);
  });

  test("the registry names only files that still start one", () => {
    expect(Object.keys(REGISTERED).filter((file) => !starters.includes(file))).toEqual([]);
  });
});
