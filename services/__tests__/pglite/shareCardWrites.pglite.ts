// services/shareCards' writes against real SQL (PGlite, demo fixtures): a page's share overrides
// (only `share_overrides` touched in the one `page_config` blob; blanks clear; the nomination row
// made when missing) and its custom card slots (select-then-update-or-insert on a NULL-coalesced
// unique index; the carousel set in one transaction). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcastNominationMetadata, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import {
  deleteCustomTemplateRow,
  findCustomTemplateRow,
  listCustomTemplateRows,
  listNominationShareTemplates,
  readShareOverrides,
  saveNominationShareOverrides,
  savePodcastShareOverrides,
  setCarouselPositions,
  upsertCustomTemplateRow,
} from "@/services/shareCards";
import { IDS } from "@/mocks/demo/fixtures/ids";

const code = (e: unknown) => (isAppError(e) ? e.code : String(e));

test("a podcast's overrides: only share_overrides changes, blanks clear, nothing left removes the key", async () => {
  const db = await getDemoDb();
  await db.update(podcasts).set({ pageConfig: { hero: { variant: "wide" } } }).where(eq(podcasts.id, IDS.podcastJre));
  const saved = await savePodcastShareOverrides(db, { podcastId: IDS.podcastJre, overrides: { seoDefaultVariant: "pd", heading: "  " } as never });
  assert.deepEqual(saved, { share_overrides: { seoDefaultVariant: "pd" } });
  const [row] = await db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, IDS.podcastJre));
  assert.deepEqual(row.pageConfig, { hero: { variant: "wide" }, share_overrides: { seoDefaultVariant: "pd" } });
  assert.deepEqual(await readShareOverrides(db, { ref: { kind: "podcast", podcastId: IDS.podcastJre } }), { seoDefaultVariant: "pd" });

  assert.deepEqual(await savePodcastShareOverrides(db, { podcastId: IDS.podcastJre, overrides: { seoDefaultVariant: "" } as never }), { share_overrides: null });
  const [after] = await db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, IDS.podcastJre));
  assert.deepEqual(after.pageConfig, { hero: { variant: "wide" } });
  await assert.rejects(savePodcastShareOverrides(db, { podcastId: "00000000-0000-4000-8000-00000000dead", overrides: {} }), (e) => code(e) === "not_found");
});

test("a nomination's overrides create its metadata row when it has none", async () => {
  const db = await getDemoDb();
  const pair = and(eq(podcastNominationMetadata.podcastId, IDS.podcastAcquired), eq(podcastNominationMetadata.nomineeProfileId, IDS.profCarmack));
  await db.delete(podcastNominationMetadata).where(pair);
  assert.equal(await readShareOverrides(db, { ref: { kind: "nomination", podcastId: IDS.podcastAcquired, profileId: IDS.profCarmack } }), null);
  await saveNominationShareOverrides(db, { podcastId: IDS.podcastAcquired, nomineeProfileId: IDS.profCarmack, overrides: { seoDefaultVariant: "gh" } as never });
  const [row] = await db.select({ pageConfig: podcastNominationMetadata.pageConfig }).from(podcastNominationMetadata).where(pair);
  assert.deepEqual(row.pageConfig, { share_overrides: { seoDefaultVariant: "gh" } });
});

test("custom slots: one row per page and slot, re-upload updates in place, the carousel is all or nothing", async () => {
  const db = await getDemoDb();
  const podcastRef = { kind: "podcast" as const, podcastId: IDS.podcastJre, profileId: null };
  const one = await upsertCustomTemplateRow(db, { ref: podcastRef, slot: 1, values: { image_url: "https://cdn/1.jpg", bytes: 10, created_by: null } });
  const again = await upsertCustomTemplateRow(db, { ref: podcastRef, slot: 1, values: { image_url: "https://cdn/1b.jpg", bytes: 11 } });
  assert.equal(again.id, one.id);
  assert.equal(again.image_url, "https://cdn/1b.jpg");
  await upsertCustomTemplateRow(db, { ref: podcastRef, slot: 2, values: { image_url: "https://cdn/2.jpg", bytes: 12 } });
  assert.deepEqual((await listCustomTemplateRows(db, { ref: podcastRef })).map((r) => r.slot), [1, 2]);

  await setCarouselPositions(db, { ref: podcastRef, order: [2, 1] });
  assert.deepEqual((await listCustomTemplateRows(db, { ref: podcastRef })).map((r) => [r.slot, r.carousel_position]), [[1, 2], [2, 1]]);
  // A slot with no image refuses the whole order and leaves the saved one as it was.
  await assert.rejects(setCarouselPositions(db, { ref: podcastRef, order: [1, 5] }), (e) => isAppError(e) && e.code === "invalid_input" && e.details?.slot === 5);
  assert.deepEqual((await listCustomTemplateRows(db, { ref: podcastRef })).map((r) => r.carousel_position), [2, 1]);
  await setCarouselPositions(db, { ref: podcastRef, order: [] });
  assert.deepEqual((await listCustomTemplateRows(db, { ref: podcastRef })).map((r) => r.carousel_position), [null, null]);

  await deleteCustomTemplateRow(db, { ref: podcastRef, slot: 2 });
  assert.equal(await findCustomTemplateRow(db, { ref: podcastRef, slot: 2 }), null);
});

test("a nomination's custom share cards, by the nominee's profile id or slug, never an X handle", async () => {
  const db = await getDemoDb();
  const ref = { kind: "nomination" as const, podcastId: IDS.podcastJre, profileId: IDS.profCarmack };
  await upsertCustomTemplateRow(db, { ref, slot: 3, values: { image_url: "https://cdn/n3.jpg", bytes: 1 } });
  await setCarouselPositions(db, { ref, order: [3] });
  const [person] = await db.select({ slug: profiles.slug, xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, IDS.profCarmack));
  const want = [{ slot: 3, image_url: "https://cdn/n3.jpg", width: null, height: null, hero_order: 1 }];
  assert.deepEqual(await listNominationShareTemplates(db, { podcastId: IDS.podcastJre, nominee: IDS.profCarmack }), want);
  assert.deepEqual(await listNominationShareTemplates(db, { podcastId: IDS.podcastJre, nominee: person.slug }), want);
  assert.deepEqual(await listNominationShareTemplates(db, { podcastId: IDS.podcastJre, nominee: String(person.xHandle) }), []);
});
