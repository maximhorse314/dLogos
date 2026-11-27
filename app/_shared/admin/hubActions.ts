"use server";

import { z } from "zod";
import type { ApiResponse, Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { reportError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import type { HubViewer, PodcastManager } from "@/services/podcasts";
import type { PodcastGate } from "@/services/podcasts/types";
import type { PublicPerson } from "@/services/profiles";
import type { NominationMetadata, NominationUpdatesPage } from "@/services/nominations";
import type { TopicWithStatsRow } from "@/services/topics";
import type { UploadSlot } from "@/services/uploads";
import {
  addHubManager,
  addHubNote,
  hubCards,
  hubOverview,
  hubRole,
  hubSeedingStatus,
  listHubManagers,
  listHubNotes,
  managedPodcastId,
  removeHubManager,
  hubTopics,
  createHubHost,
  hubPerson,
  hubPodcast,
  hubNominationMetadata,
  hubNominationUpdates,
  type HubHostProfile,
  clearHubImage,
  confirmHubImage,
  prepareHubImage,
  saveHubCarousel,
  saveHubShareOverrides,
  hubLinks,
  hubCheckAlias,
  hubCreateAlias,
  hubSetAliasDisabled,
  hubRemoveAlias,
  type HubCardsPayload,
  type HubNote,
  type HubSeedingStatus,
} from "@/services/admin";
import { getShareCardCta, saveShareCardCta } from "@/services/appConfig";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import { overLimit } from "@/app/_shared/lib/actionGuards";
import { SPIN_LANES } from "@/lib/spin/research/lanes";
import { generateSpinRound, SPIN_ROUND_MAX_LANES, type SpinRound } from "@/services/spin";
import { HubAliasSchema, HubCarouselSchema, HubEntityRefSchema, HubNoteBodySchema } from "@/schemas/adminHub";
import type { HubAliasCheck, HubLink, HubOverview } from "@/services/admin/hub/types";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";
import { HUB_MESSAGES, PageInput } from "./guard";

/**
 * THE ADMIN HUB'S PAGE ACTIONS (docs/features/admin-hub/playbook.md), over `services/admin`
 * (which composes `services/podcasts`, `services/shareCards`, `services/shareLinks`, `services/profiles`),
 * `services/appConfig` (the share-card CTA) and `services/spin`. Every action runs
 * `guard` (`auth: "hub"`: the caller's deep access token) → `callService` (the per-page grant, a
 * dLogos address or a manager of the page's podcast, is the service's) and keep their former route's
 * rate limit (`<ip>:<route path>`). The site-wide ones (the CTA, Spin) are `auth: "admin"`.
 */

const hub = (token: unknown, key: string, max: number) => ({ auth: "hub" as const, token, limit: { key, max }, messages: HUB_MESSAGES });
const READ_FAILED = (what: string) => `Could not load ${what} for this page.`;

/**
 * Who this viewer is to the page: "admin", "manager" or null. Asked by the hub's island after
 * hydration; null is the normal answer for nearly every signed-in reader, not an error.
 */
export async function hubAccessAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<{ viewer: HubViewer | null }>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/admin/hub/access", 60) });
    const reply = await callService(hubRole, { actor: admin!, podcastId: managedPodcastId(input.ref) }, (r) => (r.ok ? { data: { viewer: r.data } } : {}));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function hubSeedingAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<HubSeedingStatus>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/admin/hub/seeding", 60) });
    return ok(await callService(hubSeedingStatus, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: "Could not load what has been seeded on this page." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function hubOverviewAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<HubOverview>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/admin/hub/overview", 60) });
    return ok(await callService(hubOverview, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: "Could not load this page's numbers." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Notes ───────────────────────────────────────────────────────────────────

export async function hubNotesAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<HubNote[]>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/admin/hub/notes", 60) });
    return ok(await callService(listHubNotes, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: READ_FAILED("the notes") })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function addHubNoteAction(rawToken: unknown, rawRef: unknown, body: unknown): Promise<Envelope<HubNote>> {
  try {
    const { input, admin } = await guard(
      { ref: rawRef, note: body },
      { schema: z.object({ ref: HubEntityRefSchema, note: HubNoteBodySchema }), ...hub(rawToken, "/api/v2/admin/hub/notes", 60), messages: { ...HUB_MESSAGES, invalid_input: "A note needs some text, and no more than 4000 characters." } },
    );
    const reply = await callService(addHubNote, { ref: input.ref, body: input.note.body, actor: admin! }, (r) => (r.ok ? { message: "Note added." } : r.error.code === "forbidden" ? {} : { message: "That note did not save. Try again." }));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Managers ────────────────────────────────────────────────────────────────

const MANAGERS = "/api/v2/admin/hub/managers";
const NOT_AN_EMAIL = "That doesn't look like an email address.";
const ManagerInput = z.object({ ref: HubEntityRefSchema, email: z.string().trim().min(3).max(320) });

/** Managers are a podcast page's: a dLogos admin or an existing manager of the show may list, add and remove. */
export async function hubManagersAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<PodcastManager[]>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, MANAGERS, 30) });
    return ok(
      await callService(listHubManagers, { ref: input.ref, actor: admin! }, (r) => {
        if (r.ok || r.error.code === "forbidden") return {};
        return { message: r.error.code === "invalid_input" ? "That podcast could not be identified. Reload and try again." : "Couldn't load this podcast's managers. Try again." };
      }),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function addHubManagerAction(rawToken: unknown, rawRef: unknown, email: unknown): Promise<Envelope<PodcastManager>> {
  try {
    const { input, admin } = await guard({ ref: rawRef, email }, { schema: ManagerInput, ...hub(rawToken, MANAGERS, 30), messages: { ...HUB_MESSAGES, invalid_input: NOT_AN_EMAIL } });
    const reply = await callService(addHubManager, { ref: input.ref, email: input.email, actor: admin! }, (r) => {
      if (r.ok) return { message: `${r.data.email} can now manage this podcast.` };
      if (r.error.code === "invalid_input") return { message: NOT_AN_EMAIL };
      if (r.error.code === "already_manager") return { message: `${input.email} already manages this podcast.` };
      if (r.error.code === "not_found") return { message: "That podcast no longer exists." };
      return r.error.code === "forbidden" ? {} : { message: "Couldn't add that manager. Try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function removeHubManagerAction(rawToken: unknown, rawRef: unknown, email: unknown): Promise<Envelope<{ email: string }>> {
  try {
    const { input, admin } = await guard({ ref: rawRef, email }, { schema: ManagerInput, ...hub(rawToken, MANAGERS, 30), messages: { ...HUB_MESSAGES, invalid_input: NOT_AN_EMAIL } });
    const reply = await callService(removeHubManager, { ref: input.ref, email: input.email, actor: admin! }, (r) => {
      if (r.ok) return { message: `${r.data.email} can no longer manage this podcast.` };
      if (r.error.code === "not_a_manager") return { message: `${input.email} isn't a manager of this podcast.` };
      if (r.error.code === "invalid_input") return { message: NOT_AN_EMAIL };
      return r.error.code === "forbidden" ? {} : { message: "Couldn't remove that manager. Try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Cards ───────────────────────────────────────────────────────────────────

const CARDS_READ_FAILED = "Could not load the cards for this page.";

export async function hubCardsAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<HubCardsPayload>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/admin/hub/cards", 60) });
    return ok(await callService(hubCards, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: CARDS_READ_FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}

const CarouselInput = PageInput.extend({ slots: HubCarouselSchema.shape.slots });

/** `slots` is the carousel in order; an empty list takes everything out (one transaction: all or nothing). */
export async function saveHubCarouselAction(rawToken: unknown, rawRef: unknown, slots: unknown): Promise<Envelope<{ slots: number[] }>> {
  try {
    const { input, admin } = await guard(
      { ref: rawRef, slots },
      { schema: CarouselInput, ...hub(rawToken, "/api/v2/admin/hub/carousel", 60), messages: { ...HUB_MESSAGES, invalid_input: "That carousel order could not be read. Reload and try again." } },
    );
    return ok(
      await callService(saveHubCarousel, { ref: input.ref, slots: input.slots, actor: admin! }, (r) => {
        if (r.ok) return { message: "Carousel order saved." };
        const { reason, slot } = (r.error.details ?? {}) as { reason?: string; slot?: number };
        if (reason === "duplicate_slot") return { message: "A card can only appear once in the carousel." };
        if (reason === "carousel_slot_missing") return { message: `Slot ${slot} has no image yet.` };
        return r.error.code === "forbidden" ? {} : { message: "The carousel could not be saved. The order you had is still saved. Try again." };
      }),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}

const SAVE_FAILED = "That did not go through. Try again.";
const NOT_THIS_PAGES = "That is not one of this page's links.";

const OverridesInput = PageInput.extend({ overrides: ShareOverridesSchema });

/**
 * Saves the page's share overrides (`services/admin` `saveHubShareOverrides` over `services/shareCards`),
 * then redraws its stored images on the server (after the response, overwriting in place; never fails
 * the save): they state these overrides.
 */
export async function saveHubShareOverridesAction(rawToken: unknown, rawRef: unknown, overrides: unknown): Promise<Envelope<{ share_overrides: ShareOverrides | null }>> {
  try {
    const { input, admin } = await guard(
      { ref: rawRef, overrides },
      {
        schema: OverridesInput,
        ...hub(rawToken, "/api/v2/admin/hub/share-overrides", 30),
        messages: { ...HUB_MESSAGES, invalid_input: "Those share settings could not be read. Check the image links and try again." },
      },
    );
    const ref = input.ref;
    return ok(
      await callService(saveHubShareOverrides, { ref, overrides: input.overrides as ShareOverrides, actor: admin! }, async (r) => {
        if (!r.ok) return r.error.code === "forbidden" ? {} : { message: SAVE_FAILED };
        // Loaded here, not at the top: the hub's client tests import this module, and `draws` loads next/server.
        const { redrawStoredShareImages } = await import("@/app/_shared/share/draws");
        redrawStoredShareImages(ref);
        return { message: "Share images saved for this page. Its cards redraw with the change." };
      }),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Links ───────────────────────────────────────────────────────────────────

const LINKS = "/api/v2/admin/hub/links";
const AliasInput = PageInput.extend({ alias: HubAliasSchema });
const ALIAS_FORMAT = "A link is 3 to 60 characters, lowercase letters, numbers and single hyphens.";

export async function hubLinksAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<HubLink[]>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, LINKS, 60) });
    return ok(await callService(hubLinks, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: "Could not load the links for this page." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Advisory: the insert's UNIQUE index decides, so "free" is a prediction, not a reservation. */
export async function checkHubAliasAction(rawToken: unknown, rawRef: unknown, alias: unknown): Promise<Envelope<HubAliasCheck>> {
  try {
    const { input, admin } = await guard({ ref: rawRef, alias: typeof alias === "string" ? alias : "" }, { schema: PageInput.extend({ alias: z.string().max(200) }), ...hub(rawToken, LINKS, 60) });
    return ok(await callService(hubCheckAlias, { ref: input.ref, alias: input.alias, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: "Could not check that link. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function createHubAliasAction(rawToken: unknown, rawRef: unknown, alias: unknown): Promise<Envelope<HubLink>> {
  try {
    const { input, admin } = await guard({ ref: rawRef, alias }, { schema: AliasInput, ...hub(rawToken, LINKS, 60), messages: { ...HUB_MESSAGES, invalid_input: ALIAS_FORMAT } });
    return ok(
      await callService(hubCreateAlias, { ref: input.ref, alias: input.alias, actor: admin! }, (r) =>
        r.ok
          ? { message: "Link created." }
          : r.error.code === "forbidden"
            ? {}
            : { message: r.error.code === "alias_taken" ? "That link is taken." : r.error.code === "not_found" ? "That page could not be identified. Reload and try again." : "That link did not save. Try again." },
      ),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function setHubAliasDisabledAction(rawToken: unknown, rawRef: unknown, alias: unknown, disabled: unknown): Promise<Envelope<HubLink>> {
  try {
    const { input, admin } = await guard(
      { ref: rawRef, alias, disabled },
      { schema: AliasInput.extend({ disabled: z.boolean() }), ...hub(rawToken, LINKS, 60), messages: { ...HUB_MESSAGES, invalid_input: NOT_THIS_PAGES } },
    );
    return ok(
      await callService(hubSetAliasDisabled, { ref: input.ref, alias: input.alias, disabled: input.disabled, actor: admin! }, (r) =>
        r.ok
          ? { message: input.disabled ? "Link turned off." : "Link turned on." }
          : r.error.code === "forbidden"
            ? {}
            : { message: r.error.code === "not_found" ? NOT_THIS_PAGES : "That link did not change. Try again." },
      ),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function removeHubAliasAction(rawToken: unknown, rawRef: unknown, alias: unknown): Promise<Envelope<{ alias: string }>> {
  try {
    const { input, admin } = await guard({ ref: rawRef, alias: alias ?? "" }, { schema: AliasInput, ...hub(rawToken, LINKS, 60), messages: { ...HUB_MESSAGES, invalid_input: NOT_THIS_PAGES } });
    return ok(
      await callService(hubRemoveAlias, { ref: input.ref, alias: input.alias, actor: admin! }, (r) =>
        r.ok ? { message: "Link removed." } : r.error.code === "forbidden" ? {} : { message: r.error.code === "not_found" ? NOT_THIS_PAGES : "That link did not come down. Try again." },
      ),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Nomination page rows ────────────────────────────────────────────────────

/**
 * A nomination page's details (why it matters, tags, sources) and its updates, for the manage and
 * seed modals' nomination sections: `services/admin` over `services/nominations` (the grant: an admin
 * or a manager of the show). Replaces their reads of the retired `.../metadata` and `.../updates` routes.
 */
export async function hubNominationMetadataAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<NominationMetadata>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/podcasts/nominations/metadata", 60) });
    return ok(await callService(hubNominationMetadata, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: READ_FAILED("the nomination's details") })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function hubNominationUpdatesAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<NominationUpdatesPage>> {
  try {
    const { input, admin } = await guard({ ref: rawRef }, { schema: PageInput, ...hub(rawToken, "/api/v2/podcasts/nominations/updates", 60) });
    return ok(await callService(hubNominationUpdates, { ref: input.ref, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: READ_FAILED("the updates") })));
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Speaker profile ─────────────────────────────────────────────────────────

/**
 * A speaker page's profile for the manage and seed modals' speaker sections (bio, categories,
 * socials, page layout): `services/admin` `hubPerson` (admins only). Replaces their read of the
 * public profile route.
 */
export async function hubPersonAction(rawToken: unknown, identifier: unknown): Promise<Envelope<PublicPerson>> {
  try {
    const { input, admin } = await guard({ identifier }, { schema: z.object({ identifier: z.string().trim().min(1).max(200) }), ...hub(rawToken, "/api/v2/profiles", 60) });
    return ok(await callService(hubPerson, { identifier: input.identifier, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: r.error.code === "not_found" ? "That profile no longer exists." : "Couldn't load this profile. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Podcast row ─────────────────────────────────────────────────────────────

/**
 * A podcast page's row for the manage and seed modals' podcast sections (description, categories,
 * socials, hosts, page layout, similar podcasts): `services/admin` `hubPodcast` (an admin or a
 * manager of the show). Replaces their read of the retired slug mode of `GET /api/v2/podcasts`.
 */
export async function hubPodcastAction(rawToken: unknown, slug: unknown): Promise<Envelope<PodcastGate>> {
  try {
    const { input, admin } = await guard({ slug }, { schema: z.object({ slug: z.string().trim().min(1).max(200) }), ...hub(rawToken, "/api/v2/podcasts", 60) });
    return ok(await callService(hubPodcast, { slug: input.slug, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: r.error.code === "not_found" ? "That podcast no longer exists." : "Couldn't load this podcast. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Podcast hosts ───────────────────────────────────────────────────────────

/**
 * A Podcast Hosts card's "Add manually": creates (or, for a known X handle, finds) the host's
 * speaker profile so the card can link it. A dLogos admin or that podcast's manager.
 */
const HostProfileInput = z.object({
  podcastId: z.string().uuid(),
  name: z.string().trim().transform((v) => v.replace(/\s+/g, " ")).pipe(z.string().min(1).max(200)),
  xHandle: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@+/, "").toLowerCase())
    .pipe(z.string().regex(/^[a-z0-9_]{0,15}$/))
    .transform((v) => v || null),
  imageUrl: z
    .string()
    .trim()
    .pipe(z.string().regex(/^$|^https:\/\/\S+$/i))
    .transform((v) => v || null),
});

/** Which field a refused host form names, in the editor's own words. */
function hostRefusal(raw: { name?: unknown; x_handle?: unknown; image_url?: unknown }): string {
  const name = typeof raw?.name === "string" ? raw.name.trim() : "";
  if (!name || name.length > 200) return "Enter the host's name.";
  const handle = typeof raw?.x_handle === "string" ? raw.x_handle.trim().replace(/^@+/, "") : "";
  if (handle && !/^[A-Za-z0-9_]{1,15}$/.test(handle)) return "That X handle isn't valid. Use letters, numbers and _ only.";
  return "The image URL must start with https://.";
}

export async function createHostProfileAction(
  rawToken: unknown,
  podcastId: unknown,
  input: { name?: unknown; x_handle?: unknown; image_url?: unknown },
): Promise<Envelope<{ created: boolean; profile: HubHostProfile }>> {
  try {
    const raw = { podcastId, name: input?.name ?? "", xHandle: input?.x_handle ?? "", imageUrl: input?.image_url ?? "" };
    const { input: host, admin } = await guard(raw, {
      schema: HostProfileInput,
      ...hub(rawToken, "/api/v2/admin/hub/host-profile", 30),
      messages: { ...HUB_MESSAGES, invalid_input: hostRefusal(input) },
    });
    const reply = await callService(createHubHost, { ...host, actor: admin! }, async (r) => {
      if (!r.ok) return r.error.code === "forbidden" ? {} : { message: "Couldn't create the speaker. Try again." };
      const { created, profile } = r.data;
      if (!created) return { message: "That speaker is already on dLogos. Linked them." };
      // Best-effort, after the response: the row is the source of truth; search drift heals on the
      // next sync. `next/server` and the search client load here, not at the top, so the hub's client
      // tests (which import this module through the hub's data source) load neither.
      const [{ after }, { getElasticsearchClient }, { indexSpeaker }, { submitEffect }] = await Promise.all([
        import("next/server"),
        import("@/services/elasticsearchClient"),
        import("@/services/elasticsearchService"),
        import("@/services/opsRunner"),
      ]);
      after(() => getElasticsearchClient().then((es) => indexSpeaker(es, profile as never)).then(() => undefined, (err) => reportError(err, { where: "host speaker index" })));
      // A handle with no X read behind it: ops-runner fills the person from X (followers, node type).
      if (profile.x_handle) after(() => submitEffect("profile.xHandleSet", { profileId: profile.id }));
      return { message: "Speaker created." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Custom images (direct to storage) ───────────────────────────────────────

const UPLOADS = "/api/v2/admin/hub/uploads/[slot]";
const Slot = z.number().int().min(1).max(9);
const UPLOADS_DOWN = "Custom images can't be uploaded until storage is set up. Ask the dLogos team.";
const imageMessages = { ...HUB_MESSAGES, invalid_input: "Custom images are for nomination pages, in slots 1 to 9." };

/** Step 1: a signed upload for one image (PNG, JPEG or WebP, up to 5 MB); the browser PUTs it there. */
export async function prepareHubImageAction(rawToken: unknown, rawRef: unknown, slot: unknown, file: unknown): Promise<Envelope<UploadSlot>> {
  try {
    const { input, admin } = await guard(
      { ref: rawRef, slot, file },
      { schema: z.object({ ref: HubEntityRefSchema, slot: Slot, file: z.object({ size: z.number().int().positive(), type: z.string().max(100) }) }), ...hub(rawToken, UPLOADS, 30), messages: imageMessages },
    );
    const reply = await callService(prepareHubImage, { ...input, actor: admin! }, (r) => {
      if (r.ok) return {};
      if (r.error.code === "uploads_unavailable") return { message: UPLOADS_DOWN };
      if (r.error.code === "payload_too_large") return { message: "That image is over the 5MB limit." };
      if (r.error.code === "unsupported_type") return { message: "That file type is not supported. Use a PNG, JPEG or WebP." };
      return {};
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Step 2: check what arrived and record the slot. */
export async function confirmHubImageAction(rawToken: unknown, rawRef: unknown, slot: unknown, path: unknown): Promise<Envelope<{ slot: number; imageUrl: string }>> {
  try {
    const { input, admin } = await guard(
      { ref: rawRef, slot, path },
      { schema: z.object({ ref: HubEntityRefSchema, slot: Slot, path: z.string().min(1).max(300) }), ...hub(rawToken, UPLOADS, 30), messages: imageMessages },
    );
    const reply = await callService(confirmHubImage, { ...input, actor: admin! }, (r) => {
      if (r.ok) return { message: "Slot uploaded." };
      if (r.error.code === "uploads_unavailable") return { message: UPLOADS_DOWN };
      if (r.error.code === "payload_too_large") return { message: "That image is over the 5MB limit." };
      if (r.error.code === "unsupported_type") return { message: "That file is not a PNG, JPEG or WebP image." };
      if (r.error.code === "upload_missing") return {};
      return r.error.code === "forbidden" ? {} : { message: "That upload did not go through. Try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function clearHubImageAction(rawToken: unknown, rawRef: unknown, slot: unknown): Promise<Envelope<{ deleted: true }>> {
  try {
    const { input, admin } = await guard({ ref: rawRef, slot }, { schema: z.object({ ref: HubEntityRefSchema, slot: Slot }), ...hub(rawToken, UPLOADS, 30), messages: imageMessages });
    return ok(await callService(clearHubImage, { ...input, actor: admin! }, (r) => (r.ok ? { message: "Slot cleared." } : r.error.code === "forbidden" ? {} : { message: "That slot could not be cleared. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Topics (Manage's Topics & Questions) ────────────────────────────────────

const TopicsInput = z.object({
  podcastId: z.string().uuid(),
  speakerProfileId: z.string().uuid().nullish(),
  speakerXHandle: z.string().max(100).nullish(),
});

/** A show's or a nomination's topics, every source, for Manage to review (the hub's grant). */
export async function hubTopicsAction(rawToken: unknown, filter: unknown): Promise<Envelope<TopicWithStatsRow[]>> {
  try {
    const { input, admin } = await guard(filter, { schema: TopicsInput, ...hub(rawToken, "/api/v2/topics", 60) });
    return ok(await callService(hubTopics, { ...input, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: "Couldn't load the topics. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── The site-wide share-card CTA (dLogos admins only) ────────────────────────

const CTA = "/api/v2/admin/share-card-cta";
const CTA_FAILED = "Couldn't save the CTA settings.";
const ctaGuard = (token: unknown) => ({ auth: "admin" as const, token, limit: { key: CTA, max: 60 }, messages: { ...HUB_MESSAGES, forbidden: "This account is not an admin. Sign in with a dLogos address." } });

export async function shareCardCtaAction(rawToken: unknown): Promise<Envelope<{ config: ShareCardCtaConfig }>> {
  try {
    await guard({}, { schema: z.object({}), ...ctaGuard(rawToken) });
    return ok(await callService(getShareCardCta, undefined, (r) => (r.ok ? { data: { config: r.data } } : { message: "Couldn't load the CTA settings." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function saveShareCardCtaAction(rawToken: unknown, config: unknown): Promise<Envelope<{ config: ShareCardCtaConfig }>> {
  try {
    const { input } = await guard({ config }, { schema: z.object({ config: z.unknown() }), ...ctaGuard(rawToken) });
    const reply = await callService(saveShareCardCta, input.config, (r) => {
      if (r.ok) return { message: "CTA settings saved." };
      if (r.error.code !== "invalid_input") return { message: CTA_FAILED };
      return { message: r.error.details?.reason === "unknown_template" ? "That template doesn't exist." : "Those CTA settings aren't valid." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

// ── Spin pairings ───────────────────────────────────────────────────────────

const SpinLanesSchema = z.array(z.enum(SPIN_LANES)).min(1).max(SPIN_ROUND_MAX_LANES);

/**
 * The hub's "Spin pairings" tool (site-wide, dLogos admins only, never a manager): one round of new Spin pairings,
 * up to three lanes researched at once (`services/spin/generate.ts`, about three minutes). The rate limit keeps the
 * retired `POST /api/v2/spin/generate` key and budget. Each lane answers its own outcome; the envelope fails only
 * when no lane could run.
 */
export async function generateSpinPairingsAction(rawToken: unknown, rawLanes: unknown): Promise<Envelope<SpinRound>> {
  try {
    const { input } = await guard(
      { lanes: rawLanes },
      {
        schema: z.object({ lanes: SpinLanesSchema }),
        auth: "admin",
        token: rawToken,
        limit: { key: "/api/v2/spin/generate", max: 20 },
        messages: { ...HUB_MESSAGES, forbidden: "Only dLogos admins can add Spin pairings.", invalid_input: "Pick one to three lanes to generate for." },
      },
    );
    return ok(
      await callService(generateSpinRound, { lanes: input.lanes }, (r) =>
        r.ok
          ? { message: r.data.added > 0 ? `Added ${r.data.added} pairing${r.data.added === 1 ? "" : "s"} to Spin.` : "No new pairings this round." }
          : { message: r.error.code === "internal" ? "Couldn't generate pairings. Try again." : undefined },
      ),
    );
  } catch (error) {
    return toEnvelope(error);
  }
}
