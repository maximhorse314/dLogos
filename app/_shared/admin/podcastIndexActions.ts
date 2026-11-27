"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import {
  acceptHostSuggestion,
  createFromReviewIdentity,
  linkReviewGroup,
  listHostSuggestions,
  listIdentityReview,
  listSpeakerReview,
  markReviewGroup,
  sendReviewGroupToIdentify,
  type HostSuggestion,
  type IdentityGroup,
  type LinkedGroup,
  type SpeakerReview,
} from "@/services/podcastIndex";
import { AcceptHostSchema, LinkSpeakerGroupInput, MarkSpeakerGroupInput, SpeakerRowInput } from "@/schemas/podcastIndexReview";
import { HUB_MESSAGES } from "./guard";

/**
 * THE /admin "PODCAST INDEX" TAB'S ACTIONS (components/admin/podcastIndex), over `services/podcastIndex`:
 * the three review panes' reads and the decisions about a speaker's group (same show, same name) and
 * a host suggestion. dLogos admins only (`guard` `auth: "admin"`: the admin's deep access token, then
 * a dLogos address). Each keeps its retired route's path as its rate-limit key.
 */

const SPEAKERS = "/api/v2/admin/podcast-index/speakers";
const SPEAKER = "/api/v2/admin/podcast-index/speakers/[id]";
const IDENTITIES = "/api/v2/admin/podcast-index/identities";
const IDENTITY = "/api/v2/admin/podcast-index/identities/[id]";
const HOSTS = "/api/v2/admin/podcast-index/hosts";

const NOT_ADMIN = "This account is not an admin. Sign in with a dLogos address.";
const admin = (token: unknown, key: string, max: number, invalid = "That decision is not valid. Reload and try again.") => ({
  auth: "admin" as const,
  token,
  limit: { key, max },
  messages: { ...HUB_MESSAGES, forbidden: NOT_ADMIN, invalid_input: invalid },
});
const NoInput = z.object({});
const SAVE_FAILED = "Couldn't save that decision. Try again.";
const rows = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;
/** A refusal the registry words for the admin (no such row, no such profile, no identity); anything else is the action's sentence. */
const refusal = (code: string, fallback: string) => ({ message: code.startsWith("speaker_") || code === "not_found" ? undefined : fallback });

/** Review: speakers. The ambiguous rows and the names without a profile. */
export async function podcastIndexSpeakerReviewAction(rawToken: unknown): Promise<Envelope<SpeakerReview>> {
  try {
    await guard({}, { schema: NoInput, ...admin(rawToken, SPEAKERS, 120) });
    return ok(await callService(listSpeakerReview, undefined, (r) => (r.ok ? {} : { message: "Couldn't load the speaker queue. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Review: identities. Web identities that share a name with existing profiles. */
export async function podcastIndexIdentityReviewAction(rawToken: unknown): Promise<Envelope<IdentityGroup[]>> {
  try {
    await guard({}, { schema: NoInput, ...admin(rawToken, IDENTITIES, 120) });
    return ok(await callService(listIdentityReview, undefined, (r) => (r.ok ? {} : { message: "Couldn't load the identities to review. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Review: hosts. People who speak on most of a show's recent episodes but are not its hosts. */
export async function podcastIndexHostSuggestionsAction(rawToken: unknown): Promise<Envelope<HostSuggestion[]>> {
  try {
    await guard({}, { schema: NoInput, ...admin(rawToken, HOSTS, 120) });
    return ok(await callService(listHostSuggestions, { limit: 50 }, (r) => (r.ok ? {} : { message: "Couldn't load host suggestions. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Link a row's group (its show and name) to a profile named by slug, link or id; the name becomes the person's alias on that show. */
export async function linkSpeakerGroupAction(rawToken: unknown, raw: unknown): Promise<Envelope<LinkedGroup>> {
  try {
    const { input } = await guard(raw, { schema: LinkSpeakerGroupInput, ...admin(rawToken, SPEAKER, 60, "Name the profile by its slug, its dLogos link or its id.") });
    const reply = await callService(linkReviewGroup, { rowId: input.rowId, profile: input.profile }, (r) => {
      if (!r.ok) return refusal(r.error.code, SAVE_FAILED);
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcastIndex.speakerLinked, { surface: input.surface, rows: r.data.linked }));
      return { message: r.data.linked ? `Linked ${rows(r.data.linked)} to ${r.data.name}.` : `Nothing left to link to ${r.data.name}.` };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Send a row's group to the web identification, ahead of the backfill. */
export async function sendSpeakerToIdentifyAction(rawToken: unknown, raw: unknown): Promise<Envelope<{ updated: number }>> {
  try {
    const { input } = await guard(raw, { schema: SpeakerRowInput, ...admin(rawToken, SPEAKER, 60) });
    const reply = await callService(sendReviewGroupToIdentify, input, (r) => {
      if (!r.ok) return refusal(r.error.code, "Couldn't queue that name. Try again.");
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcastIndex.speakerSentToIdentify, { rows: r.data }));
      return { data: { updated: r.data }, message: "Queued for identification." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Settle a row's group without a profile: not a person (unnamed), or just out of the queue. */
export async function markSpeakerGroupAction(rawToken: unknown, raw: unknown): Promise<Envelope<{ updated: number }>> {
  try {
    const { input } = await guard(raw, { schema: MarkSpeakerGroupInput, ...admin(rawToken, SPEAKER, 60) });
    const reply = await callService(markReviewGroup, input, (r) => {
      if (!r.ok) return refusal(r.error.code, SAVE_FAILED);
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcastIndex.speakerMarked, { mark: input.mark, rows: r.data }));
      return { data: { updated: r.data }, message: input.mark === "not_a_person" ? "Marked as not a person." : "Removed from the queue." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Make a separate profile from the row's confirmed web identity, and link the group to it. */
export async function createSpeakerFromIdentityAction(rawToken: unknown, raw: unknown): Promise<Envelope<LinkedGroup>> {
  try {
    const { input } = await guard(raw, { schema: SpeakerRowInput, ...admin(rawToken, IDENTITY, 30) });
    const reply = await callService(createFromReviewIdentity, input, (r) => {
      if (!r.ok) return refusal(r.error.code, "Couldn't create that profile. Try again.");
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcastIndex.speakerCreated, { rows: r.data.linked }));
      return { message: `Created ${r.data.name} and linked ${rows(r.data.linked)}.` };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Accept a host suggestion: the person becomes the show's last host. */
export async function acceptHostSuggestionAction(rawToken: unknown, raw: unknown): Promise<Envelope<{ name: string; show: string }>> {
  try {
    const { input } = await guard(raw, { schema: AcceptHostSchema, ...admin(rawToken, HOSTS, 30, "Pick a show and a person.") });
    const reply = await callService(acceptHostSuggestion, { podcastId: input.podcast_id, profileId: input.profile_id }, (r) => {
      if (!r.ok) return refusal(r.error.code, "Couldn't add that host. Try again.");
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcastIndex.hostAccepted, { podcast_id: input.podcast_id, profile_id: input.profile_id }));
      return { message: `Added ${r.data.name} as a host of ${r.data.show}.` };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
