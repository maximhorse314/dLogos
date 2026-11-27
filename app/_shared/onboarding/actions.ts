"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { listPodcastCardsBySlug } from "@/services/podcasts";
import { AppError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import {
  listPodcastsByVotes,
  listSpeakersByVotes,
  listSpeakersForShows,
} from "@/services/discovery";
import { listPickRooms } from "@/services/spin";
import { loadSwipeDeckFor } from "@/app/_shared/sections/play/load";
import { picksFirst } from "@/lib/swipe/swipeLogic";
import type { SwipeDeckData, SwipeRoomData } from "@/lib/swipe/types";
import { toKolCard, toPodcastCard, toShowSpeakerCard } from "@/app/_shared/lib/rankedShapes";
import type { Podcast } from "@/interfaces/podcast";
import type { KOL } from "@/interfaces/kol";

/**
 * The onboarding podcast / speaker grids: every nominated show and person, most signatures first
 * (`services/discovery` `listPodcastsByVotes` / `listSpeakersByVotes`; a hidden nomination is in no
 * count, in SQL). The grids load the next page as the fan scrolls, so a page reads only its own rows
 * of the ranking (`offset`), plus one to know whether more follow.
 */

export interface OnboardingPage<T> {
  rows: T[];
  hasMore: boolean;
}

const PageInput = z.object({ page: z.number().int().min(1).max(500), limit: z.number().int().min(1).max(24) });

/** What a page asks the ranking for: its own rows, and one more to know whether another page follows. */
const pageRead = ({ page, limit }: z.infer<typeof PageInput>) => ({ limit: limit + 1, offset: (page - 1) * limit });

const pageOf = <R, T>(rows: R[], { limit }: z.infer<typeof PageInput>, project: (row: R) => T): OnboardingPage<T> => ({
  rows: rows.slice(0, limit).map(project),
  hasMore: rows.length > limit,
});

/** One page of the onboarding podcast grid. */
export async function loadOnboardingPodcasts(raw: unknown): Promise<Envelope<OnboardingPage<Podcast>>> {
  try {
    const { input } = await guard(raw, { schema: PageInput, limit: { key: "/api/v2/podcasts", max: 60 } });
    const reply = await callService(listPodcastsByVotes, pageRead(input), (r) =>
      r.ok ? { data: pageOf(r.data, input, toPodcastCard) } : { message: "Podcasts aren't available right now." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** One page of the onboarding speaker grid. */
export async function loadOnboardingSpeakers(raw: unknown): Promise<Envelope<OnboardingPage<KOL>>> {
  try {
    const { input } = await guard(raw, { schema: PageInput, limit: { key: "/api/v2/kols", max: 60 } });
    const reply = await callService(listSpeakersByVotes, pageRead(input), (r) =>
      r.ok ? { data: pageOf(r.data, input, toKolCard) } : { message: "Speakers aren't available right now." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ShowsInput = z.object({ podcastIds: z.array(z.string().trim().min(1).max(100)).max(50) });

/**
 * The top of the onboarding speaker grid: the people nominated on the shows the fan just picked,
 * most signatures on those shows first, each card counting the person's votes on every show
 * (`services/discovery` `listSpeakersForShows`). The site-wide grid follows them on the page.
 */
export async function loadSpeakersFromShows(raw: unknown): Promise<Envelope<KOL[]>> {
  try {
    const { input } = await guard(raw, { schema: ShowsInput, limit: { key: "/api/v2/kols", max: 60 } });
    const reply = await callService(listSpeakersForShows, { podcastIds: input.podcastIds, limit: 18 }, (r) =>
      r.ok ? { data: r.data.map(toShowSpeakerCard) } : { message: "Speakers aren't available right now." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * A show picked from search, its counts filled in (search results lack them): `services/podcasts`
 * `listPodcastCardsBySlug` (distinct nominees and every signature). Best-effort for the picker.
 */
export async function loadPodcastTotals(raw: unknown): Promise<Envelope<{ nominations_count: number; votes_count: number }>> {
  try {
    const { input } = await guard(raw, {
      schema: z.string().trim().min(1).max(300),
      limit: { key: "/api/v2/podcasts", max: 60 },
      messages: { invalid_input: "That show couldn't be found." },
    });
    const { data: cards } = await callService(listPodcastCardsBySlug, { slugs: [input] }, (r) => (r.ok ? {} : { message: "That show couldn't be found." }));
    const card = cards[input];
    if (!card) {
      const missing = new AppError("not_found");
      missing.userMessage = "That show couldn't be found.";
      throw missing;
    }
    return ok({ data: { nominations_count: card.nominees, votes_count: card.votes } });
  } catch (error) {
    return toEnvelope(error);
  }
}

const DeckInput = z.object({
  podcastIds: z.array(z.string().trim().min(1).max(100)).max(200),
  xHandles: z.array(z.string().trim().min(1).max(100)).max(200),
});

/**
 * Onboarding's last step, a swipe deck: the nominations matched to the fan's picks first (`listPickRooms`, pairings of
 * a picked show and a picked person on top), then the rest of the site's deck (`loadSwipeDeckFor`, cached, hidden
 * nominations out), so the fan can keep voting past their matches. A failed match read leaves the site's deck; a
 * failed site read leaves the matches; both failing is an error the step says out loud.
 */
export async function loadOnboardingSwipeDeck(raw: unknown): Promise<Envelope<SwipeDeckData>> {
  try {
    const { input } = await guard(raw, {
      schema: DeckInput,
      limit: { key: "/api/v2/nominations/recommended", max: 60 },
      messages: { invalid_input: "Couldn't load nominations." },
    });
    const [picked, site] = await Promise.all([
      callService(listPickRooms, { podcastIds: input.podcastIds, xHandles: input.xHandles, limit: 30 }).then(
        (r) => r.data,
        (): SwipeRoomData[] => [],
      ),
      loadSwipeDeckFor(null, null),
    ]);
    if (!site && picked.length === 0) {
      const unavailable = new AppError("internal");
      unavailable.userMessage = "Nominations aren't available right now.";
      throw unavailable;
    }
    return ok({ data: { rooms: picksFirst(picked, site?.rooms ?? []), asOf: site?.asOf ?? new Date().toISOString() } });
  } catch (error) {
    return toEnvelope(error);
  }
}
