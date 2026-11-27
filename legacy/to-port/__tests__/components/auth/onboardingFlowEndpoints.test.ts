/**
 * Regression test for onboarding favorites silently failing.
 *
 * OnboardingFlow fires fetch() calls against /api/v2 routes; fetch does not
 * throw on a 404, so a typo'd endpoint fails silently (optimistic UI shows the
 * selection, nothing persists). This test statically extracts every /api/v2
 * URL referenced in OnboardingFlow.tsx and asserts it resolves to a real
 * Next.js Pages Router file under pages/, honoring [param] dynamic segments
 * and index files.
 */
import fs from "fs";
import path from "path";

const repoRoot = path.resolve(__dirname, "../../..");
const pagesDir = path.join(repoRoot, "pages");

// Files whose /api/v2 fetches back the onboarding flow. OnboardingFlow.tsx itself
// plus the data hooks it mounts (the aha deck fetches through
// useRecommendedNominations), so a typo'd endpoint in either fails this guard.
const onboardingSources = [
  "components/auth/OnboardingFlow.tsx",
  "hooks/queries/useRecommendedNominations.ts",
].map((rel) => path.join(repoRoot, rel));

const DYNAMIC = "__dynamic__";

function extractApiPaths(source: string): string[] {
  const matches = source.match(/["'`]\/api\/v2\/[^"'`]*["'`]/g) ?? [];
  const paths = matches.map((m) =>
    m
      .slice(1, -1)
      .split("?")[0]
      .replace(/\$\{[^}]*\}/g, DYNAMIC)
      .replace(/\/+$/, "")
  );
  return Array.from(new Set(paths));
}

function isDynamicEntry(name: string): boolean {
  return /^\[.+\]$/.test(name);
}

/** Walk pages/ and app/ matching each URL segment to a directory or route file. */
function routeExists(apiPath: string): boolean {
  const segments = apiPath.split("/").filter(Boolean);
  let candidates = [pagesDir, path.join(pagesDir, "..", "app")];

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const isLast = i === segments.length - 1;
    const next: string[] = [];

    for (const dir of candidates) {
      let entries: string[];
      try {
        entries = fs.readdirSync(dir);
      } catch {
        continue;
      }

      for (const entry of entries) {
        const full = path.join(dir, entry);
        const isFile = /\.(ts|tsx|js|jsx)$/.test(entry);
        const base = isFile ? entry.replace(/\.(ts|tsx|js|jsx)$/, "") : entry;
        const matches =
          segment === DYNAMIC ? isDynamicEntry(base) : base === segment || isDynamicEntry(base);
        if (!matches) continue;

        if (isFile) {
          if (isLast) return true;
          continue;
        }

        if (isLast && fs.readdirSync(full).some((e) => /^(index|route)\.(ts|tsx|js|jsx)$/.test(e))) {
          return true;
        }
        next.push(full);
      }
    }

    candidates = next;
    if (candidates.length === 0) return false;
  }

  return false;
}

describe("OnboardingFlow API endpoints", () => {
  const source = onboardingSources.map((file) => fs.readFileSync(file, "utf8")).join("\n");
  const apiPaths = extractApiPaths(source);

  it("references at least the favorites endpoints", () => {
    expect(apiPaths.length).toBeGreaterThanOrEqual(4);
  });

  it("references the aha recommendation endpoint", () => {
    expect(apiPaths).toContain("/api/v2/nominations/recommended");
  });

  it.each(apiPaths)("%s resolves to a real API route", (apiPath) => {
    expect(routeExists(apiPath)).toBe(true);
  });
});
