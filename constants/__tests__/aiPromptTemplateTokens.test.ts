import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { promptRegistry, isPromptKey, type PromptKey } from "@/constants/ai_prompt_registry";

/**
 * Guards the failure mode that took `nomination.catalysts` down for every generation in
 * production (fixed by 20260804130000_fix_catalysts_prompt_undeclared_x_handle.sql).
 *
 * WHAT WENT WRONG. All three 2026-07-29 catalyst migrations rewrote `user_prompt`
 * WHOLESALE from a copy taken before 20260727140000 removed `{{x_handle}}`, so each
 * reintroduced a token the registry no longer declares. ops-runner's
 * `interpolate()` throws on any template token missing from the hydrated variable map
 * (extra hydrated vars are harmless; a missing template var is fatal), so catalysts died
 * with "Missing template variable: x_handle" on every run — invisibly, because a `SET`
 * cannot fail and nothing asserted the result.
 *
 * WHAT THIS CHECKS. For every prompt key, the LAST migration that assigns its whole
 * template (`UPDATE ... SET user_prompt = E'...' WHERE ... key = '<one key>'`) must use
 * only tokens that key declares. That is the exact shape of the write that broke, and it
 * is the shape a future clobber would take.
 *
 * SCOPE, STATED HONESTLY — this deliberately does NOT try to reconstruct each template
 * by simulating SQL:
 *   - Multi-key INSERT seeds are skipped. Picking "the user_prompt literal" out of a
 *     multi-column tuple needs a heuristic, and a draft of this test using one silently
 *     misread two keys. A guard that misreads is worse than no guard.
 *   - Incremental writes (`|| '...'` appends, `replace(...)` splices) are skipped for the
 *     same reason. Both existing ones (20260727140000, 20260727160000) carry their own
 *     in-migration DO-block assertions, which is the convention to follow: any migration
 *     touching `user_prompt` should assert its own outcome in SQL, where the check is
 *     exact. This test is the backstop for the wholesale-overwrite case, not a
 *     replacement for that.
 *   - It reads migrations, not the database. The admin API upserts the active row in
 *     place, so a hand-edited prod prompt can still drift from what the migrations say.
 *     It catches the migration class of bug, which is the one that actually happened.
 *
 * Only the LAST full assignment per key is checked, so the three superseded 07-29
 * migrations are correctly ignored rather than failing forever.
 */

const MIGRATIONS_DIR = join(__dirname, "../../supabase/migrations");

/** `UPDATE public.ai_prompts SET user_prompt = E'…' WHERE … key = 'one.key'` */
const FULL_ASSIGNMENT =
  /UPDATE\s+public\.ai_prompts\s+SET\s+user_prompt\s*=\s*(E?'(?:[^']|'')*')\s*WHERE([\s\S]*?)(?:;|$)/gi;

function tokensIn(sqlLiteral: string): string[] {
  const found = Array.from(sqlLiteral.matchAll(/\{\{\s*(\w+)\s*\}\}/g)).map((m) => m[1]);
  return Array.from(new Set(found));
}

/** The single prompt key a WHERE clause targets, or null when it targets several (or none). */
function singleTargetKey(whereClause: string): PromptKey | null {
  const quoted = Array.from(whereClause.matchAll(/'([a-z_]+\.[a-z_]+)'/g)).map((m) => m[1]);
  const keys = Array.from(new Set(quoted.filter(isPromptKey)));
  return keys.length === 1 ? (keys[0] as PromptKey) : null;
}

interface Assignment {
  file: string;
  key: PromptKey;
  tokens: string[];
}

/** Every wholesale template assignment across all migrations, in timestamp order. */
function collectFullAssignments(): Assignment[] {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort(); // filenames are timestamp-prefixed, so lexical order == apply order

  const out: Assignment[] = [];
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    if (!sql.includes("ai_prompts")) continue;
    for (const match of Array.from(sql.matchAll(FULL_ASSIGNMENT))) {
      const [, literal, whereClause] = match;
      const key = singleTargetKey(whereClause);
      if (!key) continue;
      out.push({ file, key, tokens: tokensIn(literal) });
    }
  }
  return out;
}

/** The winning assignment per key — later migrations supersede earlier ones. */
function lastAssignmentPerKey(): Map<PromptKey, Assignment> {
  const winner = new Map<PromptKey, Assignment>();
  for (const a of collectFullAssignments()) winner.set(a.key, a); // ordered, so last wins
  return winner;
}

describe("ai_prompts template tokens vs declaredVars", () => {
  it("finds the wholesale template assignments it is meant to police", () => {
    // If the regex stops matching (someone reformats the migrations, or Postgres syntax
    // changes), this test would pass vacuously and guard nothing. Fail loudly instead.
    const found = collectFullAssignments();
    expect(found.length).toBeGreaterThan(0);
    expect(Array.from(lastAssignmentPerKey().keys())).toContain("nomination.catalysts");
  });

  it("every key's latest wholesale assignment uses only tokens that key declares", () => {
    const offenders: string[] = [];
    for (const [key, a] of Array.from(lastAssignmentPerKey().entries())) {
      const declared = promptRegistry[key].declaredVars;
      const undeclared = a.tokens.filter((t) => !declared.includes(t));
      if (undeclared.length) {
        offenders.push(
          `${a.file} sets ${key} with undeclared token(s) {{${undeclared.join("}}, {{")}}} — ` +
            `interpolate() throws on these at generation time. declaredVars: [${declared.join(", ")}]`,
        );
      }
    }
    expect(offenders).toEqual([]);
  });

  it("every key's latest wholesale assignment actually uses every token it declares", () => {
    // The 07-29 overwrite also silently DROPPED {{guest_identity}} and
    // {{campaign_context}}, quietly reverting two prompt-quality fixes. A declared-but-
    // absent token isn't fatal at runtime, so only an assertion catches it.
    const offenders: string[] = [];
    for (const [key, a] of Array.from(lastAssignmentPerKey().entries())) {
      const missing = promptRegistry[key].declaredVars.filter((t) => !a.tokens.includes(t));
      if (missing.length) {
        offenders.push(`${a.file} sets ${key} but never uses declared token(s): ${missing.join(", ")}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no migration's latest wholesale assignment reintroduces {{x_handle}}", () => {
    // The specific regression, named: x_handle was removed from the guest-identifying
    // prompts on 2026-07-27 in favour of the composed {{guest_identity}} block, because a
    // bare handle rendered as "(@)" for an X-less guest and made instructions like
    // "posts about @{{x_handle}}" meaningless.
    for (const [key, a] of Array.from(lastAssignmentPerKey().entries())) {
      expect({ key, file: a.file, usesXHandle: a.tokens.includes("x_handle") }).toEqual({
        key,
        file: a.file,
        usesXHandle: false,
      });
    }
  });
});
