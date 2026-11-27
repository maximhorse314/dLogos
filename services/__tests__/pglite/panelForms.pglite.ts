// A podcast event's question form against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcastFormResponses, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { PODCAST_EVENTS } from "@/constants/podcastEvents";
import { PanelFormSubmissionSchema } from "@/schemas/podcastFormResponse";
import { addManager, canViewPanelResponses, listPanelResponses, savePanelResponse } from "@/services/podcasts";

const [PANEL, DEBATE] = PODCAST_EVENTS;
const code = (c: string) => (e: unknown) => isAppError(e) && e.code === c;
const form = (over: Record<string, unknown> = {}) =>
  PanelFormSubmissionSchema.parse({
    formKey: PANEL.formKey,
    name: " Ada Lovelace ",
    email: " Ada@Example.COM ",
    occupation: "Founder",
    involvement: ["sponsor", "guest", "sponsor"],
    question: "Will machines ever be conscious?",
    questionFor: "Joscha Bach",
    source: "page",
    ...over,
  });

async function show() {
  const db = await getDemoDb();
  const slug = PANEL.podcastSlugs[0];
  const [existing] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, slug));
  const id = existing?.id ?? (await db.insert(podcasts).values({ name: "Beyond Tomorrow", slug }).returning({ id: podcasts.id }))[0].id;
  return { db, id, slug };
}

test("save: a cleaned row on the event's own show, found by its slug, the profile linked; a gone profile is dropped, never the row", async () => {
  const { db, id, slug } = await show();
  const [fan] = await db.select({ id: profiles.id }).from(profiles).limit(1);
  const saved = await savePanelResponse(db, { podcastSlug: slug, form: form({ context: "  We sponsor science shows.  " }), profileId: fan.id });
  assert.equal(saved.event.formKey, PANEL.formKey);
  assert.equal(saved.asked, true);
  assert.equal(saved.podcastId, id);
  const [row] = await db.select().from(podcastFormResponses).where(eq(podcastFormResponses.id, saved.id));
  assert.equal(row.name, "Ada Lovelace");
  assert.equal(row.email, "ada@example.com");
  assert.deepEqual(row.involvement, ["sponsor", "guest"]);
  assert.equal(row.questionFor, "Joscha Bach");
  assert.equal(row.context, "We sponsor science shows.");
  assert.equal(row.profileId, fan.id);

  const orphan = await savePanelResponse(db, { podcastSlug: slug, form: form({ question: "" }), profileId: "00000000-0000-4000-8000-00000000dead" });
  const [kept] = await db.select().from(podcastFormResponses).where(eq(podcastFormResponses.id, orphan.id));
  assert.equal(kept.profileId, null);
  assert.equal(kept.questionFor, null, "no question, no target");
  assert.equal(orphan.asked, false);
});

test("save refuses another show, a show not in the database, an unknown form, a bad target and the honeypot", async () => {
  const { db, slug } = await show();
  const [other] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, "no-such-show-for-events")).limit(1);
  if (!other) await db.insert(podcasts).values({ name: "Other", slug: "no-such-show-for-events" });
  await assert.rejects(savePanelResponse(db, { podcastSlug: "no-such-show-for-events", form: form(), profileId: null }), code("not_found"));
  // The event's other slug names it, but this database has no show there.
  const missing = PANEL.podcastSlugs.find((s) => s !== slug);
  if (missing) await assert.rejects(savePanelResponse(db, { podcastSlug: missing, form: form(), profileId: null }), code("not_found"));
  await assert.rejects(savePanelResponse(db, { podcastSlug: slug, form: form({ formKey: "no-such-event" }), profileId: null }), code("not_found"));
  await assert.rejects(savePanelResponse(db, { podcastSlug: slug, form: form({ formKey: DEBATE.formKey, questionFor: "Joscha Bach" }), profileId: null }), code("invalid_input"));
  await assert.rejects(savePanelResponse(db, { podcastSlug: slug, form: { ...form(), website: "bot" }, profileId: null }), code("invalid_input"));
});

test("the list: a dLogos admin or this show's manager, newest first; anyone else is forbidden", async () => {
  const { db, id, slug } = await show();
  await savePanelResponse(db, { podcastSlug: slug, form: form({ name: "First" }), profileId: null });
  await new Promise((r) => setTimeout(r, 5));
  await savePanelResponse(db, { podcastSlug: slug, form: form({ name: "Second" }), profileId: null });

  assert.equal(await canViewPanelResponses(db, { email: "ops@dlogos.xyz", podcastId: id }), true);
  assert.equal(await canViewPanelResponses(db, { email: "host@show.fm", podcastId: id }), false);
  assert.equal(await canViewPanelResponses(db, { email: null, podcastId: id }), false);
  await assert.rejects(listPanelResponses(db, { podcastId: id, formKey: PANEL.formKey, actor: { email: "host@show.fm" } }), code("forbidden"));

  await addManager(db, { podcastId: id, email: "host@show.fm", addedByEmail: "ops@dlogos.xyz" });
  const rows = await listPanelResponses(db, { podcastId: id, formKey: PANEL.formKey, actor: { email: "Host@Show.fm" } });
  const names = rows.map((r) => r.name);
  assert.ok(names.indexOf("Second") < names.indexOf("First"), "newest first");
  assert.ok(rows.every((r) => Array.isArray(r.involvement) && (r.source === "page" || r.source === "widget")));
});
