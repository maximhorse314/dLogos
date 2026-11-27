import type { SupabaseClient } from "@supabase/supabase-js";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcastNominationMetadata } from "@/db/schema";
import { AppError, reportError } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { bucketPathIfUnder } from "@/lib/share-templates/storage";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import {
  deleteCustomTemplateRow,
  findCustomTemplateRow,
  listCustomTemplateRows,
  readShareOverrides,
  saveNominationShareOverrides,
  savePodcastShareOverrides,
  saveSpeakerShareOverrides,
  setCarouselPositions,
  upsertCustomTemplateRow,
  type CustomTemplateRef,
} from "@/services/shareCards";
import { confirmUploads, mintUploads, UPLOAD_POLICIES, type ClaimedFile, type UploadSlot } from "@/services/uploads";
import { managedPodcastId, requireHubRole, type HubActor } from "../actor";
import { loadHubPledgeParts, type HubPledgeParts } from "./pledgeParts";
import type { HubUploadSlot } from "./types";

/**
 * A page's card gallery, its persisted halves: the nine upload slots, the share overrides, a
 * nomination's custom title (the page-heading override the default card draws) and a nomination's
 * pledge position (`pledge`, through the pledge engine's service-role reads). The candidate
 * FAMILIES are composed in the browser from the entity and the public endpoints, so they are not
 * here. The rows are `services/shareCards`'; the grant is checked here first.
 *
 * IT MUST NOT RETURN FEWER THAN NINE SLOTS. The grid is nine slots whatever is in them; a list that
 * skips the empty ones reads as "this page has fewer slots" and there is no way to tell the two
 * apart by looking.
 */

export interface HubCardsPayload {
  uploads: HubUploadSlot[];
  overrides: ShareOverrides;
  /** A nomination's page-heading override; null for the other kinds. */
  customTitle: string | null;
  /** A nomination's pledge position (the money families draw it); null for the other kinds. */
  pledge: HubPledgeParts | null;
}

const SLOT_COUNT = 9;

type PageTarget = { ref: HubEntityRef; actor: HubActor };

const rowRefOf = (ref: HubEntityRef): CustomTemplateRef => ({ kind: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null });

async function pageAccess(db: Db, { ref, actor }: PageTarget): Promise<CustomTemplateRef> {
  await requireHubRole(db, { actor, podcastId: managedPodcastId(ref) });
  return rowRefOf(ref);
}

export async function hubCards(db: Db, input: PageTarget): Promise<HubCardsPayload> {
  const { ref } = input;
  const rowRef = await pageAccess(db, input);
  const nomination = ref.kind === "nomination";
  const [rows, overrides, meta, pledge] = await Promise.all([
    listCustomTemplateRows(db, { ref: rowRef }),
    // Throws on a driver error rather than answering null: a null would render the override form
    // empty over a real stored block, and the next save would write that emptiness back.
    readShareOverrides(db, { ref }),
    nomination
      ? db
          .select({ customTitle: podcastNominationMetadata.customTitle })
          .from(podcastNominationMetadata)
          .where(and(eq(podcastNominationMetadata.podcastId, ref.podcastId!), eq(podcastNominationMetadata.nomineeProfileId, ref.profileId!)))
          .limit(1)
      : Promise.resolve([] as { customTitle: string | null }[]),
    nomination ? loadHubPledgeParts(db, { podcastId: ref.podcastId!, profileId: ref.profileId! }) : Promise.resolve(null),
  ]);
  const bySlot = new Map(rows.map((row) => [row.slot, row]));
  const uploads: HubUploadSlot[] = Array.from({ length: SLOT_COUNT }, (_, index) => {
    const slot = index + 1;
    const row = bySlot.get(slot);
    return { slot, imageUrl: row?.image_url ?? null, carouselPosition: row?.carousel_position ?? null };
  });
  // Absent row, absent column and a blank string are all "no title", never "".
  const customTitle = (meta[0]?.customTitle ?? "").trim() || null;
  return { uploads, overrides: overrides ?? {}, customTitle, pledge };
}

/**
 * Saves the carousel order: `slots` IN ORDER, the first becomes position 1 (also the page's default
 * OG image); anything not listed leaves the carousel. An EMPTY list is a real instruction ("take
 * everything out"), not a no-op. One transaction (`setCarouselPositions`): all of it lands or none.
 * A repeated slot is refused (`invalid_input`, reason "duplicate_slot": two positions on one row),
 * and so is a slot with no image (reason "carousel_slot_missing", `details.slot`), never skipped.
 */
export async function saveHubCarousel(db: Db, input: PageTarget & { slots: number[] }): Promise<{ slots: number[] }> {
  const rowRef = await pageAccess(db, input);
  if (new Set(input.slots).size !== input.slots.length) throw new AppError("invalid_input", { details: { reason: "duplicate_slot" } });
  return setCarouselPositions(db, { ref: rowRef, order: input.slots });
}

/** A page's share overrides, saved into its own table's `page_config` (`services/shareCards`). */
export async function saveHubShareOverrides(db: Db, input: PageTarget & { overrides: ShareOverrides }): Promise<{ share_overrides: ShareOverrides | null }> {
  const { ref, overrides } = input;
  await pageAccess(db, input);
  if (ref.kind === "podcast") return savePodcastShareOverrides(db, { podcastId: ref.podcastId!, overrides });
  if (ref.kind === "speaker") return saveSpeakerShareOverrides(db, { profileId: ref.profileId!, overrides });
  return saveNominationShareOverrides(db, { podcastId: ref.podcastId!, nomineeProfileId: ref.profileId!, overrides });
}

// ── Custom images: direct to storage (the uploads design) ──────────────────────

/**
 * A nomination page's nine custom card images, uploaded straight to Storage: `prepareHubImage`
 * signs one staged upload (the browser PUTs the bytes there), `confirmHubImage` checks what arrived
 * (size, magic bytes, Content-Type: `services/uploads`), moves it to `seo-images/hub/<day>/<uuid>.<ext>`
 * (a new name per upload, so a replaced image is never served stale from a cache) and records the
 * slot. Nomination pages only: theirs is the only og:image chain that reads a custom slot. Fails
 * closed (`uploads_unavailable`) until the private staging bucket exists (an engineer step).
 */

const HUB_IMAGE = UPLOAD_POLICIES.hubImage;
/** Object prefixes the hub minted (the old route's `share/hub/`, and the direct uploads' `hub/`). */
const OUR_PREFIXES = ["share/hub/", "hub/"];

type ImageTarget = { ref: HubEntityRef; slot: number; actor: HubActor };

async function imageAccess(db: Db, { ref, slot, actor }: ImageTarget): Promise<CustomTemplateRef> {
  if (ref.kind !== "nomination") throw new AppError("invalid_input", { details: { reason: "nomination_only" } });
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) throw new AppError("invalid_input", { details: { reason: "slot" } });
  await requireHubRole(db, { actor, podcastId: managedPodcastId(ref) });
  return rowRefOf(ref);
}

/** The uploader key a staged path carries (the admin's auth user id; "anon" for a wallet login). */
const ownerOf = (actor: HubActor) => actor.userId ?? "anon";

/** Removes a previous image the hub minted (best effort: the slot already moved on). */
async function removeOurObject(client: SupabaseClient, url: string | null | undefined) {
  const path = OUR_PREFIXES.map((prefix) => bucketPathIfUnder(url, prefix, HUB_IMAGE.bucket)).find(Boolean);
  if (!path) return;
  const { error } = await client.storage.from(HUB_IMAGE.bucket).remove([path]);
  if (error) reportError(error, { where: "hub image: remove the replaced object", path });
}

export async function prepareHubImage(db: Db, input: ImageTarget & { file: ClaimedFile }): Promise<UploadSlot> {
  await imageAccess(db, input);
  const [slot] = await mintUploads(HUB_IMAGE, { owner: ownerOf(input.actor), files: [input.file] });
  return slot;
}

export async function confirmHubImage(db: Db, input: ImageTarget & { path: string }): Promise<{ slot: number; imageUrl: string }> {
  const rowRef = await imageAccess(db, input);
  const [stored] = await confirmUploads(HUB_IMAGE, { owner: ownerOf(input.actor), paths: [input.path] });
  const previous = await findCustomTemplateRow(db, { ref: rowRef, slot: input.slot });
  await upsertCustomTemplateRow(db, { ref: rowRef, slot: input.slot, values: { image_url: stored.url, bytes: stored.bytes, created_by: input.actor.userId } });
  if (previous?.image_url && previous.image_url !== stored.url) await removeOurObject(createBackendServiceRoleClient(), previous.image_url);
  return { slot: input.slot, imageUrl: stored.url };
}

/** Clears a slot: the row, and the object when the hub minted it (older rows point at shared paths). */
export async function clearHubImage(db: Db, input: ImageTarget): Promise<{ deleted: true }> {
  const rowRef = await imageAccess(db, input);
  const row = await findCustomTemplateRow(db, { ref: rowRef, slot: input.slot });
  await removeOurObject(createBackendServiceRoleClient(), row?.image_url);
  await deleteCustomTemplateRow(db, { ref: rowRef, slot: input.slot });
  return { deleted: true };
}
