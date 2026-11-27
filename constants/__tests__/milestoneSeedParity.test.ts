// The migration cannot import TypeScript, so milestone seed rows are GENERATED
// from the registry by scripts/milestones/generate-seed-sql.ts and pasted in.
// This is the drift guard: a rule added to constants/milestone_registry.ts and
// never seeded would be a rule that silently never fires, and a seeded key the
// registry has dropped would leave an orphan row the hub still lists.
//
// It reads EVERY migration, not one file. An applied migration is already in
// schema_migrations on the shared DBs, so editing it would never run again and
// the new rule's first event would 23503 against the missing FK row: a 14th rule
// needs a NEW migration, and this test has to pass once that migration exists.
import { readdirSync, readFileSync } from "fs";
import path from "path";

import { MILESTONE_RULES, DEFAULT_MILESTONE_TEMPLATES } from "@/constants/milestone_registry";

const MIGRATIONS_DIR = path.join(process.cwd(), "supabase/migrations");

interface SeededRow {
  /** The row's literal text, minus the leading paren and trailing comma. */
  row: string;
  file: string;
}

/** Every seed row for `table`, across every migration, keyed by rule_key. */
function seedRows(table: string): Map<string, SeededRow> {
  const byKey = new Map<string, SeededRow>();
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();

  for (const file of files) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    const blocks = Array.from(sql.matchAll(
      new RegExp(`INSERT INTO public\\.${table} \\([^)]*\\) VALUES([\\s\\S]*?);`, "gm"),
    ));
    for (const block of blocks) {
      for (const row of Array.from(block[1].matchAll(/^\s*\('([^']+)'(.*)$/gm))) {
        const key = row[1];
        const prior = byKey.get(key);
        // Two migrations seeding the same key is the drift this guard exists for:
        // whichever ran first wins at deploy time and the other is dead text.
        if (prior) {
          throw new Error(
            `${table} seeds '${key}' in both ${prior.file} and ${file}; only one migration may seed a rule`,
          );
        }
        byKey.set(key, { row: row[0].trim(), file });
      }
    }
  }
  return byKey;
}

const rules = seedRows("milestone_rules");
const templates = seedRows("milestone_templates");

describe("milestone seed parity with the registry", () => {
  it("seeds every registry rule in some migration, and nothing the registry dropped", () => {
    expect(Array.from(rules.keys()).sort()).toEqual(MILESTONE_RULES.map((r) => r.key).sort());
  });

  it("gives every registry rule a default template in some migration", () => {
    expect(Array.from(templates.keys()).sort()).toEqual(MILESTONE_RULES.map((r) => r.key).sort());
  });

  it("seeds each rule's enabledByDefault, ladder and cadence verbatim", () => {
    for (const rule of MILESTONE_RULES) {
      const seeded = rules.get(rule.key);
      expect(seeded).toBeDefined();
      const row = seeded!.row;

      expect(row).toContain(`'${rule.key}', '${rule.entity}', ${rule.enabledByDefault}`);

      const ladder =
        rule.trigger.kind === "ladder"
          ? `ARRAY[${rule.trigger.defaults.join(", ")}]::int[]`
          : "NULL";
      const cadence = rule.trigger.kind === "cadence" ? `'${rule.trigger.every}'` : "NULL";
      expect(row).toContain(`${ladder}, ${cadence})`);
    }
  });

  it("seeds the registry's default template text, quotes escaped", () => {
    for (const rule of MILESTONE_RULES) {
      const seeded = templates.get(rule.key);
      expect(seeded).toBeDefined();
      const template = DEFAULT_MILESTONE_TEMPLATES[rule.key];
      expect(template).toBeTruthy();
      // Postgres escapes a quote by doubling it; the rest of the text is verbatim.
      expect(seeded!.row).toContain(`'${template.replace(/'/g, "''")}'`);
      expect(seeded!.row).toContain("true, true)");
    }
  });

  it("seeds each rule's row and its default template from the same migration", () => {
    for (const rule of MILESTONE_RULES) {
      expect(templates.get(rule.key)!.file).toBe(rules.get(rule.key)!.file);
    }
  });
});
