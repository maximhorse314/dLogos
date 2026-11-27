import fs from "fs";
import path from "path";

/**
 * The podcast detail page's model is: a user action optimistically updates the
 * cache, the affected keys are invalidated, and TanStack refetches on its own
 * (staleTime + refetchOnWindowFocus) — nothing polls on an interval. This used
 * to not be true of `usePodcastActivity` (a 60s `refetchInterval`, since
 * removed — see that hook's own doc comment); this test pins the absence
 * across every hook that backs a section of `pages/podcasts/[slug]/index.tsx`
 * so a future edit can't quietly reintroduce one.
 *
 * Source-scanning (not a runtime render) deliberately: these hooks build their
 * `useQuery`/`useInfiniteQuery` options object inline, so the only reliable
 * way to assert "this option key is never present" is to read the literal
 * options passed at the call site.
 */

const PODCAST_PAGE_HOOKS = [
  "hooks/useTopicsInfinite.ts",
  "hooks/usePodcastNominationsInfinite.ts",
  "hooks/useEmbeddedMediaInfinite.ts",
  "hooks/usePodcastActivity.ts",
  "hooks/useRssEpisodesInfinite.ts",
];

// Property-syntax only (`refetchInterval:` / `refreshInterval:`), not the bare
// word — usePodcastActivity's own doc comment mentions "refetchInterval" in
// prose (explaining it was removed), which a bare-word match would flag.
const FORBIDDEN = [/refetchInterval\s*:/, /refreshInterval\s*:/, /setInterval\s*\(/];

describe("podcast page section hooks poll nothing", () => {
  for (const relPath of PODCAST_PAGE_HOOKS) {
    it(`${relPath} has no refetchInterval/refreshInterval/setInterval`, () => {
      const source = fs.readFileSync(path.join(__dirname, "..", "..", relPath), "utf8");
      for (const pattern of FORBIDDEN) {
        expect(source).not.toMatch(pattern);
      }
    });
  }
});
