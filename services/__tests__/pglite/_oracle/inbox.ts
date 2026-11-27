// FROZEN ORACLE (2026-10-21, base c8695cf4c): the pre-refactor inbox read (`services/notifications` inbox.ts + enrich.ts),
// kept only so the parity test (viewerPages.pglite.ts) proves the one-statement inbox returns the same bytes. Never import it from app code.
import { and, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import { notifications, podcastPledges, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { reportError } from "@/lib/errors";
import { imageUrlOr, renderableImage } from "@/lib/images/renderable";
import { NotificationType } from "@/interfaces/notification";
import type { NotificationAssets, NotificationRow } from "@/interfaces/notification";

/**
 * THE READ-SIDE HALF of rich notifications: one batched pass that hangs a speaker avatar, a
 * podcast artwork and a link-safe nominee slug off a page of rows.
 *
 * DECORATIVE ASSETS ONLY. `metadata` holds the snapshot of the facts (the amount, the names); a
 * joined value would re-state them as they are now. Pictures and a URL segment can drift without
 * lying about the past, so nothing here ever reaches the sentence.
 *
 * The pledge ids come from rows already scoped to the recipient, so the `podcast_pledges` read
 * (service-role territory) only reaches pledges this fan was notified about.
 *
 * BEST-EFFORT: a failed lookup is reported and the rows go out without its assets (initials, a
 * placeholder letter), never an empty inbox. At most four statements per page, each skipped when
 * its key set is empty.
 */

/** A page is at most 100 rows; the cap only bounds a malformed page. */
const MAX_KEYS = 500;

const NOMINATION_TYPES = new Set<string>([NotificationType.NOMINATION_SIGNED, NotificationType.NOMINATION_MILESTONE]);

const PLEDGE_TYPES = new Set<string>([
  NotificationType.PLEDGE_AFFIRMED,
  NotificationType.PLEDGE_REVOKED,
  NotificationType.PLEDGE_RENEWED,
  NotificationType.PLEDGE_CHARGED,
  NotificationType.PLEDGE_CHARGE_FAILED,
  NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
  NotificationType.PLEDGING_CLOSED,
]);

function metaOf(row: NotificationRow): Record<string, unknown> {
  const meta = row.metadata;
  return meta && typeof meta === "object" ? (meta as Record<string, unknown>) : {};
}

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return null;
  return trimmed;
}

/** Metadata carries the handle without its `@`; profiles store the canonical `@lowercase`. */
function canonicalHandle(handle: string | null): string | null {
  if (!handle) return null;
  const bare = handle.replace(/^@+/, "").toLowerCase();
  return bare ? `@${bare}` : null;
}

interface ProfileRow {
  id: string;
  slug: string | null;
  imageUrl: string | null;
  xHandle: string | null;
}

async function bestEffort<T>(label: string, read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read();
  } catch (error) {
    reportError(error, { where: `notifications.enrich.${label}` });
    return [];
  }
}

const profileColumns = { id: profiles.id, slug: profiles.slug, imageUrl: profiles.imageUrl, xHandle: profiles.xHandle };

/** Attaches `assets` to every row that can have them; a new array, the input untouched. */
async function enrichNotifications(db: Db, rows: NotificationRow[]): Promise<NotificationRow[]> {
  if (rows.length === 0) return rows;

  const podcastIds = new Set<string>();
  const pledgeIds = new Set<string>();
  const profileIds = new Set<string>();
  const handles = new Set<string>();

  for (const row of rows) {
    const meta = metaOf(row);
    const podcastId = str(meta.podcast_id);
    if (podcastId) podcastIds.add(podcastId);
    if (PLEDGE_TYPES.has(row.type)) {
      const pledgeId = str(meta.pledge_id);
      if (pledgeId) pledgeIds.add(pledgeId);
    }
    // The boost producer writes the nominee identity into the metadata: no second hop.
    const nomineeProfileId = str(meta.nominee_profile_id);
    if (nomineeProfileId) profileIds.add(nomineeProfileId);
    // Legacy fallback, known to miss an X-less nominee: older nomination rows and milestones carry only the handle.
    if (NOMINATION_TYPES.has(row.type) && !nomineeProfileId) {
      const handle = canonicalHandle(str(meta.x_handle));
      if (handle) handles.add(handle);
    }
  }

  const podcastKeys = Array.from(podcastIds).slice(0, MAX_KEYS);
  const pledgeKeys = Array.from(pledgeIds).slice(0, MAX_KEYS);
  const handleKeys = Array.from(handles).slice(0, MAX_KEYS);

  const [podcastRows, pledgeRows, handleProfiles] = await Promise.all([
    podcastKeys.length
      ? bestEffort("podcasts", () => db.select({ id: podcasts.id, imageUrl: podcasts.imageUrl }).from(podcasts).where(inArray(podcasts.id, podcastKeys)))
      : [],
    pledgeKeys.length
      ? bestEffort("pledges", () =>
          db.select({ id: podcastPledges.id, nomineeProfileId: podcastPledges.nomineeProfileId }).from(podcastPledges).where(inArray(podcastPledges.id, pledgeKeys)),
        )
      : [],
    handleKeys.length ? bestEffort<ProfileRow>("profiles by handle", () => db.select(profileColumns).from(profiles).where(inArray(profiles.xHandle, handleKeys))) : [],
  ]);

  const pledgeById = new Map(pledgeRows.map((p) => [p.id, p]));
  for (const pledge of pledgeRows) if (pledge.nomineeProfileId) profileIds.add(pledge.nomineeProfileId);

  const profileKeys = Array.from(profileIds).slice(0, MAX_KEYS);
  const idProfiles = profileKeys.length ? await bestEffort<ProfileRow>("profiles by id", () => db.select(profileColumns).from(profiles).where(inArray(profiles.id, profileKeys))) : [];

  // Show artwork is always a full CDN URL: no avatar-bucket resolution.
  const artworkById = new Map(podcastRows.map((p) => [p.id, p.imageUrl ? imageUrlOr(p.imageUrl, "") || null : null]));
  const profileById = new Map(idProfiles.map((p) => [p.id, p]));
  const profileByHandle = new Map(
    handleProfiles.map((p) => [canonicalHandle(p.xHandle), p] as const).filter((pair): pair is readonly [string, ProfileRow] => pair[0] !== null),
  );

  return rows.map((row) => {
    const meta = metaOf(row);
    const podcastId = str(meta.podcast_id);

    let profile: ProfileRow | null = null;
    const directProfileId = str(meta.nominee_profile_id);
    if (directProfileId) {
      profile = profileById.get(directProfileId) ?? null;
    } else if (PLEDGE_TYPES.has(row.type)) {
      const pledgeId = str(meta.pledge_id);
      const pledgeNomineeId = pledgeId ? pledgeById.get(pledgeId)?.nomineeProfileId : null;
      profile = pledgeNomineeId ? (profileById.get(pledgeNomineeId) ?? null) : null;
    } else if (NOMINATION_TYPES.has(row.type)) {
      const handle = canonicalHandle(str(meta.x_handle));
      profile = handle ? (profileByHandle.get(handle) ?? null) : null;
    }

    const assets: NotificationAssets = {
      // A person's chain: an old proxied URL unwrapped, a bare filename resolved to the avatars bucket, X `_normal` upgraded.
      nominee_image: renderableImage(profile?.imageUrl ?? null, "person"),
      podcast_image: podcastId ? (artworkById.get(podcastId) ?? null) : null,
      nominee_slug: profile?.slug ?? null,
    };
    // Nothing resolved: no `assets` key ("looked and found nothing" renders like "never looked": initials).
    const hasAny = Boolean(assets.nominee_image || assets.podcast_image || assets.nominee_slug);
    return hasAny ? { ...row, assets } : row;
  });
}

export const DEFAULT_INBOX_LIMIT = 50;
export const MAX_INBOX_LIMIT = 100;

export interface InboxPage {
  notifications: NotificationRow[];
  /** Counted on the first page only (no cursor); `null` on later pages. */
  unread_count: number | null;
  next_cursor: string | null;
}

export interface InboxQuery {
  profileId: string;
  limit?: number;
  /** Exclusive `created_at` keyset cursor from the previous page. */
  cursor?: string | null;
  unreadOnly?: boolean;
}

/** `to` is this profile's Supabase user: one subselect, never a second round trip. */
const recipient = (profileId: string): SQL => eq(notifications.to, sql`(select ${profiles.supabaseUserId} from ${profiles} where ${profiles.id} = ${profileId})`);

const unread = eq(notifications.read, false);

/** The fan's unread count (the bell). */
export async function countUnread(db: Db, input: { profileId: string }): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(recipient(input.profileId), unread));
  return Number(row?.n ?? 0);
}

/** One page, newest first, with the unread count on the first page and decorative assets attached. */
export async function listInbox(db: Db, query: InboxQuery): Promise<InboxPage> {
  const limit = Math.min(query.limit && query.limit > 0 ? Math.floor(query.limit) : DEFAULT_INBOX_LIMIT, MAX_INBOX_LIMIT);
  const cursor = query.cursor || null;
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      severity: notifications.severity,
      message: notifications.message,
      metadata: notifications.metadata,
      read: notifications.read,
      read_at: notifications.readAt,
      created_at: notifications.createdAt,
    })
    .from(notifications)
    .where(and(recipient(query.profileId), cursor ? lt(notifications.createdAt, cursor) : undefined, query.unreadOnly ? unread : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(limit + 1); // one extra row says whether there is a next page

  const all = rows.map((r) => ({ ...r, read: !!r.read })) as unknown as NotificationRow[];
  const hasMore = all.length > limit;
  const page = hasMore ? all.slice(0, limit) : all;
  const [enriched, unreadCount] = await Promise.all([enrichNotifications(db, page), cursor ? null : countUnread(db, { profileId: query.profileId })]);
  return { notifications: enriched, unread_count: unreadCount, next_cursor: hasMore ? page[page.length - 1].created_at : null };
}

