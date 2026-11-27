"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { searchSpeakers } from "@/services/search";
import { speakerFromSearch } from "@/app/_shared/lib/searchRows";
import { speakerTotals } from "@/app/_shared/lib/showcase";
import { matchesQuery } from "./search";
import type { SpeakerHit } from "./types";

/** People shown, and people asked for: the relevance gate drops the ones the query does not name. */
const RESULT_LIMIT = 5;
const FETCH_LIMIT = 12;
const Query = z.string().trim().min(2).max(100);

/**
 * "Find your page": one typed query (debounced by the island). `services/search` `searchSpeakers`
 * (it never creates a profile), kept to the people the query names (`matchesQuery`), each with
 * their votes and shows (`services/discovery`). A person whose counts could not be read carries
 * none, so the row says nothing rather than "no nominations". Under the typeahead route's limit.
 */
export async function findSpeakers(raw: unknown): Promise<Envelope<SpeakerHit[]>> {
  try {
    const { input: query } = await guard(raw, {
      schema: Query,
      limit: { key: "/api/v2/profiles/search", max: 60 },
      messages: { invalid_input: "Type at least two characters to search." },
    });
    const { data: people } = await callService(searchSpeakers, { name: query, limit: FETCH_LIMIT }, (r) =>
      r.ok
        ? {
            data: (r.data.profiles as unknown as Record<string, unknown>[])
              .map(speakerFromSearch)
              .flatMap((sp) => (sp && sp.slug ? [{ id: sp.id, name: sp.name, slug: sp.slug, handle: sp.xHandle, image: sp.image }] : []))
              .filter((hit) => matchesQuery(hit, query))
              .slice(0, RESULT_LIMIT),
          }
        : { message: "Search is not answering right now. Try again in a moment." },
    );
    const totals = people.length ? await speakerTotals(people.map((p) => p.id)).catch(() => null) : null;
    const hits: SpeakerHit[] = people.map((p) => {
      const t = totals?.get(p.id);
      return { ...p, facts: totals ? { votes: t?.votes ?? 0, shows: t?.shows ?? 0 } : null };
    });
    return ok({ data: hits, message: hits.length ? `${hits.length} people found` : `Nobody matches "${query}".` });
  } catch (error) {
    return toEnvelope(error);
  }
}
