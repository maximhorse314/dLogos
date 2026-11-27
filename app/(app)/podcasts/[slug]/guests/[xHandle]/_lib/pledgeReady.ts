import { isPledgingUiHost } from "@/lib/pledging/hostname";

/**
 * WHETHER THE NOMINATION PAGE SHOWS ANY PLEDGING: the Pledges section, the rail's Pledge
 * button and money headline, the nav chip, the supporters' Pledging tab, the Champion
 * Hub tile. All of them read `model.pledgeReady`, which is this.
 *
 * A cause and the saving switch are both required (Brian, 2026-10-08). Without either the
 * server refuses every pledge, so showing the flow only walks a fan into "not accepting
 * pledges yet" or "Pledging is paused". `hasPledgeCause` is the resolver's answer
 * (nomination, then the show's default, then the global default); `savingEnabled` is
 * `pledge_saving_enabled` read fail-closed. A failed read of either hides pledging rather
 * than offering a pledge that cannot be saved.
 */
export function isPledgeReady({
  hostname,
  pledgeEnabled,
  podcastId,
  nomineeProfileId,
  hasPledgeCause,
  savingEnabled,
}: {
  hostname: string | null;
  pledgeEnabled: boolean;
  podcastId: string | null | undefined;
  nomineeProfileId: string | null | undefined;
  hasPledgeCause: boolean;
  savingEnabled: boolean;
}): boolean {
  return Boolean(
    isPledgingUiHost(hostname) && pledgeEnabled && podcastId && nomineeProfileId && hasPledgeCause && savingEnabled,
  );
}
