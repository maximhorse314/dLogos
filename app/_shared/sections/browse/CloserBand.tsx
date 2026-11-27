import s from "@/app/_shared/styles/explore.module.css";
import type { ExploreNomination } from "@/lib/explore/types";
import { SiteLink } from "../../primitives/SiteLink";
import { BlinkerArrow } from "../../primitives/BlinkerArrow";
import { formatCount } from "../../lib/browseLogic";
import { PersonMark, ShowMark } from "../nominationCard/Marks";
import { ArcPattern } from "./ArcPattern";
import { MoneyBadges } from "./MoneyBadges";
import { CloserPair } from "./islands/CloserPair";
import { Bone, skeletonId, skeletonTarget } from "../../primitives/SectionSkeleton";

/**
 * The dark close: the one-line question over a rotating speaker » show pair —
 * `components/explore-delphi/CloserBand.tsx` as a Server Component. The pairs
 * are rendered here (marks, want line, money badges); `CloserPair` rotates
 * them. "Start a nomination" links into the App Router nominate flow
 * (`startHref`, built by the page) instead of opening the engage modal.
 */
export function CloserBand({
  pairs,
  startHref,
  ghostHref = "/speakers",
  ghostLabel = "Browse speakers",
  pledgingUi,
  pending = false,
  want,
}: {
  pairs: ExploreNomination[];
  startHref: string;
  ghostHref?: string;
  ghostLabel?: string;
  pledgingUi: boolean;
  /** The band while its pairs stream: the title and buttons, a bone where the pair goes. */
  pending?: boolean;
  /** A pair's "N want this" count as a live hole (`live.tsx`), on a page built at deploy. */
  want?: (pair: ExploreNomination) => React.ReactNode;
}) {
  return (
    <div className={s.container} {...(pending ? skeletonId("closer") : skeletonTarget("closer"))}>
      <section className={s.closer}>
        <ArcPattern className={s.closerArcs} size={520} />
        <div className={s.closerInner}>
          <h2 className={s.closerTitle}>What conversation does the world need?</h2>

          {/* The pair's box, measured with its money badges (2026-10-10). */}
          {pending && <Bone className="mx-auto mt-7 h-[258px] w-[296px] max-w-full rounded-2xl bg-white/10 min-[721px]:h-[285px] min-[721px]:w-[372px] dark:bg-white/10" />}
          {pairs.length > 0 && (
            <CloserPair
              hrefs={pairs.map((pair) => pair.href)}
              labels={pairs.map((pair) => `${pair.guest} on ${pair.podcast} — open the nomination`)}
              slides={pairs.map((pair) => (
                <div key={pair.id}>
                  <div className={s.closerPair}>
                    <div className={s.closerFig}>
                      <PersonMark name={pair.guest} image={pair.guestImage} />
                      <span className={s.closerFigName}>{pair.guest}</span>
                      <span className={s.closerFigRole}>Speaker</span>
                    </div>
                    <div className={s.closerArrow}>
                      <BlinkerArrow size="md" />
                    </div>
                    <div className={s.closerFig}>
                      <ShowMark name={pair.podcast} image={pair.podcastImage} onDark />
                      <span className={s.closerFigName}>{pair.podcast}</span>
                      <span className={s.closerFigRole}>Show</span>
                    </div>
                  </div>
                  <p className={s.closerWant}>
                    {want ? want(pair) : <strong>{formatCount(pair.votes)}</strong>} want this
                  </p>
                  {/* The badges' line is reserved, so the band keeps its height as the pairs rotate. */}
                  <div className={s.closerBadgeSlot}>
                    <MoneyBadges
                      pledgeTotalCents={pair.pledgeTotalCents}
                      boostTotalCents={pair.boostTotalCents}
                      pledgingUi={pledgingUi}
                      className={s.closerBadges}
                    />
                  </div>
                </div>
              ))}
            />
          )}

          <div className={s.closerBtns}>
            <SiteLink href={startHref} className={s.btnPrimary}>
              Start a nomination
            </SiteLink>
            <SiteLink href={ghostHref} className={s.btnGhost}>
              {ghostLabel}
            </SiteLink>
          </div>
        </div>
      </section>
    </div>
  );
}
