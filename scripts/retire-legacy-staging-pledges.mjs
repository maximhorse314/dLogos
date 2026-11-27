// Retire every pre-P0 pledge row (the send-now/later era) on the TARGET database:
// (canceled, canceled) + is_public=false, so nothing counts, names, or renders.
// Keeps --keep ids (e.g. a redrafted legacy id that is now a live pledge).
// Deliberate operator act: node scripts/retire-legacy-staging-pledges.mjs <env-file> [--keep id,id]
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
const [envFile, ...rest] = process.argv.slice(2);
const keep = new Set((rest.find(a => a.startsWith("--keep"))?.split("=")[1] ?? "").split(",").filter(Boolean));
const env = Object.fromEntries(readFileSync(envFile, "utf8").split("\n").filter(l => l.includes("=")).map(l => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const { data: rows } = await db.from("podcast_pledges").select("id,status,conditional_status").lt("created_at", "2026-08-01T00:00:00Z");
let ok = 0, fail = 0, kept = 0;
for (const r of rows ?? []) {
  if (keep.has(r.id)) { kept++; continue; }
  const { error } = await db.from("podcast_pledges").update({ status: "canceled", conditional_status: "canceled", is_public: false }).eq("id", r.id);
  if (error) { fail++; console.log("refused:", r.id.slice(0, 8), `${r.status}/${r.conditional_status}`, "->", error.message.slice(0, 90)); }
  else ok++;
}
console.log(`retired ${ok}, refused ${fail}, kept ${kept} of ${rows?.length ?? 0} legacy rows`);
