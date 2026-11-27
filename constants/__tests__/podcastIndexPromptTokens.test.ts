// constants/__tests__/podcastIndexPromptTokens.test.ts
import fs from "fs";
import path from "path";
import { promptRegistry, type PromptKey } from "../ai_prompt_registry";

/**
 * The podcast index prompts are seeded by INSERT, which the wholesale-SET
 * guard in aiPromptTemplateTokens.test.ts does not read. This pins each
 * seeded template to exactly its declared variables: a token the registry
 * does not declare is a PromptVarError on every call (g78).
 */
const SQL = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261028120000_podcast_index_speakers.sql"),
  "utf8",
);
const KEYS: PromptKey[] = ["episode.speakers", "speakers.resolve_tiebreak", "speakers.identify_pick"];

function tokensFor(key: string): string[] {
  const start = SQL.indexOf(`'${key}', 1, true`);
  const rest = SQL.slice(start + 1);
  const ends = KEYS.map((k) => rest.indexOf(`'${k}', 1, true`)).filter((i) => i > 0);
  const block = rest.slice(0, Math.min(rest.indexOf("ON CONFLICT"), ...ends));
  const out = new Set<string>();
  const re = /\{\{\s*(\w+)\s*\}\}/g;
  let m = re.exec(block);
  while (m) {
    out.add(m[1]);
    m = re.exec(block);
  }
  return Array.from(out).sort();
}

describe("podcast index prompt rows", () => {
  it.each(KEYS)("%s is seeded with exactly its declared variables", (key) => {
    expect(SQL.indexOf(`'${key}', 1, true`)).toBeGreaterThan(-1);
    expect(tokensFor(key)).toEqual([...promptRegistry[key].declaredVars].sort());
  });
});
