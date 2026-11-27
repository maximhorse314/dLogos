import { formatNumber } from "@/utils/utils";
import { LiveBand } from "@/app/_shared/sections/play/LiveBand";
import { dialog } from "../primitives/delegated";
import { buildChironActivities, type BoostRow, type PledgeActivityRow } from "../../_lib/chironActivities";
import type { NominationLiveEntityModel } from "../../_lib/liveModel";

/**
 * The stats card + live band block (Pages route index.tsx, `NominationPulseCard`
 * and `V3LiveActivityBand`) as server markup. The band is the one the podcast
 * and speaker pages open with (`app/_shared/sections/play/LiveBand`): the
 * nomination's own activity on the lit strip, every vote reading "voted" (they
 * are all for this page's guest), "All activity" opening the activity dialog.
 *
 * - `stats` on → the card, and the band under it when `activity_chiron` is on.
 * - else `activity_chiron` on with rows → the band alone.
 */

function StatCell({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="px-3 sm:px-5 py-4 text-center">
      <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">{value}</p>
      <p className="text-[10px] sm:text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider mt-1">{label}</p>
      {sub && <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

/** Renders nothing of pledging, so it takes the live entity model (`loadLiveEntityModel`); the live model fits too. */
export async function PulseSection({ model }: { model: NominationLiveEntityModel }) {
  const showStats = model.visible("stats");
  const showChiron = model.visible("activity_chiron");
  if (!showStats && !showChiron) return null;

  const [sections, activity, pledgeActivity, boosting] = await Promise.all([
    model.data.sections(),
    model.data.activity(),
    model.data.pledgeActivity(),
    model.data.boosting(),
  ]);

  const { core } = model;
  const guestName = model.nomineeName;
  const boosts = (boosting?.boosts ?? []) as BoostRow[];
  const pledges = (pledgeActivity ?? []) as PledgeActivityRow[];
  const chironActivities = buildChironActivities({ activity: activity ?? [], pledgeActivity: pledges, boosts, guestName });

  const band =
    showChiron && chironActivities.length > 0 ? (
      <LiveBand
        activities={chironActivities}
        speed={model.feedSpeed}
        hideVoteTarget
        allActivity={{
          attrs: dialog("activity", {
            podcastId: core.podcast.id,
            podcastName: core.podcast.name,
            guestName,
            // What the dialog's action reads by (`loadActivityDialogRows`): the pair's ids, and the
            // labels its rows carry.
            nomineeProfileId: core.ids?.nomineeProfileId,
            podcastSlug: model.routeParams.slug,
            nomineeSlug: model.routeParams.xHandle,
            xHandle: core.resolvedNominee.x_handle,
          }),
        }}
      />
    ) : null;

  if (showStats) {
    const topicsVotes = sections.topics.reduce((sum: number, t: any) => sum + (t.votes_count || 0), 0);
    const questionsVotes = sections.questions.reduce((sum: number, q: any) => sum + (q.votes_count || 0), 0);
    return (
      <div className="space-y-4">
        <div className="bg-transparent dark:bg-transparent rounded-xl border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none overflow-hidden">
          <div className="grid grid-cols-4 divide-x divide-gray-100 dark:divide-dld-white/5">
            <StatCell label="Topics" value={sections.totalTopics} sub={topicsVotes >= 10 ? `${formatNumber(topicsVotes)} votes` : undefined} />
            <StatCell
              label="Questions"
              value={sections.totalQuestions}
              sub={questionsVotes >= 10 ? `${formatNumber(questionsVotes)} votes` : undefined}
            />
            <StatCell label="Shares" value={formatNumber(core.sharesCount)} />
            <StatCell label="Views" value={formatNumber(core.pageViewsCount)} />
          </div>
        </div>
        {band}
      </div>
    );
  }

  return band;
}
