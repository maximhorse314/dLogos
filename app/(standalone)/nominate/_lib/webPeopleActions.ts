"use server";

import { headers } from "next/headers";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { callerHash, searchWebPeople, type CachedWebPerson } from "@/services/webPeopleSearch";

const WebQuery = z.string().trim().min(2).max(80);

/**
 * "From the web": the people search behind the picker's web lane, under the web-people route's
 * rules (its rate limit, the per-caller and platform caps, `services/webPeopleSearch`). Read-only:
 * a profile is minted only when the fan votes (`castVoteAction`).
 */
export async function searchWebPeopleAction(raw: unknown): Promise<Envelope<{ people: CachedWebPerson[]; searchId: string }>> {
  try {
    const { input: query } = await guard(raw, {
      schema: WebQuery,
      limit: { key: "/api/v2/search/web-people", max: 15 },
      messages: { invalid_input: "Please enter at least 2 characters to search." },
    });
    const ip = (await headers()).get("x-forwarded-for");
    const reply = await callService(searchWebPeople, { query, surface: "nominate", callerHash: callerHash(ip), callerTier: "app" }, (r) => {
      if (!r.ok) return { message: r.error.code === "web_people_search_caller_cap" ? "You have used your web searches for today. This resets at 00:00 UTC." : undefined };
      return { data: { people: r.data.people, searchId: r.data.search_id } };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
