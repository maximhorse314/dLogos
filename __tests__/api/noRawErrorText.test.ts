import * as fs from "fs";
import * as path from "path";

/**
 * GUARD: an API response's `error` must never be built from raw internal text
 * (driver / exception messages). `error` crosses the network — docs/features/api/playbook.md "API
 * Response Format": return a stable code (+ a user-facing `message`), and log
 * the detail server-side.
 *
 * A source scan, like the repo's other guards: it flags `errorResponse(...)` /
 * `error: ...` lines that read `.message`, `instanceof Error` or `String(err)`.
 * The allow-list is what the scan cannot tell apart from a leak — zod text
 * describing the caller's own input, and stable codes that live in a variable —
 * each with the reason. A NEW raw site fails this test: fix it, don't extend the list.
 */

const REPO = path.join(__dirname, "..", "..");
/** The served API code: the app/api handlers (legacy/, the retired and the to-port routes, is not served). */
const ROOTS = ["app/api"];

/** file (posix, from the repo root) -> substrings of lines that are safe. */
const ALLOWED: Record<string, string[]> = {
  // zod text about the caller's own request
};

function isRaw(line: string): boolean {
  if (!/errorResponse\(|error:\s|apiResponse\(|errorResponse$/.test(line)) return false;
  if (/\.issues|parsed\.error|parseResult\.error|bodyResult\.error|validation\.error|Result\.error\.message|queryResult\.error|link\.error|upload\.error/.test(line)) return false;
  return /\.message|String\(\s*(e|err|error)\s*\)|instanceof Error/.test(line);
}

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : routeFiles(full);
    return /\.ts$/.test(entry.name) ? [full] : [];
  });
}

describe("API routes never put raw internal text in `error`", () => {
  it("has no unlisted raw-text response", () => {
    const offenders: string[] = [];
    for (const file of ROOTS.flatMap((root) => routeFiles(path.join(REPO, root)))) {
      const rel = path.relative(REPO, file).split(path.sep).join("/");
      const allowed = ALLOWED[rel] ?? [];
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        const wrapped = /errorResponse\(\s*$/.test(lines[i - 1] ?? "") && /\.message|instanceof Error/.test(line) && !/\.issues/.test(line);
        if (!(isRaw(line) || wrapped)) return;
        if (allowed.some((ok) => line.includes(ok))) return;
        offenders.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the allow-list honest (every entry still matches a line)", () => {
    const stale: string[] = [];
    for (const [rel, needles] of Object.entries(ALLOWED)) {
      const file = path.join(REPO, ...rel.split("/"));
      const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      for (const needle of needles) if (!text.includes(needle)) stale.push(`${rel}: ${needle}`);
    }
    expect(stale).toEqual([]);
  });
});
