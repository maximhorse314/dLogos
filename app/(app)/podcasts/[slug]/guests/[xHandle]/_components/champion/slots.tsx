import { loadChampionHubData, loadChironActivities, localVoteStorageKeys } from "../../_lib/championHub";
import type { NominationLiveModel } from "../../_lib/liveModel";
import { ProgressBanner } from "../islands/ProgressBanner";
import { WelcomeHost } from "../islands/WelcomeHost";

/**
 * The two Champion Hub pieces that live outside the sections: the progress banner above the
 * hero and the landing welcome. Both are live holes (`page.tsx`): the banner streams into a
 * placeholder of its own height, the welcome (a first-visit modal, it takes no space) into
 * nothing.
 */

type Props = { model: NominationLiveModel };

const hasPair = (model: NominationLiveModel) => !!model.core.podcast?.id && !!model.core.nominee;

/** THE PROGRESS BANNER: spans both columns, above the fold (the Pages route's placement). */
export async function ProgressBannerHole({ model }: Props) {
  if (!hasPair(model)) return null;
  const [data, activities] = await Promise.all([loadChampionHubData(model), loadChironActivities(model)]);
  return <ProgressBanner data={data} activities={activities} localVoteKeys={localVoteStorageKeys(model).signature} />;
}

/** THE LANDING WELCOME: nothing is rendered unless the gate opens it. */
export async function WelcomeHole({ model }: Props) {
  if (!hasPair(model)) return null;
  const [data, activities, sections] = await Promise.all([
    loadChampionHubData(model),
    loadChironActivities(model),
    model.data.sections().catch(() => null),
  ]);
  return (
    <WelcomeHost
      data={data}
      nomineeKey={model.core.nomineeCacheKey}
      localVoteKeys={localVoteStorageKeys(model).signature}
      questionsCount={sections ? sections.totalQuestions : null}
      topicsCount={sections ? sections.totalTopics : null}
      pageViews={typeof model.core.pageViewsCount === "number" ? model.core.pageViewsCount : null}
      activities={activities}
      flowHrefs={model.flowCtx.flowHrefs}
    />
  );
}
