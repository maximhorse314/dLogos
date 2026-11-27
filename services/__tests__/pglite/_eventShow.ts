// The event pages' show on the demo database (`constants/podcastEvents.ts`; the demo fixtures hold the show at
// its first slug, `mocks/demo/fixtures/events.ts`): a manager, and responses to both events at distinct times, a
// widget one and a no-question one among them. Shared by `eventBundles`, `eventWaves` and `eventReveal`.
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcastFormResponses, podcastManagers, podcasts } from "@/db/schema";
import { PODCAST_EVENTS } from "@/constants/podcastEvents";

export const [PANEL, DEBATE] = PODCAST_EVENTS;
export const EVENT_SLUG = PANEL.podcastSlugs[0];
export const MANAGER_EMAIL = "host@show.fm";
export const STAFF_EMAIL = "ops@dlogos.xyz";

/** The show's id, seeding its manager and responses once per database (the show too, if the fixtures lack it). */
export async function seedEventShow(db: Db): Promise<string> {
  const [existing] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, EVENT_SLUG));
  const id = existing?.id ?? (await db.insert(podcasts).values({ name: "The Beyond Tomorrow Podcast", slug: EVENT_SLUG }).returning({ id: podcasts.id }))[0].id;
  const [seeded] = await db
    .select({ id: podcastManagers.id })
    .from(podcastManagers)
    .where(and(eq(podcastManagers.podcastId, id), eq(podcastManagers.email, MANAGER_EMAIL)));
  if (seeded) return id;
  await db.insert(podcastManagers).values({ podcastId: id, email: MANAGER_EMAIL, addedByEmail: STAFF_EMAIL });
  const row = (i: number, formKey: string, over: Partial<typeof podcastFormResponses.$inferInsert> = {}) => ({
    podcastId: id,
    formKey,
    name: `Person ${i}`,
    email: `person${i}@example.com`,
    occupation: i % 2 ? "Founder" : null,
    involvement: i % 3 ? ["sponsor"] : [],
    question: `Question ${i}?`,
    questionFor: null,
    source: "page",
    context: i % 4 ? null : "More context",
    createdAt: `2026-10-0${1 + (i % 8)} 1${i % 10}:00:00.${String(i).padStart(3, "0")}+00`,
    ...over,
  });
  await db.insert(podcastFormResponses).values([
    ...Array.from({ length: 12 }, (_, i) => row(i, PANEL.formKey)),
    row(20, PANEL.formKey, { source: "widget" }),
    row(21, PANEL.formKey, { question: null }),
    ...Array.from({ length: 3 }, (_, i) => row(30 + i, DEBATE.formKey)),
  ]);
  return id;
}
