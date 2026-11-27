import { and, eq, inArray, isNull, sql, type SQL, type Subquery } from "drizzle-orm";
import { alias, type SelectedFields } from "drizzle-orm/pg-core";
import { notifications, podcastPledges, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { imageUrlOr, renderableImage } from "@/lib/images/renderable";
import { NotificationType } from "@/interfaces/notification";
import type { NotificationAssets } from "@/interfaces/notification";

/**
 * THE READ-SIDE HALF of rich notifications: a speaker avatar, a podcast artwork and a link-safe
 * nominee slug hung off each row of a page, IN THE PAGE'S OWN STATEMENT (two steps, db/bundle.ts):
 * the inner select reads each row's lookup keys from its `metadata` (`notificationAssetKeys`), the
 * outer joins the show, the pledge and the person by those keys (`withNotificationAssets`), so the
 * inbox is one statement, one round trip (docs/playbooks/services.md §4).
 *
 * DECORATIVE ASSETS ONLY. `metadata` holds the snapshot of the facts (the amount, the names); a
 * joined value would re-state them as they are now. Pictures and a URL segment can drift without
 * lying about the past, so nothing here ever reaches the sentence.
 *
 * The pledge ids come from rows already scoped to the recipient, so the `podcast_pledges` join
 * (service-role territory) only reaches pledges this fan was notified about. A key that is not a
 * well-formed id matches nothing (the row goes out without that asset: initials, a placeholder
 * letter), never a failed page.
 */

const NOMINATION_TYPES = [NotificationType.NOMINATION_SIGNED, NotificationType.NOMINATION_MILESTONE] as string[];

const PLEDGE_TYPES = [
  NotificationType.PLEDGE_AFFIRMED,
  NotificationType.PLEDGE_REVOKED,
  NotificationType.PLEDGE_RENEWED,
  NotificationType.PLEDGE_CHARGED,
  NotificationType.PLEDGE_CHARGE_FAILED,
  NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
  NotificationType.PLEDGING_CLOSED,
] as string[];

/** A metadata key's string value, trimmed; null for a missing, non-string, empty, "null" or "undefined" one. */
function metaText(key: string): SQL<string | null> {
  const value = sql`btrim(${notifications.metadata} ->> ${sql.raw(`'${key}'`)})`;
  return sql<string | null>`case when jsonb_typeof(${notifications.metadata} -> ${sql.raw(`'${key}'`)}) = 'string' and ${value} not in ('', 'null', 'undefined') then ${value} end`;
}

/** The value as a uuid, or null when it is not one (a malformed key matches nothing). */
const asUuid = (value: SQL<string | null>) => sql`case when ${value} ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (${value})::uuid end`;

const inTypes = (types: string[]) => inArray(notifications.type, types);

/**
 * Each row's lookup keys, as columns of the page's inner select. The person is the metadata's
 * `nominee_profile_id` when there is one (the boost producer writes it: no second hop); else a
 * pledge row's nominee; else, for older nomination rows that carry only the handle, the profile with
 * that handle (metadata has it without its `@`; profiles store the canonical `@lowercase`).
 */
export function notificationAssetKeys() {
  const direct = metaText("nominee_profile_id");
  const handle = sql`lower(regexp_replace(${metaText("x_handle")}, '^@+', ''))`;
  return {
    podcastKey: asUuid(metaText("podcast_id")).as("asset_podcast_key"),
    nomineeKey: asUuid(direct).as("asset_nominee_key"),
    pledgeKey: sql`case when ${direct} is null and ${inTypes(PLEDGE_TYPES)} then ${asUuid(metaText("pledge_id"))} end`.as("asset_pledge_key"),
    handleKey: sql<string | null>`case when ${direct} is null and ${inTypes(NOMINATION_TYPES)} and ${handle} <> '' then '@' || ${handle} end`.as("asset_handle_key"),
  };
}

const pledge = alias(podcastPledges, "asset_pledge");
const byId = alias(profiles, "asset_person");
const byHandle = alias(profiles, "asset_person_by_handle");

/**
 * The outer select over a page subquery that carries `notificationAssetKeys`: the page's own columns
 * (`columns(page)`) and the asset facts, by left joins on primary keys and the unique handle (no row
 * is repeated). Map with `toNotificationAssets`.
 */
/** A page subquery that carries `notificationAssetKeys`. */
export type PageWithAssetKeys = Subquery & Record<"podcastKey" | "nomineeKey" | "pledgeKey" | "handleKey", SQL.Aliased>;

export function withNotificationAssets<C extends SelectedFields>(db: Db, page: PageWithAssetKeys, columns: C) {
  return db
    .select({
      ...columns,
      assetPodcastFound: sql<boolean>`${podcasts.id} is not null`.as("asset_podcast_found"),
      assetPodcastImage: sql<string | null>`${podcasts.imageUrl}`.as("asset_podcast_image"),
      assetPersonSlug: sql<string | null>`case when ${byId.id} is not null then ${byId.slug} else ${byHandle.slug} end`.as("asset_person_slug"),
      assetPersonImage: sql<string | null>`case when ${byId.id} is not null then ${byId.imageUrl} else ${byHandle.imageUrl} end`.as("asset_person_image"),
    })
    .from(page)
    .leftJoin(podcasts, eq(podcasts.id, page.podcastKey))
    .leftJoin(pledge, eq(pledge.id, page.pledgeKey))
    .leftJoin(byId, eq(byId.id, sql`coalesce(${page.nomineeKey}, ${pledge.nomineeProfileId})`))
    .leftJoin(byHandle, and(isNull(page.nomineeKey), eq(byHandle.xHandle, page.handleKey)));
}

/** A row's assets, or null when nothing resolved ("looked and found nothing" renders like "never looked": initials). */
export function toNotificationAssets(raw: { assetPodcastFound: unknown; assetPodcastImage: unknown; assetPersonSlug: unknown; assetPersonImage: unknown }): NotificationAssets | null {
  const artwork = raw.assetPodcastImage as string | null;
  const assets: NotificationAssets = {
    // A person's chain: an old proxied URL unwrapped, a bare filename resolved to the avatars bucket, X `_normal` upgraded.
    nominee_image: renderableImage((raw.assetPersonImage as string | null) ?? null, "person"),
    // Show artwork is always a full CDN URL: no avatar-bucket resolution.
    podcast_image: raw.assetPodcastFound && artwork ? imageUrlOr(artwork, "") || null : null,
    nominee_slug: (raw.assetPersonSlug as string | null) ?? null,
  };
  return assets.nominee_image || assets.podcast_image || assets.nominee_slug ? assets : null;
}
