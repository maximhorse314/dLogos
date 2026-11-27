import { ArrowRight, Check, ChevronLeft, ChevronRight, Megaphone, Radio, TrendingUp } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import x from "./fanHome.module.css";
import { HOW_IT_WORKS_STEPS } from "@/lib/landing/howItWorksSteps";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ShowMark } from "@/app/_shared/sections/nominationCard/Marks";
import { NominationCard } from "@/app/_shared/sections/nominationCard/NominationCard";
import { nominationActivityKey, type NominationActivity } from "@/lib/nomination/activityTypes";
import { HexagonVoterAvatar } from "./islands/HexagonVoterAvatar";
import { suggestionVotesLabel } from "./lib/fanLogic";
import { UPDATE_ROWS } from "./lib/fanDataLogic";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { Campaign, Suggestion, UpdateRow, WatchEpisode } from "./lib/types";

/**
 * The dashboard's static sections — `prototypes/fan-home/components/`
 * `EmptyState`, `UpdatesPanel` and `EpisodesShelf` as Server Components (same
 * markup, same stylesheets). What changed:
 * - EmptyState's "Start a nomination" is a link into the App Router nominate
 *   flow (`startHref`), not the engage modal.
 * - SuggestionsBand's cards are the shared server `NominationCard`, its Vote a
 *   link into the nominate flow (`voteHref`, quick entry on the pair); its
 *   arrows are the page ActionHost's delegated carousel (`data-carousel-*`).
 * - EpisodesShelf drops the "It happened" card: it only ever rendered for the
 *   seeded sample, and this page is for signed-in fans only.
 */

const STEP_ICONS = [Check, Megaphone, Radio] as const;

export function EmptyState({ startHref }: { startHref: string }) {
  return (
    <section aria-labelledby="empty-h" className={x.emptyPanel}>
      <div className={`${x.eyebrowRule} ${x.eyebrowCentered}`}>
        <span className={x.eyebrow}>Start here</span>
      </div>
      <h2 id="empty-h" className={s.sectionTitle}>
        Back your first campaign.
      </h2>
      <p className={x.emptyLead}>Nominate a guest for a show you love. This page turns into the record of what your voice moved.</p>

      <div className={x.emptySteps}>
        {HOW_IT_WORKS_STEPS.map((step, i) => {
          const Icon = STEP_ICONS[i] ?? Check;
          return (
            <div key={step.title} className={x.emptyStep}>
              <div className={x.emptyStepHead}>
                <span className={x.micro}>{step.number}</span>
                <Icon className={x.emptyStepIcon} aria-hidden="true" />
                <span className={x.emptyStepTitle}>{step.title}</span>
              </div>
              <p className={x.emptyStepBody}>{step.body}</p>
            </div>
          );
        })}
      </div>

      <div className={x.emptyCta}>
        <SiteLink href={startHref} className={s.btnPrimary} data-empty-cta="start" aria-label="Start a nomination: pick a guest and a show">
          Start a nomination
        </SiteLink>
        <SiteLink href="/explore" className={s.btnSecondary} data-empty-cta="explore" aria-label="Explore nominations and cast your first vote">
          Explore nominations
        </SiteLink>
      </div>
    </section>
  );
}

/**
 * "Updates on your campaigns": its own boundary (the site's feed), so a FIXED FRAME: always `UPDATE_ROWS`
 * one-line rows tall (the rows, then hidden fillers), at every width, so its box is known before the feed
 * answers and its skeleton is the same box (`UpdatesPanelSkeleton`). With no updates, the frame holds its
 * empty state.
 */
export function UpdatesPanel({ updates, campaigns }: { updates: UpdateRow[]; campaigns: Campaign[] }) {
  const hrefFor = (campaignId: string): string => campaigns.find((c) => c.id === campaignId)?.href ?? "/explore";
  const shown = updates.slice(0, UPDATE_ROWS);

  return (
    <section aria-labelledby="updates-h" className={`${x.panel} ${x.updatesPanel}`} {...skeletonTarget("home-updates")}>
      <div className={x.panelHead}>
        <h2 id="updates-h" className={x.panelTitle}>
          Updates on your campaigns
        </h2>
      </div>
      <div className={x.updatesFrame}>
        {shown.length === 0 && (
          <div className={x.updatesEmpty} data-updates-empty>
            <span className={x.trendMark}>
              <Radio className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className={x.updatesEmptyTitle}>No updates yet</p>
            <p className={x.updatesEmptyBody}>When fans vote, suggest topics or ask questions on your campaigns, you will see it here.</p>
          </div>
        )}
        <ul className={x.rowList}>
          {shown.map((u) => (
            <li key={u.id} className={x.row}>
              <SiteLink href={hrefFor(u.campaignId)} className={x.rowLink}>
                {u.actorName ? (
                  <HexagonVoterAvatar
                    alt={u.actorName}
                    initials={u.actorName
                      .split(" ")
                      .map((w) => w[0])
                      .join("")}
                    size="sm"
                  />
                ) : (
                  <span className={x.trendMark}>
                    <TrendingUp className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <span className={x.rowBody}>
                  <span className={x.rowLabel}>{u.actorName ? `${u.actorName} ${u.text}` : u.text}</span>
                  <span className={x.rowDetail}>{u.timeAgo} ago</span>
                </span>
                <ArrowRight className={x.rowArrow} aria-hidden="true" />
              </SiteLink>
            </li>
          ))}
          {Array.from({ length: UPDATE_ROWS - shown.length }, (_, i) => (
            <li key={`filler-${i}`} className={`${x.row} ${x.rowFiller}`} aria-hidden="true">
              <span className={x.rowLink}>
                <span className={x.trendMark} />
                <span className={x.rowBody}>
                  <span className={x.rowLabel}>&nbsp;</span>
                  <span className={x.rowDetail}>&nbsp;</span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function EpisodesShelf({ episodes }: { episodes: WatchEpisode[] }) {
  if (episodes.length === 0) return null;

  return (
    <section id="your-episodes" aria-labelledby="episodes-h">
      <div className={s.sectionHeadRow}>
        <div>
          <div className={x.eyebrowRule}>
            <span className={x.eyebrow}>The payoff</span>
          </div>
          <h2 id="episodes-h" className={s.sectionTitle}>
            Episodes on your watchlist
          </h2>
        </div>
      </div>

      <div className={x.panel}>
        <ul className={x.rowList}>
          {episodes.map((e) => (
            <li key={e.id} className={x.row}>
              <SiteLink href={e.href} className={x.rowLink}>
                <span className={x.markMd}>
                  <ShowMark name={e.podcastName} image={e.imageUrl || null} />
                </span>
                <span className={x.rowBody}>
                  <span className={x.rowLabel}>{e.title}</span>
                  <span className={x.rowDetail}>{e.podcastName}</span>
                </span>
                <span className={x.chipGroup}>
                  {e.takeawaysCount > 0 && <span className={`${x.chip} ${x.chipLine}`}>{e.takeawaysCount} takeaways</span>}
                  {e.factChecked && <span className={`${x.chip} ${x.chipViolet}`}>Fact-checked</span>}
                  {e.durationMin > 0 && <span className={`${x.chip} ${x.chipLine}`}>{e.durationMin} min</span>}
                </span>
              </SiteLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A suggestion with its nominate-flow link (null → the Vote links to the nomination page). */
export type SuggestionRow = Suggestion & { voteHref: string | null };

export function SuggestionsBand({
  suggestions,
  activity,
  activityAsOf,
  pledgingUi,
}: {
  suggestions: SuggestionRow[];
  activity: Record<string, NominationActivity[]>;
  activityAsOf?: string;
  pledgingUi: boolean;
}) {
  if (suggestions.length === 0) return null;

  return (
    <section aria-labelledby="suggestions-h" data-carousel>
      <div className={s.sectionHeadRow}>
        <div>
          <div className={x.eyebrowRule}>
            <span className={x.eyebrow}>Start something new</span>
          </div>
          <h2 id="suggestions-h" className={s.sectionTitle}>
            Suggested for you
          </h2>
        </div>
        <div className={s.railBtns}>
          <button type="button" data-sug-prev data-carousel-step="-1" aria-label="Previous suggestions" disabled className={s.railBtn}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" data-sug-next data-carousel-step="1" aria-label="More suggestions" className={s.railBtn}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div data-suggestions-rail data-carousel-track data-carousel-viewport className={x.carousel}>
        {suggestions.map((sug) => {
          const key = sug.podcastId
            ? nominationActivityKey({ podcastId: sug.podcastId, nomineeProfileId: sug.nomineeProfileId ?? null, xHandle: sug.nomineeXHandle ?? null })
            : null;
          return (
            <NominationCard
              key={sug.id}
              surface="fan_home_suggestions"
              dataAttrs={{ "data-suggestion": sug.id }}
              guestName={sug.guestName}
              guestImage={sug.guestImageUrl || null}
              podcastName={sug.podcastName}
              podcastImage={sug.podcastImageUrl || null}
              href={sug.href}
              podcastId={sug.podcastId}
              xHandle={sug.nomineeXHandle}
              nomineeProfileId={sug.nomineeProfileId}
              votes={sug.votes}
              pledgeTotalCents={sug.pledgeTotalCents}
              boostTotalCents={sug.boostTotalCents}
              weakVoteLead={sug.votes < 25 ? suggestionVotesLabel(sug.votes) : undefined}
              activity={key ? activity[key] : undefined}
              activityAsOf={activityAsOf}
              voteHref={sug.voteHref}
              pledgingUi={pledgingUi}
            />
          );
        })}
      </div>
    </section>
  );
}
