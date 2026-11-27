// The demo store's pledging switch, for the store's own nomination-page bundle handler
// (nominationPage.ts). Every pledge READ is a Drizzle query now (services/pledges), which in demo
// mode reads PGlite and the pledge showcase rows (fixtures/pledgeShowcase.ts), so the store has no
// pledge RPC handlers left.
import type { DemoStore, Row } from "../../store";
import { eq } from "./helpers";
import { effectivePledgeEnabled, parsePledgeOverride, showPledgeEnabled } from "@/lib/pledging/pledgeSwitch";

/**
 * The demo twin of SQL `nomination_pledge_enabled`: the nomination's own override
 * (podcast_nomination_metadata.pledge_enabled), else the show's switch, else the
 * global default (`app_configs.pledge_enabled_by_default`, on only for 'true').
 */
export function demoNominationPledgeEnabled(store: DemoStore, podcast: Row, nomineeId: unknown): boolean {
  const metadata = nomineeId
    ? store
        .table("podcast_nomination_metadata")
        .find((m) => eq(m.podcast_id, podcast.id) && eq(m.nominee_profile_id, nomineeId))
    : undefined;
  const enabledByDefault =
    store.table("app_configs").find((c) => eq(c.key, "pledge_enabled_by_default"))?.value === "true";
  return effectivePledgeEnabled(
    showPledgeEnabled(podcast.page_config, enabledByDefault),
    parsePledgeOverride(metadata?.pledge_enabled),
  );
}
