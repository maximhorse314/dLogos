import { Suspense } from "react";
import x from "./fanHome.module.css";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { boardModel, boardUpdates, homeAsOf, suggestionsModel } from "../../_lib/model";
import { EmptyState, EpisodesShelf, SuggestionsBand, UpdatesPanel, type SuggestionRow } from "./sections";
import { DashboardBoard } from "./islands/DashboardBoard";
import { UpdatesPanelSkeleton } from "./skeletons";
import k from "./skeletons.module.css";
import { bandFit, boardFit, homeFitCss } from "../../_lib/skeletonFit";

/** A region's skeleton fit, streamed beside its content (a `<style>` under 500 B is never outlined). */
function HomeFitStyle({ css }: { css: string }) {
  return css ? <style>{css}</style> : null;
}

const SKELETON_CLASSES = { act: k.act, card: k.card, ep: k.ep };

/**
 * THE DASHBOARD'S REGIONS (docs/routes/home.md, "Reveal order"): each awaits only the reads it renders,
 * all started at once by `startHomeReads`.
 *
 * - The board (masthead, next actions, your nominations, then the episodes shelf or the onboarding
 *   state): the board bundle alone.
 * - The updates panel, its own boundary inside the board (a fixed frame, so its skeleton is its box): the
 *   board model and the site's feed (cached instance-wide), so the board never waits for the feed.
 * - The suggestions band: the board model (what the fan already backs), the suggestions bundle and,
 *   only when the fan's shows fall short, the trending deck (each card's pledge offer read in the
 *   statement that named it, so its Vote links the step the flow opens with no later read).
 */

const HOME = "/home";

type RegionProps = { profileId: string; email: string | null; backer: string | null; pledgingUi: boolean };

export async function BoardRegion({ profileId, email, backer, pledgingUi }: RegionProps) {
  const model = await boardModel(profileId, email, backer);
  const fit = boardFit({ ...model, pledgingUi }, SKELETON_CLASSES);
  return (
    <div {...skeletonTarget("home-board")}>
      <HomeFitStyle css={homeFitCss(fit)} />
      <DashboardBoard
        firstName={model.firstName}
        campaigns={model.campaigns}
        episodes={model.episodes}
        pledgingUi={pledgingUi}
        empty={model.empty}
        serverPledges={model.pledges}
        activity={model.activity}
        activityAsOf={homeAsOf()}
        updates={
          model.empty ? null : (
            <Suspense fallback={<UpdatesPanelSkeleton />}>
              <UpdatesRegion profileId={profileId} email={email} backer={backer} />
            </Suspense>
          )
        }
      >
        {/* Nothing backed yet: the onboarding state, never the seeded sample. */}
        {model.empty ? <EmptyState startHref={nominateFlowHref({ returnTo: HOME })} /> : <EpisodesShelf episodes={model.episodes} />}
      </DashboardBoard>
    </div>
  );
}

/** The updates panel: the site's newest activity on the fan's campaigns (`boardUpdates`), in its fixed frame. */
export async function UpdatesRegion({ profileId, email, backer }: Omit<RegionProps, "pledgingUi">) {
  const [model, updates] = await Promise.all([boardModel(profileId, email, backer), boardUpdates(profileId, email, backer)]);
  return <UpdatesPanel updates={updates} campaigns={model.campaigns} />;
}

export async function SuggestionsRegion({ profileId, email, backer, pledgingUi }: RegionProps) {
  const { suggestions, activity, offers } = await suggestionsModel(profileId, email, backer);
  const fit = <HomeFitStyle css={homeFitCss(bandFit(suggestions))} />;
  if (suggestions.length === 0) return fit;
  const rows: SuggestionRow[] = suggestions.map((sug) => ({
    ...sug,
    // The flow keys a pair by slug; a pair it can't identify votes on its page. Its pledge offer (read in the
    // statement that named the card) makes the link name the step the flow opens.
    voteHref:
      sug.podcastSlug && sug.nomineeSlug
        ? nominateFlowHref({ entry: "quick", podcast: sug.podcastSlug, guest: sug.nomineeSlug, returnTo: HOME, pledgeOffer: offers[sug.id] ?? false })
        : null,
  }));
  return (
    <div className={x.page} {...skeletonTarget("home-band")}>
      {fit}
      <SuggestionsBand suggestions={rows} activity={activity} activityAsOf={homeAsOf()} pledgingUi={pledgingUi} />
    </div>
  );
}
