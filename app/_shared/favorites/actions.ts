"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { Db } from "@/db/client";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import {
  addNominationFavorite,
  addPodcastFavorite,
  addSpeakerFavorite,
  getSpeakerFavorite,
  listFavoritePodcasts,
  listSpeakerFavorites,
  removeNominationFavorite,
  removePodcastFavorite,
  removeSpeakerFavorite,
  type FavoritePodcast,
  type SpeakerFavorite,
} from "@/services/favorites";

/**
 * Podcast, speaker and nomination favourites for the App Router islands (the stars, the onboarding
 * pickers, the nomination page's star and the profile's favourites list):
 * the viewer's lists and the writes, over `services/favorites`, each under its own rate limit per
 * fan. The fan is the identity cookie (`auth: "viewer"`); the profile id is never taken from the
 * browser. Writes are captured on the server. Adding a favourite that already is one, or removing
 * one that is not, is success (the services return it as data).
 */

const Limit = z.number().int().min(1).max(50);
const Identifier = z.string().trim().min(1).max(200);
const Source = z.string().trim().min(1).max(60).regex(/^[a-z0-9_:]+$/);
const READ_FAILED = "We couldn't load your favorites.";
const SIGN_IN_TO_SEE = "Please log in to see your favorites.";
const LIST_LIMIT = { max: 60, by: "viewer" } as const;

/** The viewer's favourite podcasts, newest first. */
export async function loadFavoritePodcasts(limit: unknown): Promise<Envelope<{ podcasts: FavoritePodcast[] }>> {
  try {
    const { input, viewer } = await guard(limit, {
      schema: Limit,
      auth: "viewer",
      limit: { key: "/api/v2/podcast-favorites", ...LIST_LIMIT },
      messages: { sign_in: SIGN_IN_TO_SEE, invalid_input: READ_FAILED },
    });
    const reply = await callService(listFavoritePodcasts, { profileId: viewer!.profile_id, limit: input }, (r) =>
      r.ok ? { data: { podcasts: r.data } } : { message: READ_FAILED },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The viewer's favourite speakers, newest first. */
export async function loadFavoriteSpeakers(limit: unknown): Promise<Envelope<{ favorites: SpeakerFavorite[] }>> {
  try {
    const { input, viewer } = await guard(limit, {
      schema: Limit,
      auth: "viewer",
      limit: { key: "/api/v2/kols/favorites/list", ...LIST_LIMIT },
      messages: { sign_in: SIGN_IN_TO_SEE, invalid_input: READ_FAILED },
    });
    const reply = await callService(listSpeakerFavorites, { profileId: viewer!.profile_id, limit: input }, (r) =>
      r.ok ? { data: { favorites: r.data } } : { message: READ_FAILED },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The viewer's favourite row for one speaker (slug or handle), or null when it is not one. */
export async function loadSpeakerFavorite(identifier: unknown): Promise<Envelope<SpeakerFavorite | null>> {
  try {
    const { input, viewer } = await guard(identifier, {
      schema: Identifier,
      auth: "viewer",
      limit: { key: "/api/v2/kols/favorites/list", ...LIST_LIMIT },
      messages: { sign_in: SIGN_IN_TO_SEE, invalid_input: "We couldn't load this favorite." },
    });
    const reply = await callService(getSpeakerFavorite, { profileId: viewer!.profile_id, identifier: input }, (r) =>
      r.ok ? {} : { message: "We couldn't load this favorite." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const PodcastFavoriteInput = z.object({
  podcastId: z.string().uuid(),
  favorite: z.boolean(),
  podcastName: z.string().max(300).optional(),
  source: Source,
});

const PODCAST_FAILED = "Failed to update favorite status. Please try again.";

/** A podcast favourited or unfavourited. Already in the state asked for is success. */
export async function setPodcastFavorite(raw: unknown): Promise<Envelope<{ favorited: boolean }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: PodcastFavoriteInput,
      auth: "viewer",
      limit: { key: "/api/v2/podcasts/favorites", max: 30, by: "viewer" },
      messages: { sign_in: "Please log in to favorite podcasts.", invalid_input: PODCAST_FAILED },
    });
    const { podcastId, favorite, podcastName, source } = input;
    const action = favorite ? "add" : "remove";
    const target = { profileId: viewer!.profile_id, podcastId };
    const write = async (db: Db, t: typeof target) => {
      if (favorite) await addPodcastFavorite(db, t);
      else await removePodcastFavorite(db, t);
      return { favorited: favorite };
    };
    const reply = await callService(write, target, (r) => {
      if (!r.ok) {
        after(() => captureServerEvent(ANALYTICS_EVENTS.podcasts.favoriteFail, { podcast_id: podcastId, action, error: r.error.code, source }));
        return { message: PODCAST_FAILED };
      }
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcasts.favoriteToggle, { podcast_id: podcastId, podcast_name: podcastName, action, source }));
      return { message: favorite ? "Podcast added to your favorites." : "Podcast removed from your favorites." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const SpeakerFavoriteInput = z.object({
  identifier: Identifier,
  favorite: z.boolean(),
  comment: z.string().trim().max(1000).optional(),
  source: Source,
});

/** A speaker favourited or unfavourited (slug or handle). Already in the state asked for is success. */
export async function setSpeakerFavorite(raw: unknown): Promise<Envelope<SpeakerFavorite | null>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: SpeakerFavoriteInput,
      auth: "viewer",
      limit: { key: "/api/v2/kols/favorites", max: 30, by: "viewer" },
      messages: { sign_in: "Please log in to favorite speakers.", invalid_input: "Couldn't update your favorites. Please try again." },
    });
    const { identifier, favorite, comment, source } = input;
    const action = favorite ? "add" : "remove";
    const ref = { profileId: viewer!.profile_id, identifier };
    const write = async (db: Db, r: typeof ref): Promise<SpeakerFavorite | null> =>
      favorite ? (await addSpeakerFavorite(db, { ...r, comment })).favorite : (await removeSpeakerFavorite(db, r)).favorite;
    const reply = await callService(write, ref, (r) => {
      if (!r.ok) {
        if (r.error.code === "not_found") return { message: "We couldn't find that speaker." };
        return { message: favorite ? "Failed to favorite speaker." : "Failed to unfavorite speaker." };
      }
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.speakers.favoriteToggle, {
          action,
          speaker_id: r.data?.speaker_profile_id ?? null,
          speaker_x_handle: r.data?.x_handle ?? null,
          x_handle: identifier,
          source,
        }),
      );
      return { message: favorite ? "Added to your favorite speakers" : "Removed from your favorite speakers" };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const NominationFavoriteInput = z.object({
  podcastId: z.string().uuid(),
  /** The nominee's slug or handle. */
  identifier: Identifier,
  /** The nominee's profile id, when the page has it: the write skips the slug lookup. */
  nomineeProfileId: z.string().uuid().optional(),
  favorite: z.boolean(),
  source: Source,
});

/** A nomination starred or unstarred. Already in the state asked for is success. */
export async function setNominationFavorite(raw: unknown): Promise<Envelope<{ favorited: boolean }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: NominationFavoriteInput,
      auth: "viewer",
      limit: { key: "/api/v2/nominations/favorites", max: 30, by: "viewer" },
      messages: { sign_in: "Please log in to favorite nominations.", invalid_input: "Couldn't update your favorites." },
    });
    const { podcastId, identifier, nomineeProfileId, favorite, source } = input;
    const action = favorite ? "add" : "remove";
    const ref = { profileId: viewer!.profile_id, podcastId, identifier, nomineeProfileId };
    const write = async (db: Db, r: typeof ref) => {
      if (favorite) await addNominationFavorite(db, r);
      else await removeNominationFavorite(db, r);
      return { favorited: favorite };
    };
    const reply = await callService(write, ref, (r) => {
      if (!r.ok) return { message: favorite ? "Couldn't favorite this nomination. Please try again." : "Couldn't remove this favorite. Please try again." };
      after(() => captureServerEvent(ANALYTICS_EVENTS.nominations.favoriteToggle, { action, podcast_id: podcastId, nominee_identifier: identifier, source }));
      return { message: favorite ? "Nomination added to your favorites" : "Nomination removed from your favorites" };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
