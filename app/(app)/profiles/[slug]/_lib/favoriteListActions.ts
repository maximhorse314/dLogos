"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { KOL } from "@/interfaces/kol";
import type { Podcast } from "@/interfaces/podcast";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listKols, listPodcastsByVotes } from "@/services/discovery";
import { toKolCard, toPodcastCard } from "@/app/_shared/lib/rankedShapes";

/**
 * The owner's add-a-favorite dialogs' default lists, read when a dialog opens (the typed search
 * stays on the GET typeaheads): the most-nominated shows, and the KOLs by audience and by votes
 * (`services/discovery`). Under the retired `/api/v2/kols` and the podcasts route's limits.
 */

const LIST_SIZE = 10;
const KOL_LIST = 50;
const Empty = z.object({}).strict();

export async function loadFavoritePodcastChoices(raw: unknown): Promise<Envelope<Podcast[]>> {
  try {
    await guard(raw ?? {}, { schema: Empty, limit: { key: "/api/v2/podcasts", max: 60 } });
    const reply = await callService(listPodcastsByVotes, { limit: LIST_SIZE }, (r) =>
      r.ok ? { data: r.data.map(toPodcastCard) } : { message: "Podcasts aren't available right now." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function loadFavoriteSpeakerChoices(raw: unknown): Promise<Envelope<{ trending: KOL[]; nominated: KOL[] }>> {
  try {
    await guard(raw ?? {}, { schema: Empty, limit: { key: "/api/v2/kols", max: 60 } });
    const failed = { message: "Speakers aren't available right now." };
    const [trending, nominated] = await Promise.all([
      callService(listKols, { sort: "popularity", limit: KOL_LIST }, (r) => (r.ok ? { data: r.data.map(toKolCard) } : failed)),
      callService(listKols, { sort: "votes", limit: KOL_LIST }, (r) => (r.ok ? { data: r.data.map(toKolCard) } : failed)),
    ]);
    return ok({ data: { trending: trending.data, nominated: nominated.data } });
  } catch (error) {
    return toEnvelope(error);
  }
}
