import fs from "fs";
import path from "path";

/**
 * THE IMAGE PROXY IS GONE (CLAUDE.md §3 rule 11, docs/playbooks/page.md §9). `/api/v2/image-proxy`
 * is retired to `legacy/pages-router/api/v2/image-proxy.ts` and 404s; next/image renders every
 * https host. No live file may name the route: nothing builds a proxied URL, and the only reader
 * of one (old database rows still hold `/api/v2/image-proxy?url=…`) is the single unwrap in
 * `lib/images/renderable.ts` (`unwrapProxiedImage`, used by `renderableImage` and `imageUrlOr`).
 *
 * Scanned: every text file in the repo, except legacy/ (the retired code), docs/ (history),
 * tests and their fixtures (they build stored values on purpose), and the ALLOWED files below.
 */

const ROOT = path.resolve(__dirname, "../../..");
const NEEDLE = "/api/v2/image-proxy";
const SKIP_DIRS = new Set(["node_modules", "legacy", "docs", "__tests__", "__mocks__", "coverage"]);
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdx|css|html|txt|sql|ya?ml|toml|sh)$/;
const isTest = (rel: string) => /\.(test|spec|stories)\.|(^|\/)fixtures?\//.test(rel);

const ALLOWED: Record<string, string> = {
  "lib/images/renderable.ts": "the one unwrap of the retired path (RETIRED_PROXY_PATH)",
  "public/vision.html":
    "a frozen single-file bundle: the path appears only as keys of its inlined image map (data: URIs), and it never requests the route",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (TEXT.test(entry.name)) out.push(full);
  }
  return out;
}

const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");

describe("the image proxy is retired", () => {
  it("no live file names /api/v2/image-proxy except the one unwrap", () => {
    const offenders = walk(ROOT)
      .map(rel)
      .filter((r) => !isTest(r) && !ALLOWED[r])
      .filter((r) => fs.readFileSync(path.join(ROOT, r), "utf8").includes(NEEDLE));
    expect(offenders).toEqual([]);
  });

  it("the unwrap names it exactly once", () => {
    const text = fs.readFileSync(path.join(ROOT, "lib/images/renderable.ts"), "utf8");
    expect(text.split(NEEDLE).length - 1).toBe(1);
  });
});
