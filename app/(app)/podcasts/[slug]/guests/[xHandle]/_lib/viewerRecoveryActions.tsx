"use server";

import { readSessionViewer } from "@/app/_shared/lib/viewer/session";
import { z } from "zod";
import { guard } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { findSignatureByHints } from "@/services/votes";
import { VotedPart, type VotedPartName } from "../_components/rail/SignFormCard";
import { ChampionHubPart, type ChampionHubPartName } from "../_components/champion/ChampionHubCard";
import { ANONYMOUS_CHAMPION, buildChampionHubData } from "./championHub";
import { loadRequestModel, type SectionTarget } from "./requestModel";
import { timedQuery } from "./timing";

/** What the browser remembers about a vote cast without a login cookie — the
 *  keys the Pages route reads (`nomination_signature_*`, `nomination_invite_code_*`,
 *  `userInfo`). */
/** The voted card, the sticky bar, or a Champion Hub part (section / rail card). */
export type RecoverPart = VotedPartName | ChampionHubPartName;

export interface LocalVoteHints {
  signatureId?: string;
  inviteCode?: string;
  email?: string;
}

const RecoverInput = z.object({
  signatureId: z.string().max(64).optional().catch(undefined),
  inviteCode: z.string().regex(/^[\w-]{1,64}$/).optional().catch(undefined),
  email: z.string().trim().toLowerCase().max(320).email().optional().catch(undefined),
});

/**
 * The voted half of the sign card for a fan the server couldn't identify: one
 * who voted in this browser but has no `dlogos_user` cookie (an anonymous or
 * shallow session lives only in localStorage). The Pages route recovers the
 * same state client-side from the same keys; here the hint is checked against
 * THIS nomination's signatures and, if it matches, the server renders the
 * voted card (or the sticky "Take the next step!" button).
 *
 * Returns null when nothing matches — the unvoted card stays. Only the
 * signature's ordinal and invite code are used; nothing about the signer is
 * returned.
 */
export async function recoverVotedPart(target: SectionTarget, part: RecoverPart, hints: LocalVoteHints) {
  const guarded = await guard(hints ?? {}, { schema: RecoverInput, limit: { key: "nomination-vote-recovery", max: 60 } }).catch(() => null);
  if (!guarded) return null;
  const { signatureId, inviteCode, email } = guarded.input;
  if (!signatureId && !inviteCode && !email) return null;

  const model = await loadRequestModel(target, await readSessionViewer());
  const nomineeProfileId = model?.core.resolvedNominee.id;
  if (!model || !nomineeProfileId) return null;

  const pair = { podcastId: model.core.podcast.id, nomineeProfileId };
  const found = await timedQuery("viewer:recover", callService(findSignatureByHints, { pair, hints: { signatureId, inviteCode, email } }), {
    slug: target.podcastSlug,
    nomineeSlug: target.nomineeSlug,
  }).catch(() => null);
  const own = found?.data;
  if (!own) return null;
  const signature = { id: own.id, invite_code: own.inviteCode, signature_number: own.signatureNumber };

  if (part === "hub" || part === "hub-card") {
    const voterNumber: number = signature.signature_number ?? 0;
    const voted = { inviteCode: signature.invite_code ?? null };
    const { signatureCount } = await model.data.tally();
    return ChampionHubPart({ part, data: buildChampionHubData(model, { ...ANONYMOUS_CHAMPION, voterNumber, voted }, signatureCount) });
  }
  return VotedPart({
    model,
    part,
    viewer: { signature, signerStats: null, inviteCode: signature.invite_code ?? null, profile: null, boostCents: 0, favorited: false },
  });
}
