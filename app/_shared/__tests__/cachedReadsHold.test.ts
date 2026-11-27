import fs from "fs";
import path from "path";

/**
 * EVERY `"use cache"` READ HOLDS ITS FAILURE INSTEAD OF THROWING (docs/playbooks/caching.md §1).
 *
 * An error thrown inside a cache fill fails `next build` even when the caller catches it, so a
 * cached body runs its read through `nullOnFailure` (`app/_shared/lib/loaderUtils.ts`; a persona
 * page's `usable` is the same with its quiet "unusable" answer): a failure is `null`, held for
 * seconds, which the build leaves as a per-request hole. A read that falls back inside a service
 * reports it (`Degraded`), so its fallback is held for seconds too, never for the tier. This fails on a `"use cache"` body under
 * `app/` that does neither, unless it is listed below with its reason.
 */

const ROOT = path.resolve(__dirname, "../../..");
const APP = path.join(ROOT, "app");

/** `file:function` → why it holds its failures some other way. */
const EXCEPTIONS: Record<string, string> = {
  "app/(standalone)/nominate/_components/VoteStep.tsx:BuiltPicker":
    "a cached component (the picker built at deploy, the flow's and the landing hero's): it reads its loaders first (each holds its own failure) and holds itself for seconds when one failed",
  "app/_shared/lib/pairEntities.ts:speakerCached": "a miss (null) and a failure (undefined) are told apart; the failure is held for seconds inline",
  "app/_shared/lib/pairEntities.ts:showCached": "as speakerCached, and the service's 404 is a miss, not a failure",
};

const HOLDS = /\bnullOnFailure\(|\busable\(/;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

/** Each `"use cache"` body in a file: the enclosing function's name and its text up to the closing `}` at column 0. */
function cachedBodies(source: string): { name: string; body: string }[] {
  const lines = source.split("\n");
  const bodies: { name: string; body: string }[] = [];
  lines.forEach((line, i) => {
    if (!/^\s*["']use cache/.test(line)) return;
    let j = i;
    while (j >= 0 && !/function\s+\w+/.test(lines[j])) j--;
    const name = /function\s+(\w+)/.exec(lines[j] ?? "")?.[1] ?? "?";
    let k = i;
    while (k < lines.length && !/^\}/.test(lines[k])) k++;
    bodies.push({ name, body: lines.slice(i, k).join("\n") });
  });
  return bodies;
}

const found = sourceFiles(APP).flatMap((file) => {
  const rel = path.relative(ROOT, file).split(path.sep).join("/");
  return cachedBodies(fs.readFileSync(file, "utf8")).map((b) => ({ key: `${rel}:${b.name}`, holds: HOLDS.test(b.body) }));
});

describe("cached reads hold their failures", () => {
  it("finds the cached reads", () => {
    expect(found.length).toBeGreaterThan(50);
  });

  it("runs every cached read through nullOnFailure (or usable), or names why not", () => {
    const offenders = found.filter((b) => !b.holds && !(b.key in EXCEPTIONS)).map((b) => b.key);
    expect(offenders).toEqual([]);
  });

  it("lists no exception that no longer exists or now holds", () => {
    const stale = Object.keys(EXCEPTIONS).filter((key) => !found.some((b) => b.key === key && !b.holds));
    expect(stale).toEqual([]);
  });
});
