/**
 * Delete every canvas-rendered nomination share card (gd / gc / gt / gr / gh)
 * under `share/guest/**` in the seo-images bucket, so the next vote on each
 * nomination re-mints it through the chokepoint with the current inputs.
 *
 * WHY THIS EXISTS (BLD-2494): the new nominate flow minted every guest default
 * card with no show artwork (initials plate) and the `ensure*` existence check
 * pinned them; the CTA label also changed. Stored cards only regenerate when the
 * signatures POST route deletes them on a vote, so cold nominations would keep
 * the broken card indefinitely. When this was written there was no server-side
 * renderer for the candidates register, so this deletes rather than redraws;
 * `resolveOgImageUrl` falls through to the next candidate until the re-mint.
 * To REDRAW in place instead, queue the entities in share_card_regen_queue and
 * run scripts/share-cards/regen-queued.ts (t202, docs/features/short-links/architecture.md).
 *
 * NEVER TOUCHES `c{N}.jpg` (admin-uploaded custom cards live in the same
 * folders), `share/hub/**`, `share/podcast/**` or `share/speaker/**`.
 *
 * Run:
 *   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/share-cards/sweep-guest-default-cards.mjs            # dry run
 *   ... --execute                                                       # delete
 *   ... --since=2026-08-19                                              # only objects updated on/after
 *   ... --limit=50                                                      # cap deletions (smoke)
 */

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const flagValue = (name) => flag(name)?.split("=")[1];
const EXECUTE = !!flag("execute");
const SINCE = flagValue("since") ? new Date(flagValue("since")) : null;
const LIMIT = flagValue("limit") ? Number(flagValue("limit")) : Infinity;
const CONCURRENCY = Number(flagValue("concurrency") ?? 8);

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_BASE || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  process.exit(1);
}
const BUCKET = "seo-images";
const CANVAS_CODES = new Set(["gd.jpg", "gc.jpg", "gt.jpg", "gr.jpg", "gh.jpg"]);
const headers = { Authorization: `Bearer ${KEY}`, apikey: KEY, "Content-Type": "application/json" };

async function list(prefix) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${URL_BASE}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) throw new Error(`list ${prefix}: ${res.status} ${await res.text()}`);
    const rows = await res.json();
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

async function mapLimit(items, limit, fn) {
  const results = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

// A folder listing returns folders as rows with `id: null`; files carry metadata.
const isFolder = (row) => row.id === null || row.id === undefined;

const t0 = Date.now();
const podcastFolders = (await list("share/guest")).filter(isFolder).map((r) => r.name);
console.log(`podcast folders under share/guest: ${podcastFolders.length}`);

const identityFolders = (
  await mapLimit(podcastFolders, CONCURRENCY, async (pod) =>
    (await list(`share/guest/${pod}`)).filter(isFolder).map((r) => `share/guest/${pod}/${r.name}`),
  )
).flat();
console.log(`nomination folders: ${identityFolders.length}`);

const files = (
  await mapLimit(identityFolders, CONCURRENCY, async (folder) =>
    (await list(folder)).filter((r) => !isFolder(r)).map((r) => ({ path: `${folder}/${r.name}`, name: r.name, updated: r.updated_at })),
  )
).flat();

const byName = {};
for (const f of files) byName[f.name] = (byName[f.name] ?? 0) + 1;
console.log(`files: ${files.length}`, byName);

let targets = files.filter((f) => CANVAS_CODES.has(f.name));
if (SINCE) targets = targets.filter((f) => f.updated && new Date(f.updated) >= SINCE);
targets = targets.slice(0, LIMIT);
const custom = files.filter((f) => /^c\d+\.jpg$/.test(f.name)).length;
console.log(`to delete: ${targets.length} canvas cards${SINCE ? ` updated since ${SINCE.toISOString().slice(0, 10)}` : ""}; leaving ${custom} custom c{N}.jpg untouched`);
console.log(`listing took ${((Date.now() - t0) / 1000).toFixed(1)}s`);

if (!EXECUTE) {
  console.log("dry run: pass --execute to delete");
  process.exit(0);
}

let deleted = 0;
for (let i = 0; i < targets.length; i += 100) {
  const batch = targets.slice(i, i + 100).map((f) => f.path);
  const res = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers, body: JSON.stringify({ prefixes: batch }) });
  if (!res.ok) throw new Error(`delete batch ${i}: ${res.status} ${await res.text()}`);
  deleted += batch.length;
  process.stdout.write(`\rdeleted ${deleted}/${targets.length}`);
}
console.log(`\ndone: deleted ${deleted} objects in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
