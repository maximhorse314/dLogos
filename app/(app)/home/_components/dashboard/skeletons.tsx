import s from "@/app/_shared/styles/explore.module.css";
import { ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import c from "@/app/_shared/sections/nominationCard/nominationCard.module.css";
import st from "@/app/_shared/sections/nominationCard/nominationCardStats.module.css";
import t from "@/app/_shared/sections/nominationCard/activityTicker.module.css";
import { Bone, TextBone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { HOW_IT_WORKS_STEPS } from "@/lib/landing/howItWorksSteps";
import x from "./fanHome.module.css";
import k from "./skeletons.module.css";
import { HOME_SKELETON_ROWS } from "../../_lib/skeletonFit";
import { UPDATE_ROWS } from "./lib/fanDataLogic";

/**
 * THE DASHBOARD'S SKELETONS (docs/routes/home.md, "Skeleton fit"): each region's own, in the static
 * shell, built from the regions' own markup and classes with bones for the text, so a box is the
 * final box at every width. What follows the fan's data (the variant, how many rows and cards, the
 * lines a name or a label wraps to) reads the fit's variables (`_lib/skeletonFit.ts`), which each
 * region's answer streams beside its content; the defaults are the reference fan's (the demo's Maya).
 * Nothing painted is resized: until the board's fit lands, what it sizes (the greeting down, and the
 * band) keeps its box but is not shown (`--hb-fit`); the masthead's frame and eyebrow are.
 */

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** A line box of `lines` lines (the element's own line height), filled with a bone. */
function Lines({ className }: { className: string }) {
  return (
    <span className={`${className} ${k.lines}`}>
      <Bone className="h-full w-full rounded-md" />
    </span>
  );
}

function Masthead() {
  return (
    <div className={x.band}>
      <ArcPattern size={520} className={x.bandArcs} />
      <div className={x.bandInner}>
        <div className={x.bandCopy}>
          <div className={`${x.eyebrowRule} ${x.eyebrowPlain}`}>
            <span className={x.eyebrow}>Your dashboard</span>
          </div>
          <h1 className={`${x.pageTitle} ${k.title} ${k.fitted}`}>
            <Bone className="h-full w-72 max-w-full rounded-lg" />
          </h1>
          <p className={`${x.tagline} ${k.fitted}`}>
            <TextBone text="Here's how you are stewarding dialogos." />
          </p>
        </div>
        <div className={`${x.statGrid} ${k.stats} ${k.fitted}`}>
          {range(6).map((i) => (
            <div key={i} className={x.statCell}>
              <div className={x.statValue}>
                <TextBone text="00" />
              </div>
              <div className={x.statLabel}>
                <TextBone text="Comments" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function RowSkeleton({ lead, labelClass }: { lead: React.ReactNode; labelClass: string }) {
  return (
    <div className={x.rowLink}>
      {lead}
      <span className={x.rowBody}>
        <Lines className={`${x.rowLabel} ${labelClass}`} />
        <span className={x.rowDetail}>
          <TextBone text="Suggest a topic before the episode" />
        </span>
      </span>
      <span className={x.rowArrow} />
    </div>
  );
}

/**
 * A nomination card (the shared `NominationCard`'s classes): its numbers as the live card lays them out
 * (the lead figure and its label on one baseline, the meta line, the ticker's reserved box). A board
 * card carries the step tracker line and its next step; a suggestion, the Vote button and its icon.
 */
function CardSkeleton({ className, board }: { className: string; board: boolean }) {
  return (
    <article className={`${c.card} ${c.grid} ${className}`}>
      <div className={c.marks}>
        <Bone className="rounded-full" />
        <span className="block h-4 w-4" />
        <Bone className="rounded-xl" />
      </div>
      <Lines className={`${c.name} ${k.cardName}`} />
      <Lines className={`${c.showLine} ${k.cardShow}`} />
      <div className={c.statRow}>
        <span className={c.statNumeral}>
          <TextBone text="00" />
        </span>
        <span className={c.statLabel}>
          <TextBone text="votes" />
        </span>
      </div>
      <div className={`${st.meta} ${c.statMeta}`} />
      <div className={c.activity}>
        <div className={t.ticker}>
          <Bone className="h-5 w-full rounded-md" />
        </div>
      </div>
      <div className={c.foot}>
        {board && (
          <div className={c.slot}>
            <div className={`${x.tracker} ${x.trackerCenter}`}>
              <Bone className="h-2 w-28 rounded-full" />
            </div>
          </div>
        )}
        <div className={c.actions}>
          <span className={c.btn}>
            {board ? null : <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />}
            <TextBone text={board ? "Ask a question" : "Vote"} />
          </span>
          <span className={c.viewLink}>
            <TextBone text="View nomination →" />
          </span>
        </div>
      </div>
    </article>
  );
}

function SectionHead({ eyebrow, title, extra }: { eyebrow: string; title: string; extra?: React.ReactNode }) {
  return (
    <div className={s.sectionHeadRow}>
      <div>
        <div className={x.eyebrowRule}>
          <span className={x.eyebrow}>{eyebrow}</span>
        </div>
        <h2 className={s.sectionTitle}>
          <TextBone text={title} />
        </h2>
      </div>
      {extra}
    </div>
  );
}

/**
 * The updates panel's skeleton: its fixed frame (`UpdatesPanel`: `UPDATE_ROWS` one-line rows), in the
 * board's skeleton and as its own boundary's fallback once the board has landed.
 */
export function UpdatesPanelSkeleton() {
  return (
    <section className={`${x.panel} ${x.updatesPanel}`} {...skeletonId("home-updates")} aria-hidden="true">
      <div className={x.panelHead}>
        <h2 className={x.panelTitle}>
          <TextBone text="Updates on your campaigns" />
        </h2>
      </div>
      <div className={x.updatesFrame}>
        <ul className={x.rowList}>
          {range(UPDATE_ROWS).map((i) => (
            <li key={i} className={x.row}>
              <RowSkeleton lead={<Bone className="h-8 w-8 shrink-0 rounded-full" />} labelClass="" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The board's skeleton: masthead, next actions and updates, your nominations, episodes; or the onboarding state. */
export function BoardSkeleton() {
  return (
    <div {...skeletonId("home-board")} aria-busy="true" aria-label="Loading your dashboard">
      <Masthead />
      <div className={`${x.page} ${k.full} ${k.fitted}`}>
        <div className={x.split}>
          <section className={x.panelLead}>
            <div className={x.panelHead}>
              <h2 className={x.panelTitle}>
                <TextBone text="Next actions" />
              </h2>
            </div>
            <ul className={x.rowList}>
              {range(HOME_SKELETON_ROWS.actions).map((i) => (
                <li key={i} className={`${x.row} ${k.act}`}>
                  <RowSkeleton lead={<span className={`${x.chip} ${x.chipWide}`}>&nbsp;</span>} labelClass={k.actLabel} />
                  <span className={x.iconBtn}>
                    <span className="block h-4 w-4" />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <UpdatesPanelSkeleton />
        </div>
        <section>
          <SectionHead
            eyebrow="Pick up where you left off"
            title="Your nominations"
            extra={
              <div className={s.sortSeg}>
                <span className={s.sortSegBtn}>Cards</span>
                <span className={s.sortSegBtn}>Table</span>
              </div>
            }
          />
          <div className={x.rail}>
            {range(HOME_SKELETON_ROWS.cards).map((i) => (
              <CardSkeleton key={i} className={k.card} board />
            ))}
          </div>
          <div className={`${x.loadMoreRow} ${k.more}`}>
            <span className={x.loadMoreBtn}>Load more</span>
          </div>
        </section>
        <section className={k.episodes}>
          <SectionHead eyebrow="The payoff" title="Episodes on your watchlist" />
          <div className={x.panel}>
            <ul className={x.rowList}>
              {range(HOME_SKELETON_ROWS.episodes).map((i) => (
                <li key={i} className={`${x.row} ${k.ep}`}>
                  <RowSkeleton lead={<Bone className={`${x.markMd} h-11 w-11 shrink-0 rounded-xl`} />} labelClass={k.epLabel} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
      <div className={`${x.page} ${k.empty} ${k.fitted}`}>
        <section className={x.emptyPanel}>
          <div className={`${x.eyebrowRule} ${x.eyebrowCentered}`}>
            <span className={x.eyebrow}>Start here</span>
          </div>
          <h2 className={s.sectionTitle}>
            <TextBone text="Back your first campaign." />
          </h2>
          <p className={x.emptyLead}>
            <TextBone text="Nominate a guest for a show you love. This page turns into the record of what your voice moved." />
          </p>
          <div className={x.emptySteps}>
            {HOW_IT_WORKS_STEPS.map((step) => (
              <div key={step.title} className={x.emptyStep}>
                <div className={x.emptyStepHead}>
                  <span className={x.micro}>{step.number}</span>
                  <span className={`${x.emptyStepIcon} inline-block`} />
                  <span className={x.emptyStepTitle}>
                    <TextBone text={step.title} />
                  </span>
                </div>
                <p className={x.emptyStepBody}>
                  <TextBone text={step.body} />
                </p>
              </div>
            ))}
          </div>
          <div className={x.emptyCta}>
            <span className={s.btnPrimary}>Start a nomination</span>
            <span className={s.btnSecondary}>Explore nominations</span>
          </div>
        </section>
      </div>
    </div>
  );
}

/** The suggestions band's skeleton: its heading and a row of cards; shown once the board has landed. */
export function BandSkeleton() {
  return (
    <div className={`${x.page} ${k.band}`} {...skeletonId("home-band")} aria-hidden="true">
      <section>
        <SectionHead
          eyebrow="Start something new"
          title="Suggested for you"
          extra={
            <div className={s.railBtns}>
              <span className={s.railBtn}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={s.railBtn}>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
          }
        />
        <div className={x.carousel}>
          {range(HOME_SKELETON_ROWS.band).map((i) => (
            <CardSkeleton key={i} className={k.bandCard} board={false} />
          ))}
        </div>
      </section>
    </div>
  );
}
