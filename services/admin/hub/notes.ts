import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { adminEntityNotes } from "@/db/schema";
import type { HubEntityRef } from "@/schemas/adminHub";
import { managedPodcastId, requireHubRole, type HubActor } from "../actor";
import type { HubNote } from "./types";

/**
 * A page's admin notes (`admin_entity_notes`). The table is append-only (a trigger raises on UPDATE
 * and DELETE), which is what makes the author line worth trusting and getting it wrong permanent:
 * the author always comes from the caller's verified identity (`actor`), never the input. There is
 * no edit or delete, deliberately: the table would refuse them.
 */

type NoteRow = Pick<typeof adminEntityNotes.$inferSelect, "id" | "body" | "authorEmail" | "createdAt">;
const toNote = (row: NoteRow): HubNote => ({ id: row.id, body: row.body, authorEmail: row.authorEmail, createdAt: row.createdAt });

/** The page's rows: IS NULL for the ref an entity kind does not name. */
const onPage = (ref: HubEntityRef) =>
  and(
    eq(adminEntityNotes.entityType, ref.kind),
    ref.podcastId ? eq(adminEntityNotes.podcastId, ref.podcastId) : isNull(adminEntityNotes.podcastId),
    ref.profileId ? eq(adminEntityNotes.profileId, ref.profileId) : isNull(adminEntityNotes.profileId),
  );

/** The page's notes, newest first (at most 200). */
export async function listHubNotes(db: Db, input: { ref: HubEntityRef; actor: HubActor }): Promise<HubNote[]> {
  await requireHubRole(db, { actor: input.actor, podcastId: managedPodcastId(input.ref) });
  const rows = await db
    .select({ id: adminEntityNotes.id, body: adminEntityNotes.body, authorEmail: adminEntityNotes.authorEmail, createdAt: adminEntityNotes.createdAt })
    .from(adminEntityNotes)
    .where(onPage(input.ref))
    .orderBy(desc(adminEntityNotes.createdAt))
    .limit(200);
  return rows.map(toNote);
}

/** Adds a note to the page, signed by the verified caller. */
export async function addHubNote(db: Db, input: { ref: HubEntityRef; body: string; actor: HubActor }): Promise<HubNote> {
  await requireHubRole(db, { actor: input.actor, podcastId: managedPodcastId(input.ref) });
  const [row] = await db
    .insert(adminEntityNotes)
    .values({
      entityType: input.ref.kind,
      podcastId: input.ref.podcastId ?? null,
      profileId: input.ref.profileId ?? null,
      body: input.body,
      authorEmail: input.actor.email,
      authorProfileId: null,
    })
    .returning({ id: adminEntityNotes.id, body: adminEntityNotes.body, authorEmail: adminEntityNotes.authorEmail, createdAt: adminEntityNotes.createdAt });
  return toNote(row);
}
