import { readFileSync } from "fs";
import { join } from "path";

/**
 * The migration that moves nomination.catalysts to Gemini must set the web_search
 * tool itself. The research job only runs its grounded search call when the row
 * carries that tool, and the migration's own DO-block refuses to finish without it.
 *
 * WHAT WENT WRONG (2026-09-28): the migration set provider and model only, assuming
 * the row still had the tool it was seeded with. Staging's row had been edited in the
 * admin prompt editor to DeepSeek with no tools, so the assertion fired and the
 * staging deploy failed. Rows are edited in place by admins, so a migration cannot
 * rely on any column it does not set.
 */
const MIGRATION = join(
  __dirname,
  "../../supabase/migrations/20260928120100_catalysts_prompt_gemini.sql",
);

describe("20260928140000_catalysts_prompt_more_candidates", () => {
  const sql = readFileSync(
    join(__dirname, "../../supabase/migrations/20260928140000_catalysts_prompt_more_candidates.sql"),
    "utf8",
  );

  it("edits only the count phrase with replace(), never the whole template", () => {
    expect(sql).toMatch(/replace\(\s*user_prompt,\s*'pick up to 10 Key Catalysts',\s*'pick 6 to 10 Key Catalysts/);
    expect(sql).not.toMatch(/SET\s+user_prompt\s*=\s*E?'/i);
  });

  it("does not fail the deploy when an admin has changed the text", () => {
    expect(sql).not.toMatch(/RAISE\s+EXCEPTION/i);
    expect(sql).toMatch(/RAISE\s+NOTICE/i);
  });
});

describe("20260928120100_catalysts_prompt_gemini", () => {
  const sql = readFileSync(MIGRATION, "utf8").replace(/^\s*--.*$/gm, "");
  const statements = sql.split(";").map((s) => s.replace(/\s+/g, " ").trim());

  it("sets the web_search tool in the same update that moves the row to Gemini", () => {
    const providerUpdate = statements.find(
      (s) => /^UPDATE public\.ai_prompts SET/i.test(s) && /provider = 'google'/.test(s),
    );
    expect(providerUpdate).toBeDefined();
    expect(providerUpdate).toMatch(/tools = '\[\{"type": "web_search"\}\]'::jsonb/);
    expect(providerUpdate).toMatch(/key = 'nomination\.catalysts'/);
  });
});
