import fs from "fs";
import path from "path";

/**
 * NO `ILIKE` ON A BIG TABLE (docs/playbooks/services.md §9, "Production scale").
 *
 * `ILIKE` uses no btree index, so a match on a column of a big table reads the whole table. The
 * name matches on `profiles` did, 16.7 s a call, and with the search fallback's `%q%` over
 * `podcasts` they saturated the production disk on 2026-10-29. An exact name match is
 * `services/profiles/names.ts` `nameIs` (`lower() =` over `idx_profiles_name_lower`); a show by
 * name is `lower(name) =` over `idx_podcasts_name_lower`; a text search is Elasticsearch's. This
 * fails on `ilike(` / `notIlike(` over a column of a table in `BIG`, or a raw `${table.column} ilike`,
 * anywhere under `services/`, `app/` or `lib/`.
 */

const ROOT = path.resolve(__dirname, "../../..");
const DIRS = ["services", "app", "lib"];

/** Production's big tables, by their Drizzle export name. */
const BIG = ["podcasts", "episodes", "profiles"];

function sourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const table = `(?:${BIG.join("|")})`;
const HELPER = new RegExp(`\\b(?:not)?[iI]like\\(\\s*${table}\\.\\w+`, "g");
const RAW = new RegExp(`\\$\\{${table}\\.\\w+\\}\\s+(?:not\\s+)?ilike\\b`, "gi");

/** Each `ILIKE` over a big table's column in `source`, as a short quote. */
export function bigTableIlikes(source: string): string[] {
  return [HELPER, RAW].flatMap((re) => Array.from(source.matchAll(re), (m) => m[0]));
}

describe("no ILIKE on a big table", () => {
  test("the matcher sees each shape and passes an indexed match", () => {
    expect(bigTableIlikes("where(ilike(profiles.firstName, first))")).toHaveLength(1);
    expect(bigTableIlikes("where(notIlike(podcasts.name, q))")).toHaveLength(1);
    expect(bigTableIlikes("sql`${profiles.lastName} ILIKE ${q}`")).toHaveLength(1);
    expect(bigTableIlikes("where(ilike(blogPosts.title, q))")).toEqual([]);
    expect(bigTableIlikes("where(eq(sql`lower(${podcasts.name})`, sql`lower(${q})`))")).toEqual([]);
  });

  test("no service, page or helper matches a big table with ILIKE", () => {
    const offenders = DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
      .map((file) => ({ file: path.relative(ROOT, file).split(path.sep).join("/"), hits: bigTableIlikes(fs.readFileSync(file, "utf8")) }))
      .filter(({ hits }) => hits.length > 0)
      .map(({ file, hits }) => `${file}: ${hits.join(", ")}`);
    expect(offenders).toEqual([]);
  });
});
