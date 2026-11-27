/**
 * Prints the milestone_rules + milestone_templates seed INSERTs for the milestone
 * tables, straight off constants/milestone_registry.ts.
 *
 * A migration cannot import TypeScript, so it carries the generated text and
 * constants/__tests__/milestoneSeedParity.test.ts fails if the two ever disagree.
 *
 * ADDING A 14TH RULE NEEDS A NEW MIGRATION, not an edit to an existing one: once
 * a migration is in schema_migrations on a shared DB it never runs again, so a
 * row appended to it would never land and the detector's first event for that
 * rule would fail the FK. Run with --missing, paste the output into a new
 * migration file, and the parity test goes green.
 *
 * Usage:
 *   npx tsx scripts/milestones/generate-seed-sql.ts             # every rule
 *   npx tsx scripts/milestones/generate-seed-sql.ts --missing   # only rules no migration seeds yet
 *   npx tsx scripts/milestones/generate-seed-sql.ts --check     # exit 1 if a rule is unseeded
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MILESTONE_RULES,
  DEFAULT_MILESTONE_TEMPLATES,
  type MilestoneRule,
} from "../../constants/milestone_registry";

const MIGRATIONS_DIR = "supabase/migrations";

/** Postgres string literal. Doubling the quote is the whole escape rule. */
function lit(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function ruleRow(rule: MilestoneRule): string {
  const ladder =
    rule.trigger.kind === "ladder" ? `ARRAY[${rule.trigger.defaults.join(", ")}]::int[]` : "NULL";
  const cadence = rule.trigger.kind === "cadence" ? lit(rule.trigger.every) : "NULL";
  return `  (${lit(rule.key)}, ${lit(rule.entity)}, ${rule.enabledByDefault}, ${ladder}, ${cadence})`;
}

function templateRow(rule: MilestoneRule): string {
  return `  (${lit(rule.key)}, ${lit(rule.label)}, ${lit(DEFAULT_MILESTONE_TEMPLATES[rule.key])}, true, true)`;
}

/** Rule keys any migration already seeds into `table`. */
function seededKeys(table: string): Set<string> {
  const dir = resolve(process.cwd(), MIGRATIONS_DIR);
  const keys = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(resolve(dir, file), "utf8");
    const blocks = Array.from(sql.matchAll(
      new RegExp(`INSERT INTO public\\.${table} \\([^)]*\\) VALUES([\\s\\S]*?);`, "gm"),
    ));
    for (const block of blocks) {
      for (const row of Array.from(block[1].matchAll(/^\s*\('([^']+)'/gm))) keys.add(row[1]);
    }
  }
  return keys;
}

export function generateSeedSql(rules: readonly MilestoneRule[] = MILESTONE_RULES): string {
  if (rules.length === 0) return "";
  return [
    "INSERT INTO public.milestone_rules (rule_key, entity_type, enabled, ladder, cadence) VALUES",
    rules.map(ruleRow).join(",\n"),
    "ON CONFLICT (rule_key) DO NOTHING;",
    "",
    "INSERT INTO public.milestone_templates (rule_key, name, template, is_default, enabled) VALUES",
    rules.map(templateRow).join(",\n"),
    "ON CONFLICT DO NOTHING;",
    "",
  ].join("\n");
}

/** Registry rules no migration seeds into either table yet. */
export function unseededRules(): MilestoneRule[] {
  const seededRules = seededKeys("milestone_rules");
  const seededTemplates = seededKeys("milestone_templates");
  return MILESTONE_RULES.filter((r) => !seededRules.has(r.key) || !seededTemplates.has(r.key));
}

function main() {
  const missing = unseededRules();

  if (process.argv.includes("--check")) {
    if (missing.length > 0) {
      process.stderr.write(
        `${missing.length} milestone rule(s) are in the registry but seeded by no migration:\n`,
      );
      for (const r of missing) process.stderr.write(`  ${r.key}\n`);
      process.stderr.write("Run with --missing and paste the output into a NEW migration.\n");
      process.exit(1);
    }
    process.stdout.write("Every milestone rule is seeded by a migration.\n");
    return;
  }

  if (process.argv.includes("--missing")) {
    if (missing.length === 0) {
      process.stderr.write("Every milestone rule is already seeded; nothing to add.\n");
      return;
    }
    process.stdout.write(generateSeedSql(missing));
    return;
  }

  process.stdout.write(generateSeedSql());
}

if (require.main === module) main();
