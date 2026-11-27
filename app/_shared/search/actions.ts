"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { indexPerson } from "@/services/search";
import { mintPersonFromPick, type CreateFromWebData } from "@/services/webPeopleSearch";

const MintInput = z.object({
  searchId: z.string().uuid(),
  personKey: z.string().min(8).max(64),
  force: z.boolean().optional(),
  /** Where the pick was made, on its analytics event. */
  surface: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/),
});

/**
 * A web-search pick becomes a `profiles` row (`services/webPeopleSearch` `mintPersonFromPick`): the
 * search panel's "Add to dLogos". `existing_candidates` comes back as data (the panel offers them);
 * a real create is captured on the server (`web_people_search:nominee_created`). Under the retired
 * `/api/v2/profiles/from-web-search` route's limit.
 */
export async function mintWebPersonAction(raw: unknown): Promise<Envelope<CreateFromWebData>> {
  try {
    const { input } = await guard(raw, { schema: MintInput, limit: { key: "/api/v2/profiles/from-web-search", max: 10 } });
    const reply = await callService(mintPersonFromPick, { searchId: input.searchId, personKey: input.personKey, force: input.force }, (r) => {
      if (!r.ok) return { message: r.error.code === "internal" ? "Couldn't add that person right now. Please try again." : undefined };
      const profile = r.data.profile;
      if (r.data.created && profile) {
        after(() => indexPerson(profile));
        after(() =>
          captureServerEvent(ANALYTICS_EVENTS.webPeopleSearch.nomineeCreated, { surface: input.surface, person_key: input.personKey, has_x_handle: Boolean(profile.x_handle) }),
        );
      }
      const message = r.data.existing_candidates?.length
        ? "We found existing profiles that may match."
        : r.data.created
          ? "Added to dLogos. You can nominate them now."
          : "They're already on dLogos.";
      return { message };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
