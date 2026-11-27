import { after } from "next/server";
import type { VoteEffectSource } from "@/constants/effect_registry";
import { reportError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { ensureNominationFavorite } from "@/services/favorites";
import { submitEffect, submitSeedingEnsure } from "@/services/opsRunner";
import { missingTaxonomyAfterVote } from "@/services/seeding";
import type { Pair } from "@/services/votes";
import { drawVoteShareImages } from "@/app/_shared/share/draws";

/**
 * WHAT A NEW VOTE SETS OFF, for the `effects` of every vote action (the shared vote, the nominate
 * flow's backing vote, the catalyst claim): the signer's favourite, the pair's `vote` share images,
 * the missing taxonomy, and ops-runner's `vote.recorded` side effect (the Slack notice and the in-app
 * notifications, by signature id; no database trigger sends them). Each runs after the response
 * (`after()`), each failure reported (`callService`, `reportError`, `submitEffect`); none can fail
 * the vote. Not a Server Action module.
 */
export function afterNewVote(vote: { pair: Pair; signatureId: string; source: VoteEffectSource; signerId: string | null; nomineeXHandle: string | null }): void {
  const quietly = (run: () => Promise<unknown>) => after(() => run().catch(() => undefined));
  const { pair, signerId } = vote;
  if (signerId) quietly(() => callService(ensureNominationFavorite, { profileId: signerId, ...pair }));
  quietly(() => drawVoteShareImages(pair));
  // The taxonomy the pair's show, guest and nomination are missing (`services/seeding`), sent here.
  quietly(async () => {
    const { data: requests } = await callService(missingTaxonomyAfterVote, { ...pair, xHandle: vote.nomineeXHandle });
    await Promise.all(requests.map((request) => submitSeedingEnsure(request).catch((error) => reportError(error, { where: "vote: taxonomy seed" }))));
  });
  quietly(() => submitEffect("vote.recorded", { signatureIds: [vote.signatureId], source: vote.source }));
}
