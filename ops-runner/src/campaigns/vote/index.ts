// The vote/nomination leg of campaign activation (t12): resolve the Supabase podcast
// for this campaign, resolve (or create) the guest's profile, then cast the vote as
// the @dlogosxyz platform profile. Runs BEFORE the Linear/Slack/Drive/PostHog legs and
// is a HARD gate — any failure here fails the whole activation (no partial campaign for
// a nomination/podcast dLogos can't actually resolve). No Airtable status write yet on
// failure (logged only, visible via pm2 — see defineBackgroundJob); a status field is
// tracked as future work, not built here.

import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import { findOrCreateCatalystProfile } from "@/services/catalysts";
import { storeXPhoto } from "@/services/profilePhotoService";
import { toHandle } from "@/services/profiles/identity";
import { searchPodcasts } from "@/services/search";
import { platformProfileId } from "@/services/seeding";
import { castPublicVote } from "@/services/votes";
import { getProfile } from "@/services/xProfiles";
import { runPersonSearchAndCreate } from "../../queue/jobs/personSearchAndCreate";
import { submitSideEffect } from "../../queue/jobs/sideEffect";
import { errorMessage } from "../../errorMessage";
import { indexMadePerson } from "../../services/catalysts";
import { config } from "../../config";
import { log } from "../../log";
import type { CampaignVars } from "../types";

/** Who `findOrCreateCatalystProfile` makes a profile for: an X account by its canonical handle. */
type CatalystAuthor = Parameters<typeof findOrCreateCatalystProfile>[1];

export interface CampaignVoteResult {
  podcastId: string;
  podcastSlug: string;
  guestProfileId: string;
  guestSlug: string;
  /** The resolved guest's X handle, or null for an X-less nominee — the campaign-
   *  activate seeding leg needs this to key nomination/speaker section writes; an
   *  X-less nominee skips that leg (see campaignActivate.ts). */
  guestXHandle: string | null;
  signatureId: string;
  isNewSignature: boolean;
}

interface ResolvedPodcast {
  id: string;
  slug: string;
}

interface ResolvedGuest {
  id: string;
  slug: string;
  xHandle: string | null;
  isNew: boolean;
}

/** The real dLogos NOMINATION page (podcast + guest) — same route shape as
 *  pages/podcasts/[slug]/guests/[xHandle]/, canonical on profiles.slug. Host is
 *  config.appBaseUrl: dlogos.xyz in prod, testnet.dlogos.xyz on the staging droplet
 *  (set APP_BASE_URL on that droplet's env — it is NOT auto-detected). Replaces the
 *  Airtable "dLogos URL"/"Lite URL" field value (lite.dlogos.xyz, a different legacy
 *  surface) as the canonical nomination link once the real podcast + guest resolve. */
function buildNominationUrl(podcastSlug: string, guestSlug: string): string {
  return `${config.appBaseUrl}/podcasts/${podcastSlug}/guests/${guestSlug}`;
}

function buildPodcastUrl(podcastSlug: string): string {
  return `${config.appBaseUrl}/podcasts/${podcastSlug}`;
}

/** The guest's speaker profile page — canonical on profiles.slug (handle URLs 308-redirect). */
function buildGuestUrl(guestSlug: string): string {
  return `${config.appBaseUrl}/${guestSlug}`;
}

/** The show's name as Airtable has it, through the app's podcast search (Elasticsearch ranked by
 *  dLogos activity, the database's name match when Elasticsearch finds nothing). */
async function resolvePodcast(hostPodcastName: string): Promise<ResolvedPodcast> {
  const { data } = await callService(searchPodcasts, { query: hostPodcastName, limit: 1 });
  const top = data.podcasts[0];
  if (!top) {
    throw new Error(`campaign vote: no dLogos podcast match for "${hostPodcastName}"`);
  }
  log.info("campaign vote: podcast resolved", { query: hostPodcastName, podcastId: top.id, matchedName: top.name, source: data.source });
  return { id: top.id, slug: top.slug };
}

/** The profile of the guest's X account, made from X when dLogos has none (X-sourced: the handle is
 *  the guest's X account as the campaign names it). An account X does not have fails activation. */
async function profileOfXAccount(handle: string): Promise<ResolvedGuest> {
  const make = (db: Db, author: CatalystAuthor) => findOrCreateCatalystProfile(db, author, { getXProfile: getProfile, storePhoto: (url) => storeXPhoto(url) });
  const { data } = await callService(make, { handle }, (r) => {
    if (r.ok && r.data.made) indexMadePerson(r.data.made);
    return {};
  });
  if (!data.person.slug) throw new Error(`campaign vote: the profile of ${handle} has no slug`);
  return { id: data.person.profileId, slug: data.person.slug, xHandle: data.person.handle, isNew: data.created };
}

/** Airtable already has the guest's X handle → the cheaper direct-Apify-by-handle
 *  path. No handle → the full web-search-and-create job (same pipeline the app's
 *  SearchOverlay "From the web" uses), keyed on the guest's name. */
async function resolveGuestProfile(vars: CampaignVars): Promise<ResolvedGuest> {
  const handle = toHandle(vars.guestXHandle);
  if (handle) {
    const guest = await profileOfXAccount(handle);
    log.info("campaign vote: guest profile resolved via known X handle", { xHandle: handle, profileId: guest.id, isNew: guest.isNew });
    return guest;
  }
  const result = await runPersonSearchAndCreate(vars.guestName);
  if (result.existing_candidates?.length || !result.profile) {
    throw new Error(
      `campaign vote: web search for "${vars.guestName}" matched existing candidate(s) by name but not a ` +
        "confident handle — resolve manually (set the guest's X Handle in Airtable and re-activate)."
    );
  }
  log.info("campaign vote: guest profile resolved via web search", {
    guestName: vars.guestName, matchedPersonName: result.matched_person_name, profileId: result.profile.id, isNew: result.created,
  });
  return { id: result.profile.id, slug: result.profile.slug, xHandle: result.profile.x_handle, isNew: result.created };
}

/**
 * Resolves the podcast + guest + vote, AND corrects `vars.nominationPageUrl` in place
 * from whatever Airtable had (lite.dlogos.xyz — a different legacy surface) to the
 * real dLogos NOMINATION page now that we know the real podcast + guest slugs. Every
 * downstream consumer of `vars` (Linear project description, Slack canvas Nomination
 * link, PostHog insight $current_url filters) reads that same field, so fixing it once
 * here — the one place both resolve — fixes all three consistently.
 */
export async function resolveCampaignVote(vars: CampaignVars): Promise<CampaignVoteResult> {
  const [podcast, guest, dlogosProfileId] = await Promise.all([
    resolvePodcast(vars.hostPodcastName),
    resolveGuestProfile(vars),
    callService(platformProfileId, undefined).then((r) => r.data),
  ]);

  vars.nominationPageUrl = buildNominationUrl(podcast.slug, guest.slug);
  vars.podcastPageUrl = buildPodcastUrl(podcast.slug);
  vars.guestPageUrl = buildGuestUrl(guest.slug);
  vars.podcastSlug = podcast.slug;
  vars.guestSlug = guest.slug;

  // The campaign's first vote, cast by the platform's own profile: the app's vote core, as any public vote.
  const { data: signature } = await callService(castPublicVote, {
    pair: { podcastId: podcast.id, nomineeProfileId: guest.id },
    signer: { profileId: dlogosProfileId, email: "team@dlogos.xyz", firstName: "dLogos", lastName: "Team", displayName: "dLogos" },
    comment: null,
    ipHash: null,
    referrerCode: null,
  });
  log.info("campaign vote: nomination signature ensured", {
    podcastId: podcast.id, guestProfileId: guest.id, signatureId: signature.id, isNew: signature.isNew,
  });
  // A new vote's Slack notice and in-app notifications: the side-effect job, in process. Best-effort:
  // the activation never fails on it (the job records its own outcome).
  if (signature.isNew) {
    await submitSideEffect({ key: "vote.recorded", payload: { signatureIds: [signature.id], source: "campaign" } }).catch((err) =>
      log.error("campaign vote: side effect not submitted", { signatureId: signature.id, error: errorMessage(err) }),
    );
  }

  return {
    podcastId: podcast.id,
    podcastSlug: podcast.slug,
    guestProfileId: guest.id,
    guestSlug: guest.slug,
    guestXHandle: guest.xHandle,
    signatureId: signature.id,
    isNewSignature: signature.isNew,
  };
}
