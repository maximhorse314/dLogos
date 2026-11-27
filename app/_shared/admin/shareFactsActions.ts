"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { podcastCardFacts, speakerCardFacts, speakerMomentumFacts } from "@/services/shareCards/boards";
import { nominationCardFacts, nominationExtras } from "@/services/shareCards/hubFacts";
import type { NominationExtras } from "@/lib/share-templates/data/extras";
import type { NominationCardData, PodcastCardData, SpeakerCardData, SpeakerMomentumData } from "@/lib/share-templates/shared/types";
import { HUB_MESSAGES } from "./guard";

/**
 * THE ADMIN HUB'S CARD-GALLERY FACTS (`lib/share-templates/data/liveData.ts`, the hub's live data
 * source): the counts, voters and extras the gallery previews every family with, read on the server
 * from `services/shareCards` (over `services/nominations`, `votes`, `topics`). Public facts, so any
 * hub caller (`auth: "hub"`) may read them; ids in, every count from the database. One budget for
 * the gallery's reads: a page opens three or four of these at once.
 */

const id = z.string().uuid();
const name = z.string().trim().max(200);
const image = z.string().trim().max(2000).nullable();
const LIMIT = { key: "action:hub-share-facts", max: 120, by: "viewer" } as const;
const FAILED = "This page's card facts could not be read. Reload and try again.";

const PodcastPick = z.object({ id, name, image });
const SpeakerPick = z.object({ id, name, image });
const MomentumPick = SpeakerPick.extend({ windowDays: z.number().int().min(1).max(365) });
const NominationPick = z.object({ podcastId: id, nomineeProfileId: id, podcastName: name, podcastImage: image, guestName: name, guestImage: image });

/** A show's board for its card families. */
export async function hubPodcastCardAction(token: unknown, raw: unknown): Promise<Envelope<PodcastCardData>> {
  try {
    const { input } = await guard(raw, { schema: PodcastPick, auth: "hub", token, limit: LIMIT, messages: HUB_MESSAGES });
    return ok(await callService(podcastCardFacts, input, (r) => (r.ok ? {} : { message: FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** A person's shows for their card families. */
export async function hubSpeakerCardAction(token: unknown, raw: unknown): Promise<Envelope<SpeakerCardData>> {
  try {
    const { input } = await guard(raw, { schema: SpeakerPick, auth: "hub", token, limit: LIMIT, messages: HUB_MESSAGES });
    return ok(await callService(speakerCardFacts, input, (r) => (r.ok ? {} : { message: FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** A person's windowed momentum for the momentum family. */
export async function hubSpeakerMomentumAction(token: unknown, raw: unknown): Promise<Envelope<SpeakerMomentumData>> {
  try {
    const { input } = await guard(raw, { schema: MomentumPick, auth: "hub", token, limit: LIMIT, messages: HUB_MESSAGES });
    return ok(await callService(speakerMomentumFacts, input, (r) => (r.ok ? {} : { message: FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** A nomination's count and newest voters. */
export async function hubNominationCardAction(token: unknown, raw: unknown): Promise<Envelope<NominationCardData>> {
  try {
    const { input } = await guard(raw, { schema: NominationPick, auth: "hub", token, limit: LIMIT, messages: HUB_MESSAGES });
    return ok(await callService(nominationCardFacts, input, (r) => (r.ok ? {} : { message: FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** A nomination's inventory extras: fans' words, the top question, the first catalyst. */
export async function hubNominationExtrasAction(token: unknown, raw: unknown): Promise<Envelope<NominationExtras>> {
  try {
    const { input } = await guard(raw, { schema: NominationPick.pick({ podcastId: true, nomineeProfileId: true }), auth: "hub", token, limit: LIMIT, messages: HUB_MESSAGES });
    return ok(await callService(nominationExtras, input, (r) => (r.ok ? {} : { message: FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}
