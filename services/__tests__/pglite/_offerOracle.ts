// The pledge offer's facts by the one-pair reads (the oracle for the offer columns a page's own
// statement carries, `services/pledges/beneficiaryReads.ts` `pledgeOfferPairColumn`): whether the
// nomination takes pledges (`isNominationPledgeEnabledBySlug`), whether it resolves a cause
// (`findBeneficiariesBySlug`) and the saving switch (`getPledgeGating`), in that key order.
import type { Db } from "@/db/client";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { findBeneficiariesBySlug } from "@/services/pledges/beneficiaryReads";
import { isNominationPledgeEnabledBySlug } from "@/services/pledges/switchReads";

export type OfferPair = { podcastSlug: string; nomineeSlug: string };

export async function oneOffer(db: Db, pair: OfferPair) {
  const { savingEnabled } = await getPledgeGating(db);
  return {
    pledgeEnabled: await isNominationPledgeEnabledBySlug(db, pair),
    hasBeneficiary: ((await findBeneficiariesBySlug(db, pair))?.length ?? 0) > 0,
    savingEnabled,
  };
}
