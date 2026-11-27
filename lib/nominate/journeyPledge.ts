import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import type { PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import type { FlowEntry } from "./logic";

/**
 * Does the journey offer a pledge between the vote and Shape (C1, 2026-10-07)?
 *
 * The SERVER answers, from four facts that must all hold: the nomination takes pledges
 * (its own override, else the show's `page_config.pledge_enabled`; lib/pledging/pledgeSwitch.ts),
 * the pair resolves a beneficiary, saving is switched on (`pledge_saving_enabled`), and the
 * host shows the pledging UI (production included since 2026-10-08; the server cannot read
 * the client-only `pledging-v1` flag).
 */
export function journeyOffersPledge(input: {
  hostname: string | null;
  pledgeEnabled: boolean;
  hasBeneficiary: boolean;
  savingEnabled: boolean;
}): boolean {
  return isPledgingUiHost(input.hostname) && input.pledgeEnabled && input.hasBeneficiary && input.savingEnabled;
}

/**
 * A pair's offer from facts a page's own statement read beside its list (`toPledgeOfferInput`: the
 * boards' rows, the follow-ups, the suggestions, a catalyst's lead), so a Vote link needs no read after
 * the list (docs/playbooks/services.md §4, two waves). False when nothing was read. `hostname` is the
 * deployment's.
 */
export function offerFromInput(input: PledgeOfferInput | null | undefined, hostname: string | null = DEPLOYMENT_HOSTNAME): boolean {
  return !!input && journeyOffersPledge({ hostname, ...input });
}

/**
 * The server's answer, set on the three journey entries. The URL's own `pledge=1` on a
 * voted entry is a caller's guess; this replaces it, so the rail never charts a step the
 * server would refuse and never hides one it offers. `resolveEntry` still drops the flag
 * for a pair that cannot carry a pledge.
 */
export function withPledgeOffer(entry: FlowEntry, offer: boolean): FlowEntry {
  switch (entry.kind) {
    case "nominate":
    case "quick":
      return offer ? { ...entry, pledge: true } : { kind: entry.kind };
    case "voted":
      return { ...entry, pledge: offer };
    default:
      return entry;
  }
}
