/**
 * Validates one speaker endgame research file against the schema, for the research agents
 * (docs/archive/superpowers/plans/2026-10-06-speaker-endgame-prototype.md, Task 2).
 * Usage: npx tsx scripts/prototypes/validate-speaker-research.ts <path-to-json>
 * Prints "OK: <path>" and exits 0, or one line per issue and exits 1.
 */
import { readFileSync } from "node:fs";
import { ResearchDossierSchema } from "../../app/(app)/prototypes/speakers/_lib/schema";

const file = process.argv[2];
if (!file) {
  console.log("usage: validate-speaker-research.ts <path-to-json>");
  process.exit(2);
}

const result = ResearchDossierSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
if (result.success) {
  console.log(`OK: ${file}`);
  process.exit(0);
}
for (const issue of result.error.issues) console.log(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
process.exit(1);
