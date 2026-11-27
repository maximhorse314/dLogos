import { ANONYMOUS_CHAMPION, buildChampionHubData, loadChampionHubData } from "../../_lib/championHub";
import type { NominationLiveModel } from "../../_lib/liveModel";
import { Recoverable } from "../rail/SignFormCard";
import { ChampionHubPart, type ChampionHubPartName } from "./ChampionHubCard";

/**
 * THE CHAMPION HUB on the page: the rail card (`ChampionHubCard`, it replaced the
 * Rally Toolkit) and the section above Supporters (`ChampionHubSection`), both
 * server markup from one `ChampionHubData` (`_lib/championHub.ts`). "Open Champion
 * Hub" opens the Hub dialog (`islands/dialogs/ChampionHubDialog`) through
 * `ActionHost`, carrying the data it renders as `data-hub` — the progress banner
 * opens the same dialog the same way, so both entry points share one modal.
 *
 * A live hole (`page.tsx`, the section registry): the vote count and the fan's own state are
 * current. An anonymous request renders the anonymous state; a signed-out fan whose browser
 * holds a vote is recovered (`LocalVoteRecovery`).
 */

export type { ChampionHubPartName };

export async function ChampionHub({ model, part }: { model: NominationLiveModel; part: ChampionHubPartName }) {
  if (!model.core.podcast?.id || !model.core.nominee) return null;
  if (!model.isSignedIn) {
    return (
      <Recoverable model={model} part={part}>
        <ChampionHubPart part={part} data={buildChampionHubData(model, ANONYMOUS_CHAMPION, (await model.data.tally()).signatureCount)} />
      </Recoverable>
    );
  }
  return <ChampionHubPart part={part} data={await loadChampionHubData(model)} />;
}
