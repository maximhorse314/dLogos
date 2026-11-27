/**
 * @jest-environment node
 *
 * The generated schema files are never edited by hand (CLAUDE.md rule 4): CI writes them and records
 * their hash in db/schema.fingerprint. A hand edit to db/schema.ts, db/relations.ts or
 * db/demoSchema.generated.ts no longer matches that hash and fails here, before it is pushed. A new
 * migration alone does not fail it: CI regenerates the schema on the push.
 */
import { execFileSync } from "node:child_process";

describe("the generated schema", () => {
  it("matches what CI generated (db/schema.fingerprint)", () => {
    let output = "";
    let ok = true;
    try {
      execFileSync(process.execPath, ["scripts/db-schema-fingerprint.mjs", "outputs"], { encoding: "utf8", stdio: "pipe" });
    } catch (error) {
      ok = false;
      output = String((error as { stdout?: string }).stdout ?? error);
    }
    expect(output).toBe("");
    expect(ok).toBe(true);
  });
});
