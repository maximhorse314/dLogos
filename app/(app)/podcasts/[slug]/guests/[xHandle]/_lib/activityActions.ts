"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { readActivitySwap } from "@/services/nominations";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { readSessionViewer } from "@/app/_shared/lib/viewer/session";
import type { GlobalActivity } from "@/lib/activity/types";
import { buildBoostDialogRows, buildPledgeDialogRows, type BoostRow, type PledgeActivityRow } from "./chironActivities";
import { seesHiddenNomination } from "./liveModel";

/**
 * "View all activity"'s nomination-specific rows (boosts + pledges, which the global feed doesn't
 * carry), read when the dialog opens instead of shipped as JSON on the trigger with every page:
 * `guard` (a per-IP limit, the pair's ids and the labels the trigger carries) → ONE statement
 * (`services/nominations` `readActivitySwap`: the boost list, the publishable pledge activity and the
 * pair's gate) → the dialog's rows. A pair with no nomination, or a hidden one this viewer may not
 * see, has none; the boosts follow the show's switch and the pledges the nomination's. The labels
 * only word this client's own rows.
 */

export interface ActivityDialogRows {
  boosts: GlobalActivity[];
  pledges: GlobalActivity[];
}

const NONE: ActivityDialogRows = { boosts: [], pledges: [] };
const PLEDGE_ROWS = 10;
const Slug = z.string().trim().min(1).max(200);
const Label = z.string().max(300).nullish();

const ActivityInput = z.object({
  podcastId: z.string().uuid(),
  nomineeProfileId: z.string().uuid(),
  podcastSlug: Slug,
  nomineeSlug: Slug,
  podcastName: Label,
  guestName: Label,
  xHandle: z.string().max(100).nullish(),
});

export async function loadActivityDialogRows(raw: unknown): Promise<Envelope<ActivityDialogRows>> {
  try {
    const { input } = await guard(raw, {
      schema: ActivityInput,
      limit: { key: "nomination-activity-dialog", max: 60 },
      messages: { invalid_input: "We couldn't load this activity." },
    });
    const ids = { podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId };
    const { data } = await callService(readActivitySwap, { ids, limits: { boosts: NOMINATION_PAGE_LIMITS.boostList, pledges: PLEDGE_ROWS } });
    const { gate } = data;
    if (!gate || (gate.hidden && !(await seesHiddenNomination(ids.podcastId, await readSessionViewer())))) return ok({ data: NONE });
    const ctx = {
      guestName: input.guestName ?? "",
      targetHandle: input.xHandle || input.nomineeSlug,
      podcastName: input.podcastName ?? null,
      podcastSlug: input.podcastSlug,
    };
    return ok({
      data: {
        boosts: buildBoostDialogRows(data.data.boosting.boosts as BoostRow[], ctx),
        pledges: gate.moneyFlagGates.pledged ? buildPledgeDialogRows(data.data.pledges as PledgeActivityRow[], ctx) : [],
      },
    });
  } catch (error) {
    return toEnvelope(error);
  }
}
