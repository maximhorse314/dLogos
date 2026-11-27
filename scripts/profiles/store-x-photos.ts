/**
 * One-off backfill: copies every still-working X profile photo saved in
 * `profiles.image_url` and `nomination_catalysts.image_url` into our bucket and
 * points the row at the copy. constants/xPhoto.ts has the why: X deletes the old
 * file whenever a person changes their photo, so a saved X link is a photo we are
 * going to lose.
 *
 * Links X has already deleted are left exactly as they are and counted. They need
 * a fresh photo from a source that knows the person's current one; this script
 * does not guess.
 *
 *   npx tsx scripts/profiles/store-x-photos.ts           # dry run: counts, no writes
 *   npx tsx scripts/profiles/store-x-photos.ts --apply   # copy the photos, update the rows
 *
 * Targets whatever NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY point at.
 * Exported variables win over .env.local (which is staging), and the host is
 * printed before anything runs.
 *
 * Safe to re-run: a copy is keyed on X's photo id, so a second run overwrites the
 * same object; and a row is only updated while it still holds the link that was
 * copied, so a photo someone changed mid-run is left alone.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

type Table = "profiles" | "nomination_catalysts";
type Row = { id: string; image_url: string };
type Tally = { rows: number; stored: number; dead: number; changed: number; failed: number };

const APPLY = process.argv.includes("--apply");
const PAGE = 500;
const CONCURRENCY = 12;
const X_PHOTO_PREFIX = "https://pbs.twimg.com/profile_images/";

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

async function isLive(url: string, sources: (u: string) => string[]): Promise<boolean> {
  for (const src of sources(url)) {
    try {
      const resp = await fetch(src, {
        method: "HEAD",
        headers: { "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)" },
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) return true;
    } catch {
      // try the next rendition
    }
  }
  return false;
}

async function main() {
  // Imported after loadEnvConfig so the service-role client sees the loaded env.
  const { createBackendServiceRoleClient } = await import("@/services/backendAuthService");
  const { storeXPhoto } = await import("@/services/profilePhotoService");
  const { parseXPhotoUrl, xPhotoSourceUrls } = await import("@/constants/xPhoto");

  const sb = createBackendServiceRoleClient();
  const host = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^https?:\/\//, "");
  console.log(`target database: ${host}`);
  console.log(`mode           : ${APPLY ? "APPLY (copies photos, updates rows)" : "DRY RUN (no writes)"}\n`);

  for (const table of ["profiles", "nomination_catalysts"] as Table[]) {
    const tally: Tally = { rows: 0, stored: 0, dead: 0, changed: 0, failed: 0 };
    const deadExamples: string[] = [];
    let lastId: string | null = null;

    for (;;) {
      let query = sb
        .from(table)
        .select("id, image_url")
        .like("image_url", `${X_PHOTO_PREFIX}%`)
        .order("id", { ascending: true })
        .limit(PAGE);
      if (lastId) query = query.gt("id", lastId);
      const { data, error } = await query;
      if (error) throw new Error(`${table}: ${error.message}`);
      const rows = (data ?? []) as Row[];
      if (rows.length === 0) break;
      lastId = rows[rows.length - 1].id;

      await mapPool(rows, CONCURRENCY, async (row) => {
        if (!parseXPhotoUrl(row.image_url)) return;
        tally.rows++;

        if (!APPLY) {
          if (await isLive(row.image_url, xPhotoSourceUrls)) tally.stored++;
          else {
            tally.dead++;
            if (deadExamples.length < 5) deadExamples.push(`${row.id} ${row.image_url}`);
          }
          return;
        }

        const stored = await storeXPhoto(row.image_url, sb);
        if (!stored || stored === row.image_url) {
          tally.dead++;
          if (deadExamples.length < 5) deadExamples.push(`${row.id} ${row.image_url}`);
          return;
        }
        const { data: updated, error: updateError } = await sb
          .from(table)
          .update({ image_url: stored })
          .eq("id", row.id)
          .eq("image_url", row.image_url)
          .select("id");
        if (updateError) {
          tally.failed++;
          console.error(`${table} ${row.id}: ${updateError.message}`);
        } else if (!updated?.length) tally.changed++;
        else tally.stored++;
      });

      console.log(`${table}: ${tally.rows} checked so far`);
    }

    const storedLabel = APPLY ? "stored + updated" : "live, would store";
    console.log(`\n${table}`);
    console.log(`  X photo links      : ${tally.rows}`);
    console.log(`  ${storedLabel.padEnd(19)}: ${tally.stored}`);
    console.log(`  dead on X (left)   : ${tally.dead}`);
    if (APPLY) {
      console.log(`  changed mid-run    : ${tally.changed}`);
      console.log(`  update failed      : ${tally.failed}`);
    }
    for (const line of deadExamples) console.log(`    e.g. ${line}`);
    console.log("");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
