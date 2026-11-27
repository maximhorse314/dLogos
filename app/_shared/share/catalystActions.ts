"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { CatalystResearchTriggerStatus } from "@/constants/catalystResearch";
import { reportError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { addCatalystByHandle, readPairCatalysts, removeAddedCatalyst, requestCatalystResearch, type NominationCatalyst } from "@/services/catalysts";
import { submitCatalystResearch } from "@/services/opsRunner";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { CATALYST_ADDERS } from "@/constants/catalystResearch";
import { captureServerEvent } from "@/lib/analytics/server";

/**
 * THE SHARE STEP'S CATALYST TAGS (docs/features/nominations-discovery/architecture-catalyst-research.md):
 * ask for research when a nomination needs people to tag, and re-read its catalysts every few
 * seconds while the run lasts (the nominate flow's rally step, Spin and Swipe). Public: no sign-in.
 * A nomination is named by the show's id and the guest's profile slug.
 *
 * Adding one by X handle (the rally step's +) is on the caller's access token, for the roles in
 * `CATALYST_ADDERS` (`guard`'s `role`, CLAUDE.md §3 rule 19). Meant to be public; for now a dLogos address, the
 * show's managers and its hosts (the engineer's call, 2026-10-21).
 */

const Pair = z.object({ podcastId: z.string().uuid(), nominee: z.string().trim().min(1).max(200) });
const CATALYSTS_ROUTE = "/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts";

/** The nomination's catalysts and the research run's status (`running` keeps the poll going). */
export async function loadPairCatalystsAction(raw: unknown): Promise<Envelope<{ catalysts: NominationCatalyst[]; researchStatus: string | null }>> {
  try {
    const { input } = await guard(raw, { schema: Pair, limit: { key: CATALYSTS_ROUTE, max: 60 }, messages: { invalid_input: "Couldn't find that nomination." } });
    const reply = await callService(readPairCatalysts, input, (r) => (r.ok ? {} : { message: "Couldn't load the people to tag." }));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * "A fan reached the share step: research catalysts if this nomination needs them." The spending
 * bound is the database (one run per nomination, a daily cap); a claimed run goes to ops-runner
 * after the response. A failure never affects the fan's share: the client reads it as "no pills".
 */
export async function requestCatalystResearchAction(raw: unknown): Promise<Envelope<{ status: CatalystResearchTriggerStatus }>> {
  try {
    const { input } = await guard(raw, { schema: Pair, limit: { key: `${CATALYSTS_ROUTE}/research`, max: 30 }, messages: { invalid_input: "Couldn't find that nomination." } });
    const reply = await callService(requestCatalystResearch, input, (r) => {
      if (!r.ok) return { message: r.error.code === "nomination_not_found" ? "Couldn't find that nomination." : "Couldn't look for people to tag right now." };
      if (r.data.status === "claimed") {
        const job = { podcast_id: input.podcastId, nominee_profile_id: r.data.nomineeProfileId };
        after(() => submitCatalystResearch(job).catch((error: unknown) => reportError(error, { where: "catalyst research: submit", ...job })));
      }
      return { data: { status: r.data.status } };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const HandleInput = Pair.extend({ handle: z.string().trim().regex(/^@?[A-Za-z0-9_]{1,15}$/) });
const ADD_REFUSALS = {
  sign_in: "Sign in again to add people to tag.",
  forbidden: "Only the show's hosts can add people to tag for now.",
  invalid_input: "Enter their X handle, like @name.",
};

/** The sentence for an add the service refused, naming the handle where it helps. */
function addRefusal(code: string, handle: string): string | undefined {
  if (code === "x_account_not_found") return `We couldn't find ${handle} on X. Check the handle.`;
  if (code === "x_unavailable") return `We couldn't reach X to check ${handle}. Try again in a minute.`;
  if (code === "nomination_not_found") return "Couldn't find that nomination.";
  return undefined;
}

/** Add the person behind an X handle to the nomination's catalysts; their row comes back for the pill. */
export async function addCatalystAction(rawToken: unknown, raw: unknown): Promise<Envelope<{ catalyst: NominationCatalyst | null; added: boolean }>> {
  try {
    const { input, admin } = await guard(raw, {
      schema: HandleInput,
      auth: "hub",
      token: rawToken,
      role: { allow: CATALYST_ADDERS, podcastId: (i) => i.podcastId },
      limit: { key: `${CATALYSTS_ROUTE}/add`, max: 30 },
      messages: ADD_REFUSALS,
    });
    const handle = `@${input.handle.replace(/^@/, "").toLowerCase()}`;
    const reply = await callService(addCatalystByHandle, { podcastId: input.podcastId, nominee: input.nominee, handle, addedByUserId: admin!.userId }, (r) => {
      if (!r.ok) return { message: addRefusal(r.error.code, handle) };
      const made = r.data.madePerson;
      if (made) {
        after(async () => {
          const { indexPerson } = await import("@/services/search");
          await indexPerson(made).catch((error: unknown) => reportError(error, { where: "catalyst add: index person" }));
        });
      }
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.catalyst.added, {
          catalyst_id: r.data.catalystId,
          podcast_id: input.podcastId,
          handle: r.data.person.handle ?? handle,
          added: r.data.added,
          surface: "rally",
        }),
      );
      return {
        data: { catalyst: r.data.catalyst, added: r.data.added },
        message: r.data.added ? `Added ${r.data.person.handle ?? handle}. Everyone sees them within 5 minutes.` : `${r.data.person.handle ?? handle} is already on the list.`,
      };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const RemoveInput = z.object({ podcastId: z.string().uuid(), catalystId: z.string().uuid() });

/** Take back a catalyst the caller added with the + (their own plain add; anything else is the Admin Hub's). */
export async function removeAddedCatalystAction(rawToken: unknown, raw: unknown): Promise<Envelope<{ catalystId: string }>> {
  try {
    const { input, admin } = await guard(raw, {
      schema: RemoveInput,
      auth: "hub",
      token: rawToken,
      role: { allow: CATALYST_ADDERS, podcastId: (i) => i.podcastId },
      limit: { key: `${CATALYSTS_ROUTE}/add`, max: 30 },
      messages: { ...ADD_REFUSALS, invalid_input: "That catalyst is not valid." },
    });
    const reply = await callService(removeAddedCatalyst, { catalystId: input.catalystId, removedByUserId: admin!.userId }, (r) => {
      if (!r.ok) {
        return {
          message:
            r.error.code === "forbidden"
              ? "You can remove only people you added here. Others are removed in the Admin Hub."
              : r.error.code === "catalyst_not_found"
                ? "They were already removed."
                : "Couldn't remove them. Please try again.",
        };
      }
      after(() => captureServerEvent(ANALYTICS_EVENTS.catalyst.removed, { catalyst_id: r.data.catalystId, podcast_id: input.podcastId, surface: "rally" }));
      return { message: "Removed." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
