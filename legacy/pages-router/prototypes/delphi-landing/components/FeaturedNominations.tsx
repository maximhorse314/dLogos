import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { Share2 } from "lucide-react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useShare } from "@/hooks/useShare";
import { SITE_URL } from "@/lib/seo";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { NominationCardStats } from "@/components/pledges/NominationCardStats";
import { nominationCardStats } from "@/lib/pledging/cardPrimaryStat";
import { NominationCard } from "@/components/nomination/card/NominationCard";
import { NominationActivityTicker } from "@/components/nomination/NominationActivityTicker";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { PODCAST_IDS, type FeaturedNomination, type Nominee } from "./data";
import { useLandingData } from "./landingData";
import { LandingTrackedLink, trackLandingCta } from "./analytics";
import { artThumb, img, useReveal } from "./hooks";
import {
  featuredTabs,
  gridNominations,
  initialsOf,
  nomineeVoteTarget,
  sourceLabel,
  topicsOfKind,
  type FeaturedTabKey,
} from "./logic";

const SLIDE_MS = 4000;
const ROWS_PER_TAB = 3;
/** Two rows of three. */
const GRID_SIZE = 6;

/**
 * A face that falls back to serif initials. Avatars on this page are real X
 * profile images and they die upstream without warning (Nicki Minaj's already
 * has), so every one of them needs somewhere to land.
 *
 * Deliberately NOT gated behind an onLoad flag: a browser-cached image decodes
 * before React attaches the handler, so a skeleton that hides the <img> until
 * onLoad fires never clears. The same faces appear in the hero wall above, so
 * on this section that is the common case, not the edge case.
 */
function Face({ src, name, kind }: { src: string; name: string; kind: "person" | "show" }) {
  const [failed, setFailed] = useState(false);
  const shellClass = kind === "person" ? s.fnPerson : s.fnShow;
  const resolved = kind === "person" ? (src ? img(src) : "") : src ? artThumb(src, 320) : "";

  return (
    <span className={shellClass}>
      <span className={s.fnFaceInner}>
        {resolved && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resolved} alt="" loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <span className={s.fnInitials}>{initialsOf(name)}</span>
        )}
      </span>
    </span>
  );
}

/**
 * Share, routed through hooks/useShare — the app's ESLint-enforced chokepoint,
 * the same one the podcast page's share buttons use. It owns the `share_v1:*`
 * event and the platform action together, so a share cannot happen untracked;
 * hand-rolling `navigator.share` here would be the exact thing the rule bans.
 *
 * Falls back to copying the link where the native sheet does not exist (most
 * desktop browsers other than Safari and Chrome-on-macOS), rather than offering
 * a button that silently does nothing.
 */
function ShareButton({
  name,
  showName,
  showSlug,
  handle,
  href,
  votes,
}: {
  name: string;
  showName: string;
  showSlug: string;
  handle: string;
  href: string;
  votes: number;
}) {
  const podcastId = PODCAST_IDS[showSlug];
  // ABSOLUTE: useShare hands `url` straight to the clipboard and to the share
  // sheet, so a path would be copied as "/podcasts/…", useless anywhere.
  const url = `${SITE_URL}${href}`;
  const text = `${name} on ${showName}`;
  const { share, canNativeShare, copied } = useShare({
    target: podcastId
      ? {
          kind: "guest",
          podcastId,
          nomineeXHandle: handle,
          podcastName: showName,
          nomineeName: name,
          voteCount: votes,
        }
      : { kind: "content", contentType: "nomination", title: text, url },
    surface: "landing_live_nominations",
    url,
    text,
  });

  return (
    <button
      type="button"
      className={s.fnShare}
      title={copied ? "Link copied" : `Share ${text}`}
      aria-label={copied ? "Link copied" : `Share ${text}`}
      onClick={() => share(canNativeShare ? "native" : "copy_link")}
    >
      <Share2 size={16} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

/** The rows behind whichever pill is active. */
function TabPanel({ nomination, tab }: { nomination: FeaturedNomination; tab: FeaturedTabKey }) {
  if (tab === "comments") {
    return (
      <>
        {nomination.comments.slice(0, ROWS_PER_TAB).map((c) => (
          <div className={s.fnRow} key={c.comment}>
            <div className={s.fnRowBody}>
              <p className={s.fnQuote}>{c.comment}</p>
              <div className={s.fnRowMeta}>{c.name}</div>
            </div>
          </div>
        ))}
      </>
    );
  }

  // Three rows per tab, everywhere. The stage is one shared height (see the
  // slide comment), so the longest tab on the longest card sets the frame for
  // all four — an unbounded list would leave the thin slides mostly empty.
  const rows = topicsOfKind(nomination.topics, tab === "questions" ? "question" : "topic").slice(0, ROWS_PER_TAB);
  return (
    <>
      {rows.map((t) => (
        <div className={s.fnRow} key={t.title}>
          {/* The upvote total is real (topic_votes). A zero is shown as a zero:
              a drafted row nobody has backed yet is exactly what it looks like. */}
          <div className={s.fnRowVotes}>
            <span className={s.fnRowVotesN}>{t.votes}</span>
            <span className={s.fnRowVotesL}>{t.votes === 1 ? "upvote" : "upvotes"}</span>
          </div>
          <div className={s.fnRowBody}>
            <p className={s.fnRowTitle}>{t.title}</p>
            <div className={s.fnRowMeta}>{sourceLabel(t.source)}</div>
          </div>
        </div>
      ))}
    </>
  );
}

/**
 * One slide. Every slide stays mounted and grid-stacked with its siblings, so
 * the carousel is always as tall as its tallest card and advancing can never
 * move the page under the reader. Inactive slides use `visibility`, which also
 * takes their links out of the tab order for free.
 */
function FeaturedCard({
  nomination,
  active,
  onVote,
}: {
  nomination: FeaturedNomination;
  active: boolean;
  onVote: (nominee: Nominee) => void;
}) {
  const { activityAsOf } = useLandingData();
  const tabs = featuredTabs(nomination);
  const [tab, setTab] = useState<FeaturedTabKey>(tabs[0]?.key ?? "comments");
  // Past $100 pledged, money is the card's big figure; otherwise the vote count
  // is, at exactly the same size, with one meta line under it either way. The
  // rule lives in one helper shared with every other card surface, so this
  // poster cannot disagree with the same nomination on /explore.
  const stats = nominationCardStats({
    votes: nomination.votes,
    pledgeTotalCents: nomination.pledgeTotalCents,
    boostTotalCents: nomination.boostTotalCents,
    voteWord: "vote",
    // This poster's own wording for the vote lead, kept from before the redesign.
    voteLeadLabel: "votes so far",
  });

  return (
    <article
      className={active ? `${s.fnCard} ${s.fnCardActive}` : s.fnCard}
      aria-hidden={!active}
      role="group"
      aria-roledescription="slide"
      aria-label={`${nomination.name} on ${nomination.showName}`}
    >
      <ShareButton
        name={nomination.name}
        showName={nomination.showName}
        showSlug={nomination.showSlug}
        handle={nomination.handle}
        href={nomination.href}
        votes={nomination.votes}
      />
      <div className={s.fnPoster}>
        <div className={s.fnPair}>
          <Face src={nomination.imageUrl} name={nomination.name} kind="person" />
          {/* The app's own BlinkerArrow, gold: the swoosh that marks a flow
              between two marks everywhere else in the product. */}
          <BlinkerArrow size="md" tone="gold" />
          <Face src={nomination.showImageUrl} name={nomination.showName} kind="show" />
        </div>
        <div className={s.fnPosterName}>{nomination.name}</div>
        <div className={s.fnPosterShow}>on {nomination.showName}</div>
        <NominationCardStats
          stats={stats}
          podcastId={nomination.showId ?? ""}
          xHandle={nomination.handle || null}
          classes={{
            row: s.fnPosterCount,
            numeral: s.fnPosterCountN,
            label: s.fnPosterCountL,
            meta: s.statSub,
            hover: s.statHover,
          }}
        />
        {/* Directly under the count: the number is the total, this is the
            movement behind it. The SAME component every card renders, so the
            poster and the grid beneath it cannot describe one pairing two ways.
            `reserveHeight` is off here: this card stands alone rather than in a
            row that has to bottom out flat. */}
        <NominationActivityTicker
          activity={nomination.activity}
          asOf={activityAsOf}
          reserveHeight={false}
        />
        {/* Both ways through sit together, ranked: voting is the action the
            page is asking for, viewing the nomination is the alternative. */}
        <div className={s.fnActions}>
          <button
            type="button"
            className={s.fnPosterCta}
            tabIndex={active ? undefined : -1}
            onClick={() => {
              trackLandingCta("open_nomination", "featured_carousel", "engage_modal", {
                intent: "vote",
                nominee_x_handle: nomination.handle,
                podcast_slug: nomination.showSlug,
                vote_count: nomination.votes,
              });
              onVote(nomination);
            }}
          >
            Vote
          </button>
          <LandingTrackedLink
            className={s.fnView}
            href={nomination.href}
            tabIndex={active ? undefined : -1}
            trackingAction="open_nomination"
            trackingSurface="featured_carousel"
            trackingProperties={{
              intent: "view",
              nominee_x_handle: nomination.handle,
              podcast_slug: nomination.showSlug,
              vote_count: nomination.votes,
            }}
          >
            View nomination
          </LandingTrackedLink>
        </div>
      </div>

      {/* No heading on this side: the poster opposite already names the person
          and the show, and repeating the pairing here said the same thing
          twice across one card. The pills lead instead — the tablist carries
          its own label, and the card's aria-label still names the nomination
          for anyone who cannot see the poster. */}
      <div className={s.fnDetail}>
        {/* Only tabs with rows get a pill, and they do NOT cycle on their own:
            the carousel is already moving and two nested timers would be the
            section fighting the reader. */}
        <div className={s.fnTabs} role="tablist" aria-label="What supporters filed">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              tabIndex={active ? undefined : -1}
              className={tab === t.key ? `${s.fnTab} ${s.fnTabActive}` : s.fnTab}
              onClick={() => setTab(t.key)}
            >
              {t.label} <span className={s.fnTabCount}>{t.count}</span>
            </button>
          ))}
        </div>

        {/* Same grid-stack trick as the slides: every panel is laid out, so
            switching pills cannot resize the card either. */}
        <div className={s.fnPanels}>
          {tabs.map((t) => (
            <div
              key={t.key}
              role="tabpanel"
              aria-hidden={t.key !== tab}
              className={t.key === tab ? `${s.fnPanel} ${s.fnPanelActive}` : s.fnPanel}
            >
              <TabPanel nomination={nomination} tab={t.key} />
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

/**
 * ONE GRID NOMINATION — the shared card, with this page's adapters bolted on.
 *
 * The markup used to live here: a hand-written copy of the same anatomy
 * /explore had, which is how the two drifted (the grid's share bubble was
 * permanent, /explore's was hover-revealed; only this page showed live
 * activity; the two "View nomination" links were different elements). The card
 * is now components/nomination/card and this function is only what is genuinely
 * local to the landing:
 *
 *   - IMAGE RESOLUTION. The rows in data.ts carry RAW prod URLs, so a person's
 *     face goes through `img` and a show's artwork through `artThumb` (which
 *     rebuilds the imgix query for a small square — the baked max-w=3000 takes
 *     seconds to cold-render a 64px tile, j337). Every other surface hands the
 *     card already-resolved URLs; the asymmetry is real and stays here.
 *   - ANALYTICS. Both CTAs keep firing `open_nomination` with the identical
 *     properties they fired before, through this page's own tracked link.
 *
 * DELIBERATELY DROPPED: the rank-0-full-strength / rest-paler mark treatment.
 * A per-rank opacity on one surface is exactly the kind of divergence this
 * change exists to remove, and it was invisible to anyone who did not see the
 * two states side by side.
 */
function LandingNominationCard({ nominee }: { nominee: Nominee }) {
  const { activityAsOf } = useLandingData();
  const properties = {
    nominee_x_handle: nominee.handle,
    podcast_slug: nominee.showSlug,
    vote_count: nominee.votes,
  };

  return (
    <NominationCard
      surface="landing_live_nominations"
      guestName={nominee.name}
      guestImage={nominee.imageUrl ? img(nominee.imageUrl) : null}
      podcastName={nominee.showName}
      podcastImage={nominee.showImageUrl ? artThumb(nominee.showImageUrl, 320) : null}
      href={nominee.href}
      podcastId={nominee.showId ?? PODCAST_IDS[nominee.showSlug]}
      xHandle={nominee.handle}
      votes={nominee.votes}
      pledgeTotalCents={nominee.pledgeTotalCents}
      boostTotalCents={nominee.boostTotalCents}
      activity={nominee.activity}
      activityAsOf={activityAsOf}
      voteTarget={nomineeVoteTarget(nominee)}
      onVoteClick={() =>
        trackLandingCta("open_nomination", "live_nomination_grid", "engage_modal", {
          intent: "vote",
          ...properties,
        })
      }
      renderViewLink={({ href, className, ariaLabel, children, dataProps }) => (
        // Six cards means six of this link; the visible text stays short and the
        // accessible name carries the pairing, so a screen-reader user gets six
        // DISTINCT links instead of "View nomination" six times.
        <LandingTrackedLink
          className={className}
          href={href}
          aria-label={ariaLabel}
          {...dataProps}
          trackingAction="open_nomination"
          trackingSurface="live_nomination_grid"
          trackingProperties={{ intent: "view", ...properties }}
        >
          {children}
        </LandingTrackedLink>
      )}
    />
  );
}

/**
 * The live-nominations section. Sits between the mechanism (how it works) and
 * the argument (why dLogos): the claim that people are already asking is worth
 * more with the receipts directly under it.
 */
export function FeaturedNominations() {
  const router = useRouter();
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  const [cardRef, cardIn] = useReveal<HTMLDivElement>();
  const [gridRef, gridIn] = useReveal<HTMLDivElement>();

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const { featuredNominations, hotNominees } = useLandingData();
  const quickVote = useEngageQuickVote();
  // Vote opens the real quick-vote flow (instant thank-you, the actual
  // signature deferred to the modal's own comment-step submit). A static
  // fallback row with no live `showId` can't be voted on inline — send it to
  // the nomination page instead of a dead click.
  const handleVote = (nominee: Nominee) => {
    const target = nomineeVoteTarget(nominee);
    if (!target) {
      router.push(nominee.href);
      return;
    }
    quickVote.trigger(target);
  };
  // Both the carousel above and this grid draw from the same trending pool
  // (lib/load-delphi-landing.ts's hotNominees) — the carousel took the top 3
  // by votes, so the grid is just that pool minus those 3, in trending order
  // (not re-sorted by votes — see gridNominations).
  const grid = useMemo(
    () => gridNominations(
      hotNominees,
      featuredNominations.map((nomination) => nomination.handle),
      GRID_SIZE,
    ),
    [featuredNominations, hotNominees],
  );

  const count = featuredNominations.length;

  /**
   * The card advances on its own with no controls to steer it, so hover and
   * focus are the ONLY way to hold it still: without that, a reader partway
   * through a comment loses it, and a keyboard user tabbing into the card
   * would have it swapped out from under them.
   *
   * A timer, never an animation callback: rAF-driven callbacks are paused in a
   * hidden tab, so anything gated on one deadlocks permanently (g50). Timers
   * still fire when throttled.
   */
  useEffect(() => {
    if (paused || count <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => window.clearInterval(id);
  }, [paused, count]);

  return (
    <section className={s.section} id="featured-nominations">
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          <span className={s.eyebrow}>Live nominations</span>
          <h2 className={s.sectionHead}>Conversations the world wants now.</h2>
          <p className={s.bodyText} style={{ maxWidth: 580 }}>The hottest nominations open today.</p>
        </div>

        <div
          ref={cardRef}
          className={`${s.fnStage} ${s.reveal} ${cardIn ? s.revealIn : ""}`}
          role="region"
          aria-label="Featured nomination"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <div className={s.fnDeck}>
            {featuredNominations.map((n, i) => (
              <FeaturedCard key={n.handle} nomination={n} active={i === index} onVote={handleVote} />
            ))}
          </div>

          {count > 1 && (
            <div className={s.fnDots} role="tablist" aria-label="Choose a featured nomination">
              {featuredNominations.map((n, i) => (
                <button
                  key={n.handle}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-label={`${n.name} on ${n.showName}`}
                  className={i === index ? `${s.fnDot} ${s.fnDotActive}` : s.fnDot}
                  onClick={() => setIndex(i)}
                />
              ))}
            </div>
          )}
        </div>

        <div ref={gridRef} className={`${s.gridWrap} ${s.reveal} ${gridIn ? s.revealIn : ""}`}>
          {grid.map((n) => (
            <LandingNominationCard key={`${n.handle}-${n.showSlug}`} nominee={n} />
          ))}
        </div>

        {/* The way out of a curated handful into everything. Secondary, not
            primary: the primary action in this section is voting on one of
            the nominations above, and two competing purple buttons would say
            otherwise. Same treatment the blog section closes on. */}
        <div className={s.fnCtaRow}>
          <LandingTrackedLink
            className={s.btnSecondary}
            href="/explore"
            trackingAction="explore"
            trackingSurface="live_nomination_grid"
          >
            Explore all nominations
          </LandingTrackedLink>
        </div>
      </div>
      {quickVote.modal}
    </section>
  );
}
