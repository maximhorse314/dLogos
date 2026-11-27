// components/admin/hub/data/live.ts
//
// The live HubDataSource: the same seam the mock implements, over the phase-3a
// admin routes. Sections do not know which one they are holding.
//
// THREE THINGS THIS FILE IS CAREFUL ABOUT:
//
// 1. REFS ARE BUILT PER KIND, not copied off the entity. `HubEntityRefSchema`
//    checks the refs AGAINST the kind and rejects an EXTRA ref as firmly as a
//    missing one, so a podcast request must not carry a profile id even when the
//    entity happens to know one.
//
// 2. THE CANDIDATE FAMILIES ARE COMPOSED HERE, in the browser, from the app's
//    own facts actions (`lib/share-templates/data/liveData.ts` — the same
//    loaders the share-cards preview uses) plus the cards route's persisted
//    fields. Every count comes from an endpoint or stays null, never 0; a
//    family whose fact is absent ships with the hole and `availability()`
//    withholds it in the section with the reason.
//
// 3. THE POST ROUTE ANSWERS WITH A JOB ID, not with a row: posting is a sequence
//    of calls to X, so the worker queues it. The seam promises a `HubPost`, so
//    `post()` SYNTHESISES the row it just queued with status `posting` — the
//    state the worker itself writes first — and the section's next read of
//    `milestones()` replaces it with the real one. It is the only row in this
//    file the server did not send, and it claims nothing beyond "this is on its
//    way": no tweet, no sent status, and an id that cannot be mistaken for a
//    post id.

import { MILESTONE_RULES, type MilestoneRuleKey } from "@/constants/milestone_registry";
import {
  loadNominationCard,
  loadNominationExtras,
  loadPodcastCard,
  loadSpeakerCard,
  loadSpeakerMomentum,
  LIVE_MOMENTUM_WINDOW_DAYS,
} from "@/lib/share-templates/data/liveData";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import { waitForShareImage } from "@/lib/share-templates/probe";
import { shareImageUrl } from "@/lib/share-templates/registry";
import { EMPTY_PLEDGE_PARTS, nominationFamilies, podcastFamilies, speakerFamilies } from "../candidateFamilies";
import { hubShareImageRef, storedImageChoices } from "../storedCards";
import { HUB_COPY } from "../copy";
import { toolsFor } from "../sections/toolsRegistry";
import { hubAction } from "./hubFetch";
import { putSignedUpload } from "@/app/_shared/lib/putSignedUpload";

const HUB_UPLOAD_FAILED = "That upload did not go through. Try again.";
import { HUB_SERVER_ACTIONS } from "./serverActions";
import type { HubCardsPayload } from "@/services/admin/hub/cards";
import type { HubPledgeParts } from "@/services/admin/hub/pledgeParts";
import type { NominationPledgeOverride } from "@/lib/pledging/pledgeSwitch";
import type {
  HubCandidateFamily,
  HubCardGallery,
  HubDataSource,
  HubEntity,
  HubEntityKind,
  HubMilestoneOverridePatch,
  HubMilestoneView,
  HubAliasCheck,
  HubCatalyst,
  HubCatalystInvite,
  HubCause,
  HubCauseOrganization,
  HubCauses,
  HubLink,
  HubManager,
  HubNote,
  HubPost,
  HubPostInput,
  HubPostResult,
  HubOverview,
  HubSeedingStatus,
  HubShareActions,
  HubShareOverrides,
  HubStoredImage,
  HubToolHost,
  HubUploadSlot,
  SpinRound,
} from "../types";
import type { SpinLane } from "@/lib/spin/research/lanes";

export const HUB_ENTITY_UNIDENTIFIED = "That page could not be identified. Reload and try again.";
export const HUB_CARDS_REGENERATE_UNAVAILABLE = "Regenerate the cards from the page itself: open the hub on its page.";
/**
 * A card the post would carry that is only a browser preview (a blob URL) with no
 * registry card behind it. The post must NOT go out without the card: an admin who
 * attached one and got a bare post could not tell that from a card X refused.
 */
export const HUB_CARD_UNREADABLE = "That card could not be read. Attach it again and try once more.";
/** The server refused to draw the attached card. The post stops rather than going out bare. */
export const HUB_CARD_NOT_STORED = "That card was not drawn. Try attaching it again.";
/** The attached card was asked for but did not appear in storage within the wait. Nothing was posted. */
export const HUB_CARD_NOT_READY = "That card is taking too long to draw. Nothing was posted. Try again in a minute.";
/**
 * The cards read answered, but not with a gallery this can build.
 *
 * A cards response missing `uploads`/`overrides`/`customTitle` is the
 * route having CHANGED, not a page with nothing on it: `?? []` would render that
 * drift as an empty gallery, which is a claim rather than an error. (A vote
 * count that did not answer is NOT this case any more — the candidates register
 * carries `votes: null` honestly: the default card draws no numeral and the
 * milestone family is withheld with "Vote count unknown".)
 */
export const HUB_CARDS_UNREADABLE = "This page's cards could not be read. Reload and try again.";

/** The causes read answered without its `assignments` list: a changed service, not an empty nomination. */
export const HUB_CAUSES_UNREADABLE = "This nomination's causes could not be read. Reload and try again.";
/** The catalysts read answered without its `catalysts` list: a changed service, not a nomination with none. */
export const HUB_CATALYSTS_UNREADABLE = "This nomination's catalysts could not be read. Reload and try again.";

export interface LiveHubOptions {
  /** The shell's chip. Null in /admin (there is nothing to warn about); the prototype passes "Live (staging)". */
  sourceLabel?: string | null;
  announce?: (message: string) => void;
  /**
   * The page's own admin tools (phase 4). Present when the hub is mounted ON the
   * page it is about, absent in /admin and the prototype — where there is no
   * pencil to drive, so the Tools section keeps saying what a tool WOULD open
   * rather than pretending to open it.
   */
  tools?: HubToolHost;
  /**
   * Is the pledging UI on for this host? (`lib/pledging/pledgingUi.ts`.)
   *
   * Passed IN because that module answers through a hook and this is a plain
   * factory. Default FALSE, which is the fail-closed direction the hook itself
   * takes: a caller that has not thought about pledging gets a gallery with no
   * money families in it.
   */
  pledgingUi?: boolean;
  /** The share-image Server Actions (see `HubShareActions`). Absent: the stored images say to open the hub on the page. */
  share?: HubShareActions;
  /** The hub's Server Actions; the real ones (`./serverActions`) unless a test hands in fakes. */
  actions?: HubServerActions;
}

type Envelope<T> = { success: boolean; data?: T | null; message?: string; error?: string | null };

type Queue = { inserts: unknown[]; updates: unknown[]; deletes: string[] };

/**
 * Every read and write the live source makes, as the Admin Hub's Server Actions
 * (`app/_shared/admin/{hub,milestone,seeding}Actions.ts`); each takes the admin's access token first.
 */
export interface HubServerActions {
  overview(token: string, ref: EntityRef): Promise<Envelope<HubOverview>>;
  seeding(token: string, ref: EntityRef): Promise<Envelope<HubSeedingStatus>>;
  cards(token: string, ref: EntityRef): Promise<Envelope<HubCardsPayload>>;
  saveCarousel(token: string, ref: EntityRef, slots: number[]): Promise<Envelope<unknown>>;
  saveShareOverrides(token: string, ref: EntityRef, overrides: HubShareOverrides): Promise<Envelope<unknown>>;
  milestones(token: string, ref: EntityRef): Promise<Envelope<HubMilestoneView>>;
  saveMilestoneOverride(token: string, ref: EntityRef, ruleKey: MilestoneRuleKey, patch: HubMilestoneOverridePatch): Promise<Envelope<unknown>>;
  post(
    token: string,
    ref: EntityRef,
    post: { ruleKey: MilestoneRuleKey | null; text: string; cardUrl: string | null; test: boolean },
  ): Promise<Envelope<{ jobId: string; deduped: boolean; test: boolean }>>;
  markPosted(token: string, postId: string, tweetUrl: string): Promise<Envelope<unknown>>;
  retryPost(token: string, postId: string): Promise<Envelope<unknown>>;
  notes(token: string, ref: EntityRef): Promise<Envelope<HubNote[]>>;
  addNote(token: string, ref: EntityRef, body: string): Promise<Envelope<HubNote>>;
  links(token: string, ref: EntityRef): Promise<Envelope<HubLink[]>>;
  checkAlias(token: string, ref: EntityRef, alias: string): Promise<Envelope<HubAliasCheck>>;
  createAlias(token: string, ref: EntityRef, alias: string): Promise<Envelope<HubLink>>;
  setAliasDisabled(token: string, ref: EntityRef, alias: string, disabled: boolean): Promise<Envelope<HubLink>>;
  removeAlias(token: string, ref: EntityRef, alias: string): Promise<Envelope<unknown>>;
  managers(token: string, ref: EntityRef): Promise<Envelope<HubManager[]>>;
  addManager(token: string, ref: EntityRef, email: string): Promise<Envelope<unknown>>;
  removeManager(token: string, ref: EntityRef, email: string): Promise<Envelope<unknown>>;
  /** A Manage save (`services/admin/seedJobs.ts`): a queued ops-runner job. */
  manageSave(token: string, body: { action: "save"; section_id: string; queue: Queue; context: Record<string, string> }): Promise<Envelope<unknown>>;
  manageStatuses(token: string, jobIds: string[]): Promise<Envelope<Record<string, { status: string; error?: string | null }>>>;
  /** Site-wide (no page ref): one round of Spin pairings (`generateSpinPairingsAction`). */
  spinRound(token: string, lanes: SpinLane[]): Promise<Envelope<SpinRound>>;
  /** A nomination's own pledging switch (`app/_shared/admin/pledgeHubActions.ts`, admins only). */
  saveNominationPledgeOverride(
    token: string,
    body: { podcast_id: string; nominee_profile_id: string; pledge_enabled: NominationPledgeOverride },
  ): Promise<Envelope<unknown>>;
  /** Every cause on one podcast (a nomination's own rows and the show's defaults) and the show's switch. */
  causes(token: string, podcastId: string): Promise<Envelope<{ assignments?: HubCause[]; pledge_enabled?: boolean | null }>>;
  causeOrganizations(token: string): Promise<Envelope<HubCauseOrganization[]>>;
  saveCause(
    token: string,
    body: { podcast_id: string; nominee_profile_id: string | null; organization_id: string; position: number; chosen_by: string },
  ): Promise<Envelope<unknown>>;
  removeCause(token: string, body: { id: string }): Promise<Envelope<unknown>>;
  /** The catalyst claim (`app/_shared/admin/catalystActions.ts`, admins only). */
  catalysts(token: string, ref: EntityRef): Promise<Envelope<{ catalysts?: HubCatalyst[] }>>;
  inviteCatalyst(
    token: string,
    body: { podcast_id: string; nominee_profile_id: string; post_url?: string; handle?: string },
    from: "hub",
  ): Promise<Envelope<Omit<HubCatalystInvite, "message">>>;
  setCatalystChampion(token: string, catalystId: string, body: { claimed: boolean }): Promise<Envelope<unknown>>;
  removeCatalyst(token: string, catalystId: string): Promise<Envelope<unknown>>;
  /** A custom image, direct to storage: a signed upload, then the check and the slot. */
  prepareImage(token: string, ref: EntityRef, slot: number, file: { size: number; type: string }): Promise<Envelope<{ path: string; signedUrl: string; token: string }>>;
  confirmImage(token: string, ref: EntityRef, slot: number, path: string): Promise<Envelope<{ slot: number; imageUrl: string }>>;
  clearImage(token: string, ref: EntityRef, slot: number): Promise<Envelope<unknown>>;
}

export interface EntityRef {
  kind: HubEntityKind;
  podcastId?: string;
  profileId?: string;
}

/** Exactly the refs this kind addresses — see note 1 in the header. */
function refOf(entity: HubEntity): EntityRef {
  const podcastId = entity.podcast?.id;
  const profileId = entity.speaker?.id;
  if (entity.kind === "podcast" && podcastId) return { kind: "podcast", podcastId };
  if (entity.kind === "speaker" && profileId) return { kind: "speaker", profileId };
  if (entity.kind === "nomination" && podcastId && profileId) return { kind: "nomination", podcastId, profileId };
  throw new Error(HUB_ENTITY_UNIDENTIFIED);
}

/**
 * The cause owner a hub entity names: a nomination's pair, or a podcast with NO nominee (its default
 * rows, which the resolver falls back to for every nomination on the show that has none of its own).
 * A speaker names no owner.
 */
function causeRef(entity: HubEntity): { podcastId: string; profileId: string | null } {
  const ref = refOf(entity);
  if (ref.kind === "podcast" && ref.podcastId) return { podcastId: ref.podcastId, profileId: null };
  return nominationRef(entity);
}

/** A nomination's podcast id and nominee profile id, or a refusal: causes, catalysts and the override exist on nominations. */
function nominationRef(entity: HubEntity): { podcastId: string; profileId: string } {
  const ref = refOf(entity);
  if (ref.kind !== "nomination" || !ref.podcastId || !ref.profileId) throw new Error(HUB_ENTITY_UNIDENTIFIED);
  return { podcastId: ref.podcastId, profileId: ref.profileId };
}

// ── Card gallery ────────────────────────────────────────────────────────────

/**
 * The entity kind's candidate families, from the hub's facts actions. Counts and
 * facts come from the loaders or stay null; the OUTCOME families (confirmed /
 * episode / video / journey) have no live source in the DB today, so they ship
 * with the empty shapes and the section withholds them with their reasons.
 *
 * The extras are keyed by the nominee's profile, so an X-less nominee has them too; a fact that
 * is absent leaves its family withheld rather than hollow.
 */
async function loadFamilies(
  entity: HubEntity,
  customTitle: string | null,
  pledgingUi: boolean,
  pledge: HubPledgeParts | null,
): Promise<HubCandidateFamily[]> {
  if (entity.kind === "podcast") {
    const podcast = entity.podcast;
    if (!podcast) throw new Error(HUB_ENTITY_UNIDENTIFIED);
    const card = await loadPodcastCard({ id: podcast.id, name: podcast.name, image: resolveShowImage(podcast.imageUrl) });
    return podcastFamilies(card);
  }
  if (entity.kind === "speaker") {
    const speaker = entity.speaker;
    if (!speaker) throw new Error(HUB_ENTITY_UNIDENTIFIED);
    const pick = { id: speaker.id, name: speaker.name, image: resolvePersonImage(speaker.imageUrl) };
    const [card, momentum] = await Promise.all([loadSpeakerCard(pick), loadSpeakerMomentum(pick, LIVE_MOMENTUM_WINDOW_DAYS)]);
    return speakerFamilies(card, momentum);
  }
  const { podcast, speaker } = entity;
  if (!podcast || !speaker) throw new Error(HUB_ENTITY_UNIDENTIFIED);
  const pick = {
    podcastId: podcast.id,
    podcastName: podcast.name,
    podcastImage: resolveShowImage(podcast.imageUrl),
    nomineeProfileId: speaker.id,
    guestName: speaker.name,
    guestImage: resolvePersonImage(speaker.imageUrl),
  };
  const [card, extras] = await Promise.all([loadNominationCard(pick), loadNominationExtras(pick)]);
  // The pledge position comes from the cards action (`services/admin/hub/pledgeParts.ts`): its
  // stats are service-role only, so a browser loader cannot read them. It used to be EMPTY here on
  // the grounds that pledging was dark; since pledges exist, that greyed every money tile out over
  // a nomination with real pledges. The outcomes have no source yet; the builders leave them empty.
  return nominationFamilies({ card, customTitle, ...extras, ...(pledge ?? EMPTY_PLEDGE_PARTS), pledgingUi });
}

// ── Milestones ──────────────────────────────────────────────────────────────

/**
 * The card a post carries, made postable. An uploaded slot is already a public URL
 * and passes straight through. A registry card is drawn on the server
 * (`composeShareCardAction`, fire and forget) and the post waits, on the one
 * polling schedule, until the image exists: the poster runs on a droplet and X
 * fetches the image itself.
 *
 * A FAILURE HERE STOPS THE POST. Falling back to a bare post would send something
 * the admin did not compose, and the history row would look identical to a post
 * nobody attached a card to.
 */
async function resolveCard(share: HubShareActions | undefined, entity: HubEntity, input: HubPostInput): Promise<string | null> {
  if (!input.cardImage) {
    if (input.cardUrl?.startsWith("blob:")) throw new Error(HUB_CARD_UNREADABLE);
    return input.cardUrl;
  }
  if (!share) throw new Error(HUB_CARDS_REGENERATE_UNAVAILABLE);
  // The composer address is deterministic: a file written since this ask is the one to post.
  const firedAt = Date.now();
  const res = await share.compose(refOf(entity), input.cardImage.image, input.cardImage.theme);
  const url = res.success ? res.data?.url : null;
  if (!url) throw new Error(res.message || HUB_CARD_NOT_STORED);
  if (!(await waitForShareImage(url, { since: firedAt }))) throw new Error(HUB_CARD_NOT_READY);
  return url;
}

/** The row the worker is about to write, as far as this client can honestly describe it. */
function pendingPost(input: HubPostInput, cardUrl: string | null, jobId: string): HubPost {
  return {
    // NOT a post id, and shaped so it cannot be mistaken for one: nothing exists
    // to point at yet. The next read of `milestones()` brings the real row.
    id: `pending:${jobId}`,
    ruleKey: input.ruleKey,
    ruleLabel: input.ruleKey ? MILESTONE_RULES.find((r) => r.key === input.ruleKey)?.label ?? null : null,
    content: input.text,
    cardUrl,
    postedAt: new Date().toISOString(),
    // The status the WORKER writes first: the row exists before the call to X.
    status: "posting",
    tweetUrl: null,
    isTest: input.test,
    source: "manual",
    // The route stamps the admin from its own gate; this client is not the
    // record of who posted, so it says nothing rather than guessing.
    postedBy: null,
  };
}

/**
 * A PATCH: only the field the admin changed is sent.
 *
 * The mute switch and the text editor are two controls over ONE row, and the
 * route keeps whatever a request leaves out. Sending both every time would make
 * the mute switch reset a text edit that saved a second earlier. `null` clears
 * the template; `undefined` keeps it, which is why the key is omitted rather
 * than sent as null.
 */
function overridePatch(patch: HubMilestoneOverridePatch): HubMilestoneOverridePatch {
  const body: HubMilestoneOverridePatch = {};
  if (patch.override !== undefined) body.override = patch.override;
  if (patch.muted !== undefined) body.muted = patch.muted;
  return body;
}

// ── Profile view override ───────────────────────────────────────────────────
//
// Deliberately NOT its own /api/v2/admin/hub route. This writes the exact
// section (speaker_page_layout) the Manage page's Page Layout card writes, so
// profiles.page_config.view_override has one writer in the whole app rather
// than two implementations that could drift. `/api/v2/admin/manage` is a
// queued ops-runner job (like every seeding/manage save), so a save here polls
// to terminal the same way useSectionSaves does for the modal — just without
// that hook's retry/dedup UI machinery, which a single always-fresh field save
// doesn't need.

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const MANAGE_POLL_INTERVAL_MS = 1500;
const MANAGE_POLL_MAX_ATTEMPTS = 20; // 30s ceiling — this is one JSONB merge, not a generation.

async function submitManageSave(
  actions: HubServerActions,
  sectionId: string,
  queue: Queue,
  context: { profile_id: string; x_handle: string } | { podcast_id: string },
): Promise<string | null> {
  const { data } = await hubAction((t) => actions.manageSave(t, { action: "save", section_id: sectionId, queue, context }));
  const out = data as { jobId?: string | null; noop?: boolean } | undefined;
  return out?.noop || out?.jobId == null ? null : out.jobId;
}

async function pollManageJob(actions: HubServerActions, jobId: string): Promise<void> {
  for (let attempt = 0; attempt < MANAGE_POLL_MAX_ATTEMPTS; attempt++) {
    const { data: statuses } = await hubAction((t) => actions.manageStatuses(t, [jobId]));
    const status = statuses[jobId];
    if (status?.status === "succeeded") return;
    if (status?.status === "failed") throw new Error(status.error || "That did not save. Try again.");
    await sleep(MANAGE_POLL_INTERVAL_MS);
  }
  // The job may well have landed — the poll just gave up asking. Same honesty
  // as useSectionSaves' pollError: say so rather than claim either outcome.
  throw new Error("Could not confirm the save — it may still be in progress. Reload to check.");
}

/**
 * `hubAction` for one page: the ref is built BEFORE the call, so an entity this cannot address
 * says so (HUB_ENTITY_UNIDENTIFIED) rather than reading as an unreachable server.
 */
function onPage<T>(entity: HubEntity, call: (token: string, ref: EntityRef) => Promise<Envelope<T>>) {
  const ref = refOf(entity);
  return hubAction((t) => call(t, ref));
}

// ── The source ──────────────────────────────────────────────────────────────

export function createLiveHubDataSource(opts: LiveHubOptions = {}): HubDataSource {
  const announce = opts.announce ?? (() => {});
  const actions = opts.actions ?? HUB_SERVER_ACTIONS;

  return {
    sourceLabel: opts.sourceLabel ?? null,

    async overview(entity) {
      return (await onPage(entity, (t, ref) => actions.overview(t, ref))).data;
    },

    async saveProfileView(entity, value) {
      const profileId = entity.speaker?.id;
      if (entity.kind !== "speaker" || !profileId) throw new Error(HUB_ENTITY_UNIDENTIFIED);
      const row: Record<string, unknown> = { id: profileId, view_override: value };
      const jobId = await submitManageSave(
        actions,
        "speaker_page_layout",
        { inserts: [], updates: [row], deletes: [] },
        { profile_id: profileId, x_handle: entity.speaker?.xHandle ?? "" },
      );
      if (jobId) await pollManageJob(actions, jobId);
    },

    async savePledgeEnabled(entity, value) {
      const podcastId = entity.podcast?.id;
      if (entity.kind !== "podcast" || !podcastId) throw new Error(HUB_ENTITY_UNIDENTIFIED);
      // page_layout's buildWriteOps merges only the keys a row carries, so this row
      // touches pledge_enabled and leaves the rest of page_config alone.
      const jobId = await submitManageSave(
        actions,
        "page_layout",
        { inserts: [], updates: [{ id: podcastId, pledge_enabled: value }], deletes: [] },
        { podcast_id: podcastId },
      );
      if (jobId) await pollManageJob(actions, jobId);
    },

    async saveNominationPledgeOverride(entity, value) {
      // Refuses anything but a nomination before any request: there is no override to set.
      const { podcastId, profileId } = nominationRef(entity);
      await hubAction((t) => actions.saveNominationPledgeOverride(t, { podcast_id: podcastId, nominee_profile_id: profileId, pledge_enabled: value }));
    },

    async seeding(entity) {
      return (await onPage(entity, (t, ref) => actions.seeding(t, ref))).data;
    },

    async cards(entity): Promise<HubCardGallery> {
      const { data: cards } = await onPage(entity, (t, ref) => actions.cards(t, ref));
      // Shape drift is loud. `?? []` here would render a route that changed as a
      // page with no cards on it, and the admin would have no way to tell.
      // `customTitle` is checked for PRESENCE (null is its ordinary value): a
      // response without the key is an older route, and silently dropping it
      // would re-bake a custom-titled default card title-less.
      if (!Array.isArray(cards?.uploads) || !cards?.overrides || !("customTitle" in cards)) {
        throw new Error(HUB_CARDS_UNREADABLE);
      }
      const families = await loadFamilies(entity, cards.customTitle, opts.pledgingUi === true, cards.pledge ?? null);
      return {
        families,
        uploads: cards.uploads,
        overrides: cards.overrides,
      };
    },

    // Direct to storage (the uploads design): the bytes never pass through our functions.
    async saveUpload(entity, slot, file) {
      const { data: signed } = await onPage(entity, (t, ref) => actions.prepareImage(t, ref, slot, { size: file.size, type: file.type }));
      try {
        await putSignedUpload(signed.signedUrl, file, () => {});
      } catch {
        throw new Error(HUB_UPLOAD_FAILED);
      }
      await onPage(entity, (t, ref) => actions.confirmImage(t, ref, slot, signed.path));
    },

    async removeUpload(entity, slot) {
      await onPage(entity, (t, ref) => actions.clearImage(t, ref, slot));
    },

    async saveCarousel(entity, slots) {
      await onPage(entity, (t, ref) => actions.saveCarousel(t, ref, slots));
    },

    async saveShareOverrides(entity, overrides, persist) {
      // Preview-only Apply changes nothing on the server; the section re-renders
      // the cards from its own state.
      if (!persist) return;
      await onPage(entity, (t, ref) => actions.saveShareOverrides(t, ref, overrides));
    },

    // Every stored image has one deterministic address, built from the page's slugs: nothing is
    // asked of the server (and nothing drawn) when the hub opens.
    async storedShareImages(entity, theme): Promise<HubStoredImage[]> {
      const ref = hubShareImageRef(entity);
      if (!ref) throw new Error(HUB_ENTITY_UNIDENTIFIED);
      return storedImageChoices(entity, theme).map((c) => ({ ...c, url: shareImageUrl({ ref, image: c.image, theme }) }));
    },

    async regenerateShareImage(entity, image, theme) {
      if (!opts.share) throw new Error(HUB_CARDS_REGENERATE_UNAVAILABLE);
      const res = await opts.share.regenerate(refOf(entity), image, theme);
      const url = res.success ? res.data?.url : null;
      if (!url) throw new Error(res.message || "Couldn't draw that card. Try again.");
      return url;
    },

    async milestones(entity) {
      return (await onPage(entity, (t, ref) => actions.milestones(t, ref))).data;
    },

    async saveMilestoneOverride(entity, ruleKey, patch) {
      await onPage(entity, (t, ref) => actions.saveMilestoneOverride(t, ref, ruleKey, overridePatch(patch)));
    },

    async post(entity, input): Promise<HubPostResult> {
      // The card first: a card that is not drawn must stop the post, not send it
      // without what the admin attached.
      const cardUrl = await resolveCard(opts.share, entity, input);
      const { data, message } = await onPage(entity, (t, ref) =>
        actions.post(t, ref, { ruleKey: input.ruleKey, text: input.text, cardUrl, test: input.test }),
      );
      return { post: pendingPost(input, cardUrl, data.jobId), message: message ?? HUB_COPY.milestones.queued };
    },

    async markPosted(_entity, postId, tweetUrl) {
      const { message } = await hubAction((t) => actions.markPosted(t, postId, tweetUrl));
      return message ?? HUB_COPY.milestones.queued;
    },

    async retryPost(_entity, postId) {
      // The route's sentence is the whole answer here: a retry of an `ambiguous`
      // post is told it may end up as a second post, and a 409 says the poster
      // still has the event. Both reach the toast through hubFetch.
      const { message } = await hubAction((t) => actions.retryPost(t, postId));
      return message ?? HUB_COPY.milestones.queued;
    },

    async notes(entity) {
      return (await onPage(entity, (t, ref) => actions.notes(t, ref))).data;
    },

    async addNote(entity, body) {
      return (await onPage(entity, (t, ref) => actions.addNote(t, ref, body))).data;
    },

    async links(entity) {
      return (await onPage(entity, (t, ref) => actions.links(t, ref))).data;
    },

    async checkAlias(entity, alias) {
      // Advisory only. The insert's UNIQUE index is what decides, so a "free"
      // answer here is a prediction, not a reservation.
      return (await onPage(entity, (t, ref) => actions.checkAlias(t, ref, alias))).data;
    },

    async createAlias(entity, alias) {
      return (await onPage(entity, (t, ref) => actions.createAlias(t, ref, alias))).data;
    },

    async setAliasDisabled(entity, alias, disabled) {
      return (await onPage(entity, (t, ref) => actions.setAliasDisabled(t, ref, alias, disabled))).data;
    },

    async removeAlias(entity, alias) {
      await onPage(entity, (t, ref) => actions.removeAlias(t, ref, alias));
    },

    async managers(entity) {
      return (await onPage(entity, (t, ref) => actions.managers(t, ref))).data;
    },

    async addManager(entity, email) {
      const { message } = await onPage(entity, (t, ref) => actions.addManager(t, ref, email));
      return message ?? HUB_COPY.managers.added;
    },

    async removeManager(entity, email) {
      const { message } = await onPage(entity, (t, ref) => actions.removeManager(t, ref, email));
      return message ?? HUB_COPY.managers.removed;
    },

    async spinRound(lanes) {
      return (await hubAction((t) => actions.spinRound(t, lanes))).data;
    },

    async causes(entity): Promise<HubCauses> {
      const { podcastId, profileId } = causeRef(entity);
      // Scoped to the PODCAST, not the pair: one read carries this nomination's rows AND the
      // show's defaults it falls back to while it has none (or, on a show, its defaults AND
      // which nominations set their own).
      const { data } = await hubAction((t) => actions.causes(t, podcastId));
      if (!Array.isArray(data?.assignments)) throw new Error(HUB_CAUSES_UNREADABLE);
      const showRows = data.assignments.filter((row) => row.nominee_profile_id === null);
      const pledgeEnabled = typeof data.pledge_enabled === "boolean" ? data.pledge_enabled : null;
      if (profileId === null) {
        const own = new Set(data.assignments.map((row) => row.nominee_profile_id).filter((id): id is string => Boolean(id)));
        return { scope: "show", causes: showRows, showDefaults: [], nominationsWithOwnCauses: own.size, pledgeEnabled };
      }
      return {
        scope: "nomination",
        causes: data.assignments.filter((row) => row.nominee_profile_id === profileId),
        showDefaults: showRows,
        nominationsWithOwnCauses: 0,
        pledgeEnabled,
      };
    },

    async causeOrganizations() {
      return (await hubAction((t) => actions.causeOrganizations(t))).data;
    },

    async saveCause(entity, input) {
      // A podcast posts NO nominee: that is the show's default row.
      const { podcastId, profileId } = causeRef(entity);
      const { message } = await hubAction((t) =>
        actions.saveCause(t, {
          podcast_id: podcastId,
          nominee_profile_id: profileId,
          organization_id: input.organizationId,
          position: input.position,
          chosen_by: input.chosenBy,
        }),
      );
      return message;
    },

    async removeCause(entity, causeId) {
      causeRef(entity);
      const { message } = await hubAction((t) => actions.removeCause(t, { id: causeId }));
      return message;
    },

    async catalysts(entity): Promise<HubCatalyst[]> {
      nominationRef(entity);
      const { data } = await onPage(entity, (t, ref) => actions.catalysts(t, ref));
      if (!Array.isArray(data?.catalysts)) throw new Error(HUB_CATALYSTS_UNREADABLE);
      return data.catalysts;
    },

    async inviteCatalyst(entity, input): Promise<HubCatalystInvite> {
      const { podcastId, profileId } = nominationRef(entity);
      const { data, message } = await hubAction((t) =>
        actions.inviteCatalyst(
          t,
          {
            podcast_id: podcastId,
            nominee_profile_id: profileId,
            ...(input.postUrl ? { post_url: input.postUrl } : {}),
            ...(input.handle ? { handle: input.handle } : {}),
          },
          "hub",
        ),
      );
      return { ...data, message };
    },

    async setCatalystChampion(entity, catalystId, champion) {
      nominationRef(entity);
      const { message } = await hubAction((t) => actions.setCatalystChampion(t, catalystId, { claimed: champion }));
      return message;
    },

    async removeCatalyst(entity, catalystId) {
      nominationRef(entity);
      const { message } = await hubAction((t) => actions.removeCatalyst(t, catalystId));
      return message;
    },

    tools(entity) {
      const all = toolsFor(entity.kind);
      const host = opts.tools;
      const labelOf = (id: string) => all.find((t) => t.id === id)?.label ?? id;
      // No host: /admin and the prototype, where the pencil is on another screen.
      // The hub says what the tool would open rather than pretending to open it.
      if (!host) return { tools: all, open: (id) => announce(HUB_COPY.tools.mockOpens(labelOf(id))) };
      // With one, the registry is INTERSECTED with what this page can really
      // open — the page's gates are the truth about its own tools, and a button
      // the pencil is withholding must not appear here (see HubToolHost).
      return {
        tools: all.filter((t) => host.available.includes(t.id)),
        open: (id) => {
          if (!host.open(id)) announce(HUB_COPY.tools.unavailable(labelOf(id)));
        },
      };
    },
  };
}
