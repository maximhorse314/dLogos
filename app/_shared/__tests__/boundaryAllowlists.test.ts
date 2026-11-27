import fs from "fs";
import path from "path";
import allowlists from "@/eslint.allowlists.json";
import { handleMatches, peopleScope, violations } from "@/scripts/boundaries";

/**
 * THE BOUNDARY ALLOW-LISTS ONLY SHRINK (eslint.allowlists.json, the ESLint rule
 * `dlogos-boundaries/boundaries`, scripts/boundaries.js). ESLint fails a file outside a list that
 * breaks a rule; this fails a listed file that no longer does (or no longer exists), so a file that
 * moved to Drizzle or dropped its `next` import is taken off its list in the same change.
 * `peopleByHandle` is also scanned here in full, since ESLint does not lint ops-runner.
 */

const ROOT = path.resolve(__dirname, "../../..");
type Rule = "servicesNoNext" | "supabaseClients" | "peopleByHandle";
const RULES: Rule[] = ["servicesNoNext", "supabaseClients", "peopleByHandle"];
const ALLOWED_PEOPLE: Record<string, string> = allowlists.peopleByHandleAllowed;

/** Every source file under `dir` (repo-relative, posix). */
function sourceFiles(dir: string): string[] {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === "node_modules" ? [] : sourceFiles(rel);
    return /\.(ts|tsx|js|mjs|cjs)$/.test(e.name) ? [rel] : [];
  });
}

const breaks = (file: string, rule: Rule) => {
  const full = path.join(ROOT, file);
  return fs.existsSync(full) && violations(file, fs.readFileSync(full, "utf8"))[rule];
};

describe("the backend boundary allow-lists", () => {
  it.each<Rule>(RULES)("every %s entry still breaks its rule", (rule) => {
    expect(allowlists[rule].filter((file) => !breaks(file, rule))).toEqual([]);
  });

  it("lists each file once, sorted", () => {
    for (const rule of RULES) {
      const list = allowlists[rule];
      expect(list).toEqual(Array.from(new Set(list)).sort());
    }
  });

  it("every allowed X-sourced lookup still matches, has its reason and is not also a violation", () => {
    const files = Object.keys(ALLOWED_PEOPLE);
    expect(files.filter((file) => !breaks(file, "peopleByHandle"))).toEqual([]);
    expect(files.filter((file) => ALLOWED_PEOPLE[file].trim().length < 20)).toEqual([]);
    expect(files.filter((file) => allowlists.peopleByHandle.includes(file))).toEqual([]);
  });

  it("no file outside the two lists matches a person on x_handle or username (ops-runner included)", () => {
    const listed = new Set([...allowlists.peopleByHandle, ...Object.keys(ALLOWED_PEOPLE)]);
    const dirs = ["app", "lib", "services", "utils", "hooks", "components", "db", "constants", "schemas", "types", "interfaces", "ops-runner/src"];
    const files = [...dirs.flatMap(sourceFiles), "proxy.ts"].filter(peopleScope);
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter((file) => !listed.has(file) && breaks(file, "peopleByHandle"))).toEqual([]);
  });

  it("the shared predicates match what the rule means", () => {
    expect(violations("services/x/index.ts", "import { after } from \"next/server\";").servicesNoNext).toBe(true);
    expect(violations("services/x/index.ts", "import type { ReactNode } from \"react\";").servicesNoNext).toBe(true);
    expect(violations("services/x/index.ts", "const m = await import(\"@/app/_shared/lib/x\");").servicesNoNext).toBe(true);
    expect(violations("lib/x.ts", "import { after } from \"next/server\";").servicesNoNext).toBe(false);
    expect(violations("lib/x.ts", "import type { SupabaseClient } from \"@supabase/supabase-js\";").supabaseClients).toBe(true);
    expect(violations("lib/x.ts", "import { createBackendServiceRoleClient } from \"@/services/backendAuthService\";").supabaseClients).toBe(true);
    expect(violations("lib/x.ts", "import { getBackendSupabaseUser } from \"@/services/backendAuthService\";").supabaseClients).toBe(false);
    expect(violations("lib/__tests__/x.test.ts", "import \"@supabase/supabase-js\";").supabaseClients).toBe(false);
    expect(violations("lib/x.ts", "// import \"@supabase/supabase-js\";").supabaseClients).toBe(false);
  });

  describe("peopleByHandle", () => {
    const matches = (code: string) => handleMatches(code).length > 0;

    it.each([
      ["a supabase-js filter on x_handle", "db.from(\"profiles\").select(\"id\").eq(\"x_handle\", h)"],
      ["an ilike on an embedded handle column", "q.ilike(\"topics.speaker_x_handle\", h)"],
      ["an in() on username", "q.in(\"username\", names)"],
      ["a column picked by a ternary", "q.eq(\n  id ? \"nominee_profile_id\" : \"x_handle\",\n  id ?? h)"],
      ["a PostgREST filter string", "q.or(`x_handle.ilike.${h},x_handle.ilike.@${h}`)"],
      ["a Drizzle eq on profiles.xHandle", "db.select().from(profiles).where(eq(profiles.xHandle, h))"],
      ["a Drizzle inArray on a speaker handle", "where(inArray(topics.speakerXHandle, hs))"],
      ["a Drizzle eq on username", "where(eq(profiles.username, u))"],
      ["a sql template on a handle column", "sql`lower(${topics.speakerXHandle}) = lower(${h})`"],
      ["raw SQL on x_handle", "sql`select 1 from p where lower(regexp_replace(p.x_handle, '^@', '')) = ${h}`"],
      ["an insert writing username", "db.from(\"profiles\").insert({ x_handle: h, username: bare })"],
      ["a profile row with a username, inserted", "const row = { xHandle: h, username: bare };\nawait db.insert(profiles).values(row);"],
    ])("flags %s", (_, code) => expect(matches(code)).toBe(true));

    it.each([
      ["a lookup by id", "db.from(\"profiles\").select(\"x_handle, username\").eq(\"id\", id)"],
      ["a lookup by slug", "where(eq(profiles.slug, slug))"],
      ["a null check", "q.is(\"x_handle\", null).not(\"x_handle\", \"is\", null)"],
      ["an API query string", "fetch(`/api/v2/x?x_handle=${encodeURIComponent(h)}`)"],
      ["a projection", "db.select({ xHandle: profiles.xHandle, username: profiles.username })"],
      ["an insert that clears username", "db.from(\"profiles\").insert({ ...row, username: null })"],
      ["a username variable", "const username = (row.username ?? \"\").trim();"],
      ["a comment", "// .eq(\"x_handle\", h)\n/* eq(profiles.xHandle, h) */"],
    ])("leaves %s alone", (_, code) => expect(matches(code)).toBe(false));

    it("covers ops-runner's source but not tests or the generated schema", () => {
      expect(peopleScope("ops-runner/src/people/profiles.ts")).toBe(true);
      expect(peopleScope("ops-runner/src/__tests__/x.test.ts")).toBe(false);
      expect(peopleScope("services/x/__tests__/x.test.ts")).toBe(false);
      expect(peopleScope("db/schema.ts")).toBe(false);
      expect(peopleScope("legacy/pages-router/x.ts")).toBe(false);
    });
  });
});
