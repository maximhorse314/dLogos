/**
 * Candidate card data, LIVE, for the Admin Hub's card gallery (`components/admin/hub/data/live.ts`):
 * a picked entity's counts, voters and extras, read on the server through the hub's facts actions
 * (`app/_shared/admin/shareFactsActions.ts` over `services/shareCards`). Every count comes from the
 * database or stays null, never 0. A read that fails answers the empty shape, so its families are
 * withheld with their reasons rather than drawn hollow.
 */

import { getFEAccessToken } from "@/utils/auth";
import { LIVE_MOMENTUM_WINDOW_DAYS } from "@/lib/share-templates/config";
import {
  hubNominationCardAction,
  hubNominationExtrasAction,
  hubPodcastCardAction,
  hubSpeakerCardAction,
  hubSpeakerMomentumAction,
} from "@/app/_shared/admin/shareFactsActions";
import type { NominationCardData, PodcastCardData, SpeakerCardData, SpeakerMomentumData } from "@/lib/share-templates/shared/types";
import { EMPTY_EXTRAS, type NominationExtras } from "./extras";

export { LIVE_MOMENTUM_WINDOW_DAYS, EMPTY_EXTRAS, type NominationExtras };

export interface PickedPodcast {
  id: string;
  name: string;
  image: string | null;
}

export interface PickedSpeaker {
  /** The person's profile id. */
  id: string;
  name: string;
  image: string | null;
}

export interface PickedNomination {
  podcastId: string;
  podcastName: string;
  podcastImage: string | null;
  /** The nominee's profile id. */
  nomineeProfileId: string;
  guestName: string;
  guestImage: string | null;
}

/** The action's data, or null when it refused or failed (the caller answers its empty shape). */
async function read<T>(call: (token: string | null) => Promise<{ success: boolean; data: T | null }>): Promise<T | null> {
  try {
    const reply = await call(await getFEAccessToken());
    return reply.success ? reply.data : null;
  } catch {
    return null;
  }
}

export async function loadPodcastCard(pick: PickedPodcast): Promise<PodcastCardData> {
  const card = await read((token) => hubPodcastCardAction(token, pick));
  return card ?? { podcast: { name: pick.name, imageUrl: pick.image }, nominationsCount: null, votesTotal: null, topGuests: [], recentVoters: [] };
}

export async function loadSpeakerCard(pick: PickedSpeaker): Promise<SpeakerCardData> {
  const card = await read((token) => hubSpeakerCardAction(token, { id: pick.id, name: pick.name, image: pick.image }));
  return card ?? { speaker: { name: pick.name, imageUrl: pick.image }, showsCount: null, votesTotal: null, topShows: [], recentVoters: [] };
}

export async function loadSpeakerMomentum(pick: PickedSpeaker, windowDays: number): Promise<SpeakerMomentumData> {
  const momentum = await read((token) => hubSpeakerMomentumAction(token, { id: pick.id, name: pick.name, image: pick.image, windowDays }));
  return (
    momentum ?? { speaker: { name: pick.name, imageUrl: pick.image }, windowDays, votesInWindow: null, votesTotal: null, showsCount: null, topShowsInWindow: [] }
  );
}

export async function loadNominationCard(pick: PickedNomination): Promise<NominationCardData> {
  const card = await read((token) => hubNominationCardAction(token, pick));
  return card ?? { guest: { name: pick.guestName, imageUrl: pick.guestImage }, podcast: { name: pick.podcastName, imageUrl: pick.podcastImage }, votes: null, recentVoters: [] };
}

export async function loadNominationExtras(pick: PickedNomination): Promise<NominationExtras> {
  return (await read((token) => hubNominationExtrasAction(token, { podcastId: pick.podcastId, nomineeProfileId: pick.nomineeProfileId }))) ?? EMPTY_EXTRAS;
}
