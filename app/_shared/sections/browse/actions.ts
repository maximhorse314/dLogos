"use server";

import { after } from "next/server";
import { z } from "zod";
import type { ApiResponse, Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { searchNominations, searchPodcasts, searchSpeakers } from "@/services/search";
import { postPodcastSuggestion, postSpeakerSuggestion, recordPodcastSuggestion, recordSpeakerSuggestion } from "@/services/feedback";
import { requestSender } from "../../lib/inquiries";
import type { BrowsePodcast, BrowseSpeaker } from "@/lib/browse/types";
import type { ExploreNomination } from "@/lib/explore/types";
import { overLimit, RATE_LIMITED } from "../../lib/actionGuards";
import { nominationFromSearch, podcastFromSearch, speakerFromSearch } from "../../lib/searchRows";
import { offerKey, readPledgeOffers } from "../../lib/pledgeOffers";

/**
 * THE BROWSE PAGES' ACTIONS: the search box's query and the two suggestion dialogs. Each calls
 * its service in process under the route's own rate limit and returns the standard envelope.
 */

export interface BrowseSearchResults {
  podcasts: BrowsePodcast[];
  speakers: BrowseSpeaker[];
  nominations: ExploreNomination[];
  /** Each nomination's pledge offer by its id (one read for the results): its Vote links the step the flow opens. */
  voteOffers: Record<string, boolean>;
}

const SearchInput = z.object({ scope: z.enum(["podcasts", "speakers", "everything", "nominations"]), query: z.string().trim().min(2).max(100) });
const RESULTS = 24;
/** Nominations beside shows and people ("everything"); the nominations index takes `RESULTS`. */
const NOMINATIONS = 12;

const fail = <T,>(message: string, error: string): ApiResponse<T> => ({ success: false, message, error });

/**
 * One typed query (debounced by the island): `services/search` (the services the typeahead routes
 * call). A hidden nomination is never a result (the rankings leave it out in SQL).
 */
export async function searchBrowse(raw: unknown): Promise<Envelope<BrowseSearchResults>> {
  try {
    const { input } = await guard(raw, {
      schema: SearchInput,
      limit: { key: "browse-search", max: 60 },
      messages: { invalid_input: "Type at least two characters to search." },
    });
    const { scope: s, query: q } = input;
    const failed = { message: "Search isn't available right now. Try again in a moment." };
    const speakerQuery = q.startsWith("@") ? { xHandle: q.replace(/\s/g, "").toLowerCase(), limit: RESULTS } : { name: q, limit: RESULTS };
    const [podcasts, speakers, nominations] = await Promise.all([
      s === "podcasts" || s === "everything" ? callService(searchPodcasts, { query: q, limit: RESULTS }, (r) => (r.ok ? {} : failed)) : null,
      s === "speakers" || s === "everything" ? callService(searchSpeakers, speakerQuery, (r) => (r.ok ? {} : failed)) : null,
      s === "nominations" || s === "everything"
        ? callService(searchNominations, { query: q, limit: s === "nominations" ? RESULTS : NOMINATIONS }, (r) => (r.ok ? {} : failed))
        : null,
    ]);
    const matched = ((nominations?.data.nominations ?? []) as unknown as Record<string, unknown>[])
      .map(nominationFromSearch)
      .filter((n): n is ExploreNomination => n !== null);
    const voteable = matched.flatMap((n) => (n.nomineeSlug ? [{ id: n.id, pair: { podcastSlug: n.podcastSlug, nomineeSlug: n.nomineeSlug } }] : []));
    const offers = await readPledgeOffers(voteable.map((v) => v.pair));
    const data: BrowseSearchResults = {
      podcasts: ((podcasts?.data.podcasts ?? []) as unknown as Record<string, unknown>[]).map(podcastFromSearch).filter((p): p is BrowsePodcast => p !== null),
      speakers: ((speakers?.data.profiles ?? []) as unknown as Record<string, unknown>[]).map(speakerFromSearch).filter((p): p is BrowseSpeaker => p !== null),
      nominations: matched,
      voteOffers: Object.fromEntries(voteable.map((v) => [v.id, offers.get(offerKey(v.pair)) ?? false])),
    };
    const found = data.podcasts.length + data.speakers.length + data.nominations.length;
    return ok({ data, message: found ? `${found} results for "${q}"` : `Nothing matches "${q}".` });
  } catch (error) {
    return toEnvelope(error);
  }
}

const optional = z.string().trim().max(500).optional();
const PodcastInput = z.object({ podcastName: z.string().trim().min(1).max(200), podcastUrl: optional, reason: z.string().trim().max(2000).optional() });
const SpeakerInput = z.object({
  speakerName: z.string().trim().min(1).max(200),
  xHandle: optional,
  instagramHandle: optional,
  tiktokHandle: optional,
  linkedinHandle: optional,
  redditHandle: optional,
  youtubeHandle: optional,
  reason: z.string().trim().max(2000).optional(),
});

const SUGGESTION_FAILED = "Something went wrong while sending your suggestion. Please try again.";

/** "Suggest a podcast" (`/podcasts`): a `feedbacks` row; the team's Slack message and the capture off the response path. */
export async function suggestPodcast(raw: unknown): Promise<Envelope<{ kind: "podcast" }>> {
  try {
    const guarded = await guard(raw, {
      schema: PodcastInput,
      limit: { key: "/api/v2/podcast-suggestions", max: 5 },
      messages: { invalid_input: "Please enter the name of the podcast you'd like to suggest." },
    });
    const suggestion = guarded.input;
    const from = await requestSender(guarded);
    const reply = await callService(recordPodcastSuggestion, { suggestion, from }, (r) => {
      if (!r.ok) return { message: SUGGESTION_FAILED };
      after(() => postPodcastSuggestion(suggestion, from));
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcasts.suggested, { surface: "podcasts_suggest", has_url: Boolean(suggestion.podcastUrl), has_reason: Boolean(suggestion.reason) }));
      return { data: { kind: "podcast" as const }, message: "Thanks for your suggestion! We'll review it and add the show if it fits." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** "Add a speaker" (`/speakers`): a `feedbacks` row; the team's Slack message and the capture off the response path. */
export async function suggestSpeaker(raw: unknown): Promise<Envelope<{ kind: "speaker" }>> {
  try {
    const guarded = await guard(raw, {
      schema: SpeakerInput,
      limit: { key: "/api/v2/speaker-suggestions", max: 5 },
      messages: { invalid_input: "Please enter the name of the speaker you'd like to add." },
    });
    const suggestion = guarded.input;
    const { speakerName: _name, reason, ...handles } = suggestion;
    const from = await requestSender(guarded);
    const reply = await callService(recordSpeakerSuggestion, { suggestion, from }, (r) => {
      if (!r.ok) return { message: SUGGESTION_FAILED };
      after(() => postSpeakerSuggestion(suggestion, from));
      after(() => captureServerEvent(ANALYTICS_EVENTS.speakers.suggested, { surface: "speakers_suggest", handles: Object.values(handles).filter(Boolean).length, has_reason: Boolean(reason) }));
      return { data: { kind: "speaker" as const }, message: "Thanks! We'll look into adding this speaker." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
