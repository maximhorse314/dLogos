import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

/**
 * I6: EVERY PLEDGE ADMIN ROUTE IS GATED, and this is the exact failure shape R5 fixed.
 *
 * `getAdminProfileIdFromRequest` authorized on `profiles.is_admin`, a column nothing writes, so the
 * whole surface was fail-closed for every real admin and nobody noticed for three phases. The
 * mirror-image mistake is cheaper and worse: a route that forgets the gate entirely serves pledge
 * data, or moves a pledge, for anyone who can reach the URL. Both are invisible to tsc, to eslint
 * and to every route test, because a test drives the handler directly and mocks the gate.
 *
 * SO THE COVERAGE IS ASSERTED STRUCTURALLY, over the FILES rather than over a list somebody keeps.
 * A new route under this directory is included the moment it exists, which is the property a
 * hand-maintained inventory cannot have — the same reason `pages/admin/__tests__/adminTabs.test.ts`
 * parses its source instead of rendering it (g144).
 *
 * Test directories are excluded, and so is nothing else: if a file under here is not a route, this
 * test should be the thing that makes someone say so out loud.
 */

// The route sources: pages/api/v2/admin/pledges/** holds one-line stubs over them while /admin is
// mounted unported (legacy/to-port/README.md).
const ROUTES_DIR = join(process.cwd(), "legacy/to-port/api/v2/admin/pledges");

/** Every route module under the pledge admin surface, tests excluded. */
function routeFiles(dir: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);

    if (statSync(full).isDirectory()) {
      if (entry === "__tests__") continue;
      found.push(...routeFiles(full));
      continue;
    }

    if (entry.endsWith(".ts") || entry.endsWith(".tsx")) {
      if (entry.includes(".test.")) continue;
      found.push(full);
    }
  }

  return found;
}

const files = routeFiles(ROUTES_DIR);

describe("every pledge admin route is gated", () => {
  /**
   * FIRST, and positionally so: every assertion below is `it.each` over `files`, and `it.each([])`
   * registers NO tests at all rather than failing. So a moved directory or a broken walk would make
   * this whole suite pass by describing nothing, which is the one failure mode a coverage test
   * cannot afford. This is the only assertion here that does not iterate.
   */
  it("finds routes at all, so the per-file assertions below cannot register empty", () => {
    expect(files.length).toBeGreaterThanOrEqual(15);
  });

  it.each(files.map((file) => [relative(process.cwd(), file), file]))(
    "%s calls an admin gate before doing anything",
    (_label, file) => {
      const source = readFileSync(file, "utf8");
      const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

      /**
       * Either gate is acceptable and both are the same authority: `requirePledgeAdmin` is
       * `requireAdmin` plus the admin's profile id, and two routes reached for `requireAdmin`
       * directly before that wrapper existed. What is NOT acceptable is neither.
       */
      const gated = /await\s+require(PledgeAdmin|Admin)\s*\(/.test(code);
      expect(gated).toBe(true);

      // Imported as well as called: a call to something not imported would be a compile error, but
      // asserting both makes the failure message name the missing half.
      expect(code).toMatch(/import\s*\{[^}]*require(PledgeAdmin|Admin)[^}]*\}/);
    }
  );

  /**
   * THE RETIRED AUTHORITY IS GONE, not merely unused. A route re-introducing the `is_admin` read
   * would pass every assertion above while re-creating the outage, because it would still be
   * calling a gate.
   */
  it.each(files.map((file) => [relative(process.cwd(), file), file]))(
    "%s does not consult profiles.is_admin",
    (_label, file) => {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");

      expect(code).not.toMatch(/is_admin/);
      expect(code).not.toMatch(/getAdminProfileIdFromRequest/);
    }
  );

  /**
   * The gate OWNS the response on refusal and returns null, so every caller's contract is a bail.
   * A route that ignored the null would carry on with an undefined client and answer 500 to a
   * caller who should have read 403.
   */
  it.each(files.map((file) => [relative(process.cwd(), file), file]))(
    "%s bails when the gate refuses",
    (_label, file) => {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");

      expect(code).toMatch(/if\s*\(!\s*gate\s*\)\s*return\s*;/);
    }
  );

  /**
   * `withApiSecurity` must not be called as well: the gate already runs it with `requireAuth`, so a
   * second call charges the request against the rate limiter twice and answers 405 from whichever
   * check ran first.
   */
  it.each(files.map((file) => [relative(process.cwd(), file), file]))(
    "%s does not run withApiSecurity a second time",
    (_label, file) => {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");

      expect(code).not.toMatch(/await\s+withApiSecurity\s*\(/);
    }
  );
});
