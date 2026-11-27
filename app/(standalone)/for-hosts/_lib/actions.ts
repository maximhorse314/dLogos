"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { searchPodcasts } from "@/services/search";
import { renderableImage } from "@/lib/images/renderable";
import { podcastActivity } from "@/app/_shared/lib/showcase";
import type { ShowHit } from "./types";

/** The search shows five results; nothing asks for more. */
const RESULT_LIMIT = 5;
const Query = z.string().trim().min(2).max(100);

/**
 * "Find your show": one typed query (debounced by the island). `services/search` `searchPodcasts`,
 * each show with its fan activity (votes and guests, `services/discovery`). A show whose activity
 * could not be read carries none, so its row says nothing rather than "0 votes". Under the
 * typeahead route's limit.
 */
export async function findShows(raw: unknown): Promise<Envelope<ShowHit[]>> {
  try {
    const { input: query } = await guard(raw, {
      schema: Query,
      limit: { key: "/api/v2/podcasts", max: 60 },
      messages: { invalid_input: "Type at least two characters to search." },
    });
    const { data: rows } = await callService(searchPodcasts, { query, limit: RESULT_LIMIT }, (r) =>
      r.ok
        ? {
            data: r.data.podcasts.map(
              (row): ShowHit => ({
                id: row.id,
                name: row.name || "Untitled podcast",
                slug: row.slug,
                image: renderableImage(row.image_url ?? null, "show"),
                episodes: Number(row.total_episodes_count) > 0 ? Number(row.total_episodes_count) : null,
                activity: null,
              }),
            ),
          }
        : { message: "Search is not answering right now. Try again in a moment." },
    );
    const activity = rows.length ? await podcastActivity(rows.map((r) => r.id)).catch(() => null) : null;
    const hits = rows.map((row) => {
      const a = activity?.get(row.id);
      return { ...row, activity: a ? { votes: a.votes, nominations: a.nominations } : null };
    });
    return ok({ data: hits, message: hits.length ? `${hits.length} shows found` : `No shows match "${query}".` });
  } catch (error) {
    return toEnvelope(error);
  }
}
