// No app code calls a database function through supabase-js (CLAUDE.md §3 rule 4: services query
// Postgres with Drizzle). The last `.rpc(...)` callers went in the architecture revision
// (2026-10-16), so the old rule (every rpc either handled in mocks/demo/supabase/rpcs/ or ledgered
// in OUT_OF_DEMO_SCOPE) became this one: the scan must come back empty.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { scanRpcLiterals, scanFromLiterals } from "./scanRpcs";
import { OUT_OF_DEMO_SCOPE } from "../OUT_OF_DEMO_SCOPE";
import { FIXTURES } from "../fixtures";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

describe("no rpc calls", () => {
  it("the scan finds an rpc literal (scanner sanity)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-scan-"));
    fs.mkdirSync(path.join(root, "services"));
    fs.writeFileSync(path.join(root, "services", "probe.ts"), "await client\n  .rpc(\"probe_fn\", {});\n");
    try {
      expect(Object.fromEntries(scanRpcLiterals(root))).toEqual({ probe_fn: ["services/probe.ts"] });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("no app code calls a database function", () => {
    expect(Object.fromEntries(scanRpcLiterals(REPO_ROOT))).toEqual({});
  });
});

// Same discipline for `.from("table")` reads: a table used in app code must be
// either seeded (FIXTURES, incl. known-empty) or ledgered in
// OUT_OF_DEMO_SCOPE.tables with a reason. Without this, an un-fixtured table
// silently returns [] in loose demo mode (looks like an empty section, not a
// bug) - the blind spot this test closes.
describe("demo table coverage", () => {
  const usedTables = scanFromLiterals(REPO_ROOT);
  const known = new Set([
    ...Object.keys(FIXTURES),
    ...Object.keys(OUT_OF_DEMO_SCOPE.tables),
  ]);

  it("the scan finds a .from() table literal (scanner sanity)", () => {
    // App code reads tables through Drizzle, so the real scan is nearly empty (the close-lists,
    // 2026-10-16); a probe proves the scanner still sees a supabase-js table read.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "from-scan-"));
    fs.mkdirSync(path.join(root, "services"));
    fs.writeFileSync(path.join(root, "services", "probe.ts"), ["await client", "  .from(\"probe_table\").select(\"id\");", ""].join("\n"));
    try {
      expect(Object.fromEntries(scanFromLiterals(root))).toEqual({ probe_table: ["services/probe.ts"] });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("every table read via .from() is seeded or explicitly out of demo scope", () => {
    const missing = Array.from(usedTables.keys())
      .filter((t) => !known.has(t))
      .sort();
    const detail = missing
      .map((t) => `  ${t}  (read in: ${usedTables.get(t)?.slice(0, 3).join(", ")})`)
      .join("\n");
    if (missing.length > 0) {
      throw new Error(
        `Table(s) read via .from() with no demo coverage decision:\n${detail}\n\n` +
          "Fix: seed it in mocks/demo/fixtures/ (real rows or known-empty []), OR " +
          "add it to OUT_OF_DEMO_SCOPE.tables with a reason.",
      );
    }
  });
});
