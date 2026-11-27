import fs from "fs";
import path from "path";

/**
 * NO EXACT COUNT OF A BIG TABLE (docs/playbooks/services.md §9, "Production scale").
 *
 * `select count(*) from podcasts` reads the whole table: ~2 GB per call on production's 2.8M shows.
 * The site totals did it from a cached read that timed out and refilled, which saturated the
 * production disk on 2026-10-29 while staging, a fraction of the size, never noticed. A total of a
 * big table is the planner's estimate (`services/discovery/rankings.ts` `estimatedRows`); a count
 * is always narrowed by an indexed `where` (one show's episodes, a page of ids). This fails on an
 * unfiltered count of a table in `BIG` anywhere under `services/`, `app/` or `lib/`: a raw
 * `count(*) from ${table})`, a `$count(table)` without a filter, or a `count()` select whose
 * `.from(table)` chain has no `.where(`.
 */

const ROOT = path.resolve(__dirname, "../../..");
const DIRS = ["services", "app", "lib"];

/** Production's big tables, by their Drizzle export name. */
const BIG = ["podcasts", "episodes"];

/**
 * The one allowed whole count: `estimatedRows`'s fallback for a table never analyzed (PGlite, a
 * fresh preview branch), an InitPlan Postgres runs only then. A count on a line that hands it to
 * `estimatedRows(` is skipped.
 */
const ESTIMATE_FALLBACK = /estimatedRows\(/;

function sourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const table = `(?:${BIG.join("|")})`;
const RAW = new RegExp(`count\\((?:\\*)?\\)(?:::\\w+)?\\s+from\\s+\\$\\{${table}\\}\\s*\\)`);
const DOLLAR = new RegExp(`\\$count\\(\\s*${table}\\s*\\)`);
const FROM = new RegExp(`\\.from\\(\\s*${table}\\s*\\)`, "g");

/** Each unfiltered big-table count in `source`, as a short quote. */
export function wholeTableCounts(source: string): string[] {
  const found: string[] = [];
  for (const line of source.split("\n")) {
    if (ESTIMATE_FALLBACK.test(line)) continue;
    for (const re of [RAW, DOLLAR]) {
      const m = re.exec(line);
      if (m) found.push(m[0]);
    }
  }
  for (const m of Array.from(source.matchAll(FROM))) {
    const at = m.index ?? 0;
    const statementStart = Math.max(source.lastIndexOf(";", at), source.lastIndexOf("await ", at));
    const select = source.slice(statementStart, at);
    if (!/\.select\(\s*\{[^]*\bcount\(\)/.test(select)) continue;
    const end = source.indexOf(";", at);
    const chain = source.slice(at, end === -1 ? undefined : end);
    if (!/\.where\(/.test(chain)) found.push(m[0]);
  }
  return found;
}

describe("no exact count of a big table", () => {
  test("the matcher sees each shape and passes a narrowed count", () => {
    expect(wholeTableCounts("sql`(select count(*)::int from ${podcasts})`")).toHaveLength(1);
    expect(wholeTableCounts("await db.$count(episodes);")).toHaveLength(1);
    expect(wholeTableCounts("const [r] = await db.select({ n: count() }).from(podcasts);")).toHaveLength(1);
    expect(wholeTableCounts("const [r] = await db.select({ n: count() }).from(episodes).where(eq(episodes.podcastId, id));")).toEqual([]);
    expect(wholeTableCounts("sql`(select count(*) from ${episodes} where ${eq(episodes.podcastId, id)})`")).toEqual([]);
    expect(wholeTableCounts("const rows = await db.select({ id: podcasts.id }).from(podcasts).limit(5);")).toEqual([]);
    expect(wholeTableCounts("podcasts: estimatedRows(\"podcasts\", sql`(select count(*) from ${podcasts})`),")).toEqual([]);
  });

  test("no service, page or helper counts a big table whole", () => {
    const offenders = DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
      .map((file) => ({ file: path.relative(ROOT, file).split(path.sep).join("/"), hits: wholeTableCounts(fs.readFileSync(file, "utf8")) }))
      .filter(({ hits }) => hits.length > 0)
      .map(({ file, hits }) => `${file}: ${hits.join(", ")}`);
    expect(offenders).toEqual([]);
  });
});
