import type { Db } from "@/db/client";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { readPledgeRow, type PledgeRowData } from "./contract";
import { pledgeRefusal } from "./refusal";

/**
 * The opening of every backer write that SAVES (affirm, renew, re-affirm, reactivate): saving must
 * be on (charging is not consulted: nothing here moves money), and the pledge must be the caller's
 * own (an id in a URL is not an authorization). The row comes back in the engine's shape.
 */
export async function ownPledgeForWrite(db: Db, pledgeId: string, profileId: string): Promise<PledgeRowData> {
  const { savingEnabled } = await getPledgeGating(db);
  if (!savingEnabled) throw pledgeRefusal("pledge_saving_disabled");
  const pledge = await readPledgeRow(db, { pledgeId, backerId: profileId });
  if (!pledge) throw pledgeRefusal("pledge_not_found");
  return pledge;
}
