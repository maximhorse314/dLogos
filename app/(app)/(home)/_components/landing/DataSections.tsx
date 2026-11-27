import { Suspense } from "react";
import Image from "next/image";
import { Share2 } from "lucide-react";
import s from "./landing.module.css";
import { PODCAST_IDS, type FeaturedNomination, type Nominee, type RelatedItem } from "@/lib/landing/data";
import { artThumb, img } from "@/lib/landing/imageUrls";
import {
  featuredTabs,
  formatVotes,
  gridNominations,
  initialsOf,
  nomineeVoteTarget,
  plural,
  sourceLabel,
  topicsOfKind,
  type FeaturedTabKey,
} from "@/lib/landing/logic";
import { categoriesFor, showsAskedOn, speakersAskedFor } from "@/lib/landing/trendingLogic";
import { initialsOfName } from "@/lib/landing/signalLogic";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { nominationCardStats, withoutPledgeStats } from "@/lib/pledging/cardPrimaryStat";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import { SITE_URL } from "@/lib/seo";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { share, tracked } from "@/app/_shared/primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { NominationCard } from "@/app/_shared/sections/nominationCard/NominationCard";
import { CardStats } from "@/app/_shared/sections/nominationCard/CardStats";
import { ActivityTicker } from "@/app/_shared/sections/nominationCard/ActivityTicker";
import { Bone, skeletonId, skeletonTarget, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { loadLanding, loadLandingNumbers, loadPosts, loadSignalActivity, numbersKey, offerPairOf, type LandingNumbers } from "../../_lib/loaders";
import { offerKey } from "@/app/_shared/lib/pledgeOffers";
import { LandingFace, LandingShow } from "./LandingFace";
import { intro, reveal } from "./reveal";
import { FeaturedDeck } from "./islands/FeaturedDeck";
import { FeaturedTabs } from "./FeaturedTabs";
import { UseCasesView, portraitsByTab } from "./UseCasesView";
import { SignalFeedView } from "./SignalFeedView";
import { ActionsView, OmniDemandView, OrbitView, tallyFor } from "./WhyDemoViews";
import { LazyActions, LazyOmniDemand, LazyOrbit, LazySignalFeed, LazyUseCases } from "./islands/lazy";

/**
 * The landing's data sections. Each section's frame and copy are static; the part that reads
 * `loadLanding()` (built at deploy) is its own region behind a skeleton of its shape
 * (docs/playbooks/page.md §5). The counts on the cards and trending rows and the activity band's
 * feed are the content tier's (`loadLandingNumbers`, `loadSignalActivity`: 5 minutes), the posts
 * refresh daily; nothing is read per request. Markup and classes are the Pages components'. What was a hook is an island (the carousel, tabs, demos); what was an `onClick`
 * is a link into the nominate flow or a `data-*` hook for the page's `ActionHost`. Below the
 * fold, each island's first state is server markup and its code loads late (`islands/lazy.tsx`);
 * the featured cards' pills are radios, with no JavaScript.
 */

const LANDING = "/";
const ROWS_PER_TAB = 3;
const GRID_SIZE = 6;
const SPEAKER_COUNT = 6;
const SHOW_COUNT = 5;

/** The flow on this pair, on the step it opens (the content tier's offer, read with the counts),
 *  or null when the pairing can't be identified by slug (the flow refuses X handles) — the vote
 *  then links to the nomination page. */
function voteHrefFor(n: Nominee, numbers: LandingNumbers): string | null {
  const pair = offerPairOf(n);
  if (!nomineeVoteTarget(n) || !pair) return null;
  return nominateFlowHref({ entry: "quick", podcast: pair.podcastSlug, guest: pair.nomineeSlug, returnTo: LANDING, pledgeOffer: numbers.offers[offerKey(pair)] ?? false });
}

/** A nominee's numbers: the content tier's, or the count its list was built with (a fallback row has no ids). */
function numbersOf(numbers: LandingNumbers, n: Nominee): { votes: number; activity: NominationActivity[] | undefined; asOf: string | undefined } {
  const key = numbersKey(n);
  const found = key ? numbers.nominations[key] : undefined;
  return found ? { votes: found.votes, activity: found.activity, asOf: numbers.asOf } : { votes: n.votes, activity: undefined, asOf: undefined };
}

/* ── Who it's for ──────────────────────────────────────────────────── */

export function UseCasesSection() {
  return (
    <section className={s.section}>
      <div className={s.container}>
        <div {...intro}>
          <span className={s.eyebrow}>Who it&apos;s for</span>
          <h2 className={s.sectionHead}>
            Everyone plays a part.
            <br />
            <span className={s.mutedLine}>Dialogos is shaped by:</span>
          </h2>
        </div>
        <Suspense fallback={<div {...skeletonId("use-cases")}><Bone className="mt-10 h-[907px] rounded-3xl md:h-[558px]" /></div>}>
          <UseCasesBody />
        </Suspense>
      </div>
    </section>
  );
}

async function UseCasesBody() {
  const { communityStats, nominees, wallShows } = await loadLanding();
  const data = {
    portraits: portraitsByTab(nominees, wallShows),
    fans: communityStats.find((stat) => stat.label === "Fans")?.value,
    nominations: communityStats.find((stat) => stat.label === "Nominations")?.value,
    revealClass: s.revealIn,
  };
  return (
    <div {...skeletonTarget("use-cases")}>
      <LazyUseCases {...data}>
        <UseCasesView {...data} tab="Fans" rotation={0} />
      </LazyUseCases>
    </div>
  );
}

/* ── Live nominations ──────────────────────────────────────────────── */

function TabPanel({ nomination, tab }: { nomination: FeaturedNomination; tab: FeaturedTabKey }) {
  if (tab === "comments") {
    return (
      <>
        {nomination.comments.slice(0, ROWS_PER_TAB).map((c, i) => (
          <div className={s.fnRow} key={`${i}:${c.comment}`}>
            <div className={s.fnRowBody}>
              <p className={s.fnQuote}>{c.comment}</p>
              <div className={s.fnRowMeta}>{c.name}</div>
            </div>
          </div>
        ))}
      </>
    );
  }
  const rows = topicsOfKind(nomination.topics, tab === "questions" ? "question" : "topic").slice(0, ROWS_PER_TAB);
  return (
    <>
      {rows.map((t) => (
        <div className={s.fnRow} key={t.title}>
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

function SlideStats({
  nomination,
  votes,
  activity,
  asOf,
  pledgingUi,
}: {
  nomination: FeaturedNomination;
  votes: number;
  activity: readonly NominationActivity[] | undefined;
  asOf: string | undefined;
  pledgingUi: boolean;
}) {
  const computed = nominationCardStats({
    votes,
    pledgeTotalCents: nomination.pledgeTotalCents,
    boostTotalCents: nomination.boostTotalCents,
    voteWord: "vote",
    voteLeadLabel: "votes so far",
  });
  const stats = pledgingUi ? computed : withoutPledgeStats(computed);
  return (
    <>
      <CardStats stats={stats} classes={{ row: s.fnPosterCount, numeral: s.fnPosterCountN, label: s.fnPosterCountL, meta: s.statSub }} />
      <ActivityTicker activity={activity} asOf={asOf} reserveHeight={false} className={s.fnTicker} />
    </>
  );
}

function FeaturedSlide({ nomination, numbers, pledgingUi }: { nomination: FeaturedNomination; numbers: LandingNumbers; pledgingUi: boolean }) {
  const podcastId = PODCAST_IDS[nomination.showSlug];
  const text = `${nomination.name} on ${nomination.showName}`;
  const url = `${SITE_URL}${nomination.href}`;
  const props = { nominee_x_handle: nomination.handle, podcast_slug: nomination.showSlug, vote_count: nomination.votes };
  const voteHref = voteHrefFor(nomination, numbers);
  const live = numbersOf(numbers, nomination);

  return (
    <>
      <button
        type="button"
        className={s.fnShare}
        title={`Share ${text}`}
        aria-label={`Share ${text}`}
        {...share(
          "native",
          {
            url,
            text,
            target: podcastId
              ? { kind: "guest", podcastId, nomineeSlug: nomination.slug ?? undefined, nomineeXHandle: nomination.handle, podcastName: nomination.showName, nomineeName: nomination.name, voteCount: nomination.votes }
              : { kind: "content", contentType: "nomination", title: text, url },
            surface: "landing_live_nominations",
          },
          "Link copied",
        )}
      >
        <Share2 size={16} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <div className={s.fnPoster}>
        <div className={s.fnPair}>
          <LandingFace
            src={nomination.imageUrl ? img(nomination.imageUrl) : ""}
            initials={initialsOf(nomination.name)}
            shell={s.fnPerson}
            inner={s.fnFaceInner}
            initialsClass={s.fnInitials}
            size={92}
          />
          <BlinkerArrow size="md" />
          <LandingShow
            src={nomination.showImageUrl ? artThumb(nomination.showImageUrl, 320) : ""}
            name={nomination.showName}
            shell={s.fnShow}
            inner={s.fnFaceInner}
            size={92}
          />
        </div>
        <div className={s.fnPosterName}>{nomination.name}</div>
        <div className={s.fnPosterShow}>on {nomination.showName}</div>
        <SlideStats nomination={nomination} votes={live.votes} activity={live.activity} asOf={live.asOf} pledgingUi={pledgingUi} />
        <div className={s.fnActions}>
          {voteHref ? (
            <SiteLink href={voteHref} className={s.fnPosterCta} {...tracked("open_nomination", "featured_carousel", { intent: "vote", ...props })}>
              Vote
            </SiteLink>
          ) : (
            <SiteLink href={nomination.href} className={s.fnPosterCta} {...tracked("open_nomination", "featured_carousel", { intent: "vote", ...props })}>
              Vote
            </SiteLink>
          )}
          <SiteLink className={s.fnView} href={nomination.href} {...tracked("open_nomination", "featured_carousel", { intent: "view", ...props })}>
            View nomination
          </SiteLink>
        </div>
      </div>
      <FeaturedTabs
        group={`fn-${nomination.showSlug}-${nomination.handle}`}
        tabs={featuredTabs(nomination).map((t) => ({ ...t, panel: <TabPanel nomination={nomination} tab={t.key} /> }))}
      />
    </>
  );
}

export function FeaturedNominations({ pledgingUi }: { pledgingUi: boolean }) {
  return (
    <section className={s.section} id="featured-nominations">
      <div className={s.container}>
        <div {...intro}>
          <span className={s.eyebrow}>Live nominations</span>
          <h2 className={s.sectionHead}>Conversations the world wants now.</h2>
          <p className={s.bodyText} style={{ maxWidth: 580 }}>The hottest nominations open today.</p>
        </div>

        <Suspense fallback={<FeaturedSkeleton />}>
          <FeaturedBody pledgingUi={pledgingUi} />
        </Suspense>

        <div className={s.fnCtaRow}>
          <SiteLink className={s.btnSecondary} href="/explore" {...tracked("explore", "live_nomination_grid")}>
            Explore all nominations
          </SiteLink>
        </div>
      </div>
    </section>
  );
}

function FeaturedSkeleton() {
  return (
    <div {...skeletonId("featured")} aria-hidden="true">
      <Bone className="mt-10 h-[860px] rounded-3xl md:h-[516px]" />
      <div className={s.gridWrap}>
        {Array.from({ length: GRID_SIZE }).map((_, i) => (
          <Bone key={i} className="h-[365px] rounded-2xl md:h-[351px]" />
        ))}
      </div>
    </div>
  );
}

async function FeaturedBody({ pledgingUi }: { pledgingUi: boolean }) {
  const [{ featuredNominations, hotNominees }, numbers] = await Promise.all([loadLanding(), loadLandingNumbers()]);
  const grid = gridNominations(
    hotNominees,
    featuredNominations.map((n) => n.handle),
    GRID_SIZE,
  );

  return (
    <div {...skeletonTarget("featured")}>
        <FeaturedDeck
          revealClass={s.revealIn}
          slides={featuredNominations.map((n) => ({
            key: `${n.handle}-${n.showSlug}`,
            label: `${n.name} on ${n.showName}`,
            content: <FeaturedSlide nomination={n} numbers={numbers} pledgingUi={pledgingUi} />,
          }))}
        />

        <div {...reveal(s.gridWrap)}>
          {grid.map((n) => {
            const props = { nominee_x_handle: n.handle, podcast_slug: n.showSlug, vote_count: n.votes };
            const live = numbersOf(numbers, n);
            return (
              <NominationCard
                key={`${n.handle}-${n.showSlug}`}
                surface="landing_live_nominations"
                guestName={n.name}
                guestImage={n.imageUrl ? img(n.imageUrl) : null}
                podcastName={n.showName}
                podcastImage={n.showImageUrl ? artThumb(n.showImageUrl, 320) : null}
                href={n.href}
                podcastId={n.showId ?? PODCAST_IDS[n.showSlug]}
                xHandle={n.handle}
                votes={live.votes}
                pledgeTotalCents={n.pledgeTotalCents}
                boostTotalCents={n.boostTotalCents}
                activity={live.activity}
                activityAsOf={live.asOf}
                voteHref={voteHrefFor(n, numbers)}
                pledgingUi={pledgingUi}
                voteTracking={tracked("open_nomination", "live_nomination_grid", { intent: "vote", ...props })}
                viewTracking={tracked("open_nomination", "live_nomination_grid", { intent: "view", ...props })}
              />
            );
          })}
        </div>
    </div>
  );
}

/* ── Signal band ───────────────────────────────────────────────────── */

export function SignalBand() {
  return (
    <section className={s.section} id="signal">
      <div className={s.container}>
        <Suspense fallback={<div className="mt-5" {...skeletonId("signal-stats")}><Bone className="h-[216px] rounded-2xl md:h-[192px]" /></div>}>
          <SignalStats />
        </Suspense>
        <Suspense fallback={<SignalFeedSkeleton />}>
          <LiveSignalFeed />
        </Suspense>
      </div>
    </section>
  );
}

/** The counters (the site's totals, built at deploy). */
async function SignalStats() {
  const { communityStats, directoryStats } = await loadLanding();
  const cell = (stat: { value: string; label: string }) => (
    <div key={stat.label} className={s.statCell}>
      <span className={s.statValue}>{stat.value}</span>
      <span className={s.statLabel}>{stat.label}</span>
    </div>
  );
  return (
    <div className={s.statBand} {...skeletonTarget("signal-stats")}>
      <div className={s.statGroup}>{communityStats.map(cell)}</div>
      <div className={s.statRule} aria-hidden="true" />
      <div className={s.statGroup}>{directoryStats.map(cell)}</div>
    </div>
  );
}

/** The activity feed (content tier). */
async function LiveSignalFeed() {
  const { rows, asOf } = await loadSignalActivity();
  const avatars = Object.fromEntries(
    rows.map((row) => [
      row.id,
      <>
        <HexagonVoterAvatar src={row.actorImage || undefined} initials={initialsOfName(row.actorName)} size="sm" className={`${s.actorHex} !w-[30px] !h-[30px] shrink-0`} />
        <span className="sr-only">{row.actorName}</span>
      </>,
    ]),
  );
  return (
    <div {...skeletonTarget("signal-feed")}>
      <LazySignalFeed rows={rows} asOf={asOf} avatars={avatars}>
        <SignalFeedView rows={rows} asOf={asOf} avatars={avatars} tab="all" />
      </LazySignalFeed>
    </div>
  );
}

/** The feed's card while it streams: the tab bar and its link, then five rows. */
function SignalFeedSkeleton() {
  return (
    <div className={s.feedCard} {...skeletonId("signal-feed")} aria-hidden="true">
      <div className={s.feedHead}>
        <Bone className="h-[45px] w-72 max-w-full rounded-full" />
        <Bone className="h-5 w-28 rounded-full" />
      </div>
      <div className={s.feedScroller}>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className={s.feedRow}>
            <Bone className="h-[30px] w-[30px] shrink-0 rounded-full" />
            <Bone className="h-3.5 w-2/3 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Why dLogos ────────────────────────────────────────────────────── */

function RevealCard({ title, body, wide, children }: { title: string; body: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div {...reveal(wide ? `${s.featureCard} ${s.featureCardWide}` : s.featureCard)}>
      <h3 className={s.cardTitle}>{title}</h3>
      <p className={s.featureBody}>{body}</p>
      <div className={s.featureDemo}>{children}</div>
    </div>
  );
}

/** A demo's box while the landing's data streams, measured (2026-10-10). */
const DEMO_HEIGHT: Record<string, string> = { "why-demand": "h-[524px] md:h-[305px]", "why-orbit": "h-[288px] md:h-[428px]" };

function DemoSkeleton({ id }: { id: string }) {
  return (
    <div {...skeletonId(id)}>
      <Bone className={`w-full rounded-2xl ${DEMO_HEIGHT[id]}`} />
    </div>
  );
}

async function OmniDemand() {
  const { wallShows, showTopSpeakers } = await loadLanding();
  const tally = tallyFor(wallShows, showTopSpeakers);
  return (
    <div {...skeletonTarget("why-demand")}>
      <LazyOmniDemand tally={tally}>
        <OmniDemandView tally={tally} />
      </LazyOmniDemand>
    </div>
  );
}

async function Orbit() {
  const { orbitPods } = await loadLanding();
  return (
    <div {...skeletonTarget("why-orbit")}>
      {orbitPods[0] && (
        <LazyOrbit orbitPods={orbitPods}>
          <OrbitView pod={orbitPods[0]} />
        </LazyOrbit>
      )}
    </div>
  );
}

export function WhySection() {
  return (
    <section className={s.section} id="why">
      <div className={s.container}>
        <div {...intro}>
          <span className={s.eyebrow}>Why dLogos</span>
          <h2 className={s.sectionHead}>
            You are not the only person
            <br />
            <span className={s.mutedLine}>who wants this conversation.</span>
          </h2>
        </div>
        <div className={s.featureGrid}>
          <RevealCard
            title="Millions of people want to shape dialogue now"
            body="The same ask is scattered across social media, where nobody can count it. dLogos gives it one address and one public number."
          >
            <Suspense fallback={<DemoSkeleton id="why-demand" />}>
              <OmniDemand />
            </Suspense>
          </RevealCard>
          <RevealCard
            title="Make the ask impossible to ignore."
            body="Vote, shape the questions, rally your people, boost the reach, pledge the money. All of it in public, on one page."
          >
            <LazyActions>
              <ActionsView />
            </LazyActions>
          </RevealCard>
          <RevealCard
            wide
            title="Every signal lands on one page"
            body="Audience demand stops being scattered across the Internet and becomes actionable for podcast hosts"
          >
            <Suspense fallback={<DemoSkeleton id="why-orbit" />}>
              <Orbit />
            </Suspense>
          </RevealCard>
        </div>
      </div>
    </section>
  );
}

/* ── Trending ──────────────────────────────────────────────────────── */

function Mark({ kind, name, imageUrl, className }: { kind: "person" | "show"; name: string; imageUrl: string; className?: string }) {
  const base = kind === "person" ? s.trPerson : s.trShow;
  const shell = className ? `${base} ${className}` : base;
  if (kind === "show") {
    return <LandingShow src={imageUrl ? artThumb(imageUrl) : ""} name={name} shell={shell} inner={s.trFaceInner} size={52} decorative />;
  }
  return (
    <LandingFace
      src={imageUrl ? img(imageUrl) : ""}
      initials={initialsOf(name)}
      shell={shell}
      inner={s.trFaceInner}
      initialsClass={s.trInitials}
      size={52}
      decorative
    />
  );
}

function MarkStack({ kind, items, label }: { kind: "person" | "show"; items: RelatedItem[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <span className={s.trStack} title={label} aria-label={label} role="img">
      {items.map((item, i) => (
        <span key={item.href} className={s.trStackSlot} style={{ zIndex: items.length - i }}>
          <Mark kind={kind} name={item.name} imageUrl={item.imageUrl} className={s.trStackMark} />
        </span>
      ))}
    </span>
  );
}

/** A row's "N nominations · M votes", the counts it was built with. */
function TrendingMeta({ nominations, votes, alwaysVotes = false }: { nominations: number; votes: number; alwaysVotes?: boolean }) {
  return (
    <span className={s.trMeta}>
      {formatVotes(nominations)} {plural("nomination", nominations)}
      {(alwaysVotes || votes > 0) && (
        <>
          {" · "}
          {formatVotes(votes)} {plural("vote", votes)}
        </>
      )}
    </span>
  );
}

/** A trending list while it streams: its rows in the rows' own classes (rank, mark, name, meta). */
function TrendingRowsSkeleton({ id, rows, kind }: { id: string; rows: number; kind: "person" | "show" }) {
  return (
    <ol className={s.trList} {...skeletonId(id)} aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i}>
          <div className={s.trRow}>
            <span className={s.trRank}>{i + 1}</span>
            <Bone className={`h-[52px] w-[52px] shrink-0 ${kind === "person" ? "rounded-full" : "rounded-xl"}`} />
            <span className={s.trRowBody}>
              <span className={s.trName}>
                <TextBone text="Speaker Name" />
              </span>
              <TrendingMetaSkeleton />
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

function TrendingMetaSkeleton() {
  return (
    <span className={s.trMeta}>
      <TextBone text="00 nominations · 000 votes" />
    </span>
  );
}

export async function TrendingSpeakers() {
  const [{ trendingSpeakerList, speakerTopShows, speakerNominations }, numbers] = await Promise.all([loadLanding(), loadLandingNumbers()]);
  const speakers = trendingSpeakerList.slice(0, SPEAKER_COUNT);
  return (
            <ol className={s.trList} {...skeletonTarget("trending-speakers")}>
              {speakers.map((sp, i) => {
                const asked = showsAskedOn(sp.handle, undefined, speakerTopShows);
                const nominations = speakerNominations[sp.handle];
                const live = sp.profileId ? numbers.speakers[sp.profileId] : undefined;
                return (
                  <li key={sp.handle}>
                    <SiteLink href={sp.href} className={s.trRow}>
                      <span className={s.trRank}>{i + 1}</span>
                      <Mark kind="person" name={sp.name} imageUrl={sp.imageUrl} />
                      <span className={s.trRowBody}>
                        <span className={s.trName}>{sp.name}</span>
                        {nominations ? (
                          <TrendingMeta nominations={live?.podcasts ?? nominations} votes={live?.votes ?? sp.totalVotes} />
                        ) : (
                          <span className={s.trPills}>
                            {categoriesFor(sp.handle).map((c) => (
                              <span className={s.trPill} key={c}>
                                {c}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                      <MarkStack kind="show" items={asked} label={`Asked on ${asked.map((a) => a.name).join(", ")}`} />
                    </SiteLink>
                  </li>
                );
              })}
            </ol>
  );
}

async function TrendingShows() {
  const [{ trendingShows, showTopSpeakers }, numbers] = await Promise.all([loadLanding(), loadLandingNumbers()]);
  const shows = trendingShows.slice(0, SHOW_COUNT);
  return (
            <ol className={s.trList} {...skeletonTarget("trending-shows")}>
              {shows.map((show, i) => {
                const wanted = speakersAskedFor(show.slug, undefined, showTopSpeakers);
                const live = show.id ? numbers.podcasts[show.id] : undefined;
                return (
                  <li key={show.slug}>
                    <SiteLink href={`/podcasts/${show.slug}`} className={s.trRow}>
                      <span className={s.trRank}>{i + 1}</span>
                      <Mark kind="show" name={show.name} imageUrl={show.imageUrl} />
                      <span className={s.trRowBody}>
                        <span className={s.trName}>{show.name}</span>
                        <TrendingMeta nominations={live?.nominations ?? show.nominations} votes={live?.votes ?? show.votes} alwaysVotes />
                      </span>
                      <MarkStack kind="person" items={wanted} label={`Most asked for: ${wanted.map((w) => w.name).join(", ")}`} />
                    </SiteLink>
                  </li>
                );
              })}
            </ol>
  );
}

export function TrendingSection() {
  return (
    <section className={s.section} id="trending">
      <div className={s.container}>
        <div className={s.trGrid} data-reveal={s.trGridIn}>
          <div className={s.trCol}>
            <div className={s.trColHead}>
              <h3 className={s.trTitle}>Trending speakers</h3>
              <SiteLink href="/speakers" className={s.trAll}>
                View all speakers
              </SiteLink>
            </div>
            <p className={s.trSub}>The speakers fans keep asking for</p>
            <Suspense fallback={<TrendingRowsSkeleton id="trending-speakers" rows={SPEAKER_COUNT} kind="person" />}>
              <TrendingSpeakers />
            </Suspense>
          </div>

          <div className={s.trCol}>
            <div className={s.trColHead}>
              <h3 className={s.trTitle}>Trending podcasts</h3>
              <SiteLink href="/podcasts" className={s.trAll}>
                View all podcasts
              </SiteLink>
            </div>
            <p className={s.trSub}>Ranked by fan demand</p>
            <Suspense fallback={<TrendingRowsSkeleton id="trending-shows" rows={SHOW_COUNT} kind="show" />}>
              <TrendingShows />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Blog ──────────────────────────────────────────────────────────── */

async function BlogCards() {
  const posts = await loadPosts();
  return (
      <div {...skeletonTarget("blog")}>
        <div {...reveal(s.blogRow)}>
          {posts.map((post) => (
            <SiteLink key={post.slug} className={s.blogCard} href={post.href} {...tracked("view_blog", "blog", { blog_slug: post.slug })}>
              {img(post.coverImageUrl) ? (
                <Image
                  className={s.blogArt}
                  src={img(post.coverImageUrl)}
                  alt=""
                  width={800}
                  height={450}
                  sizes="(max-width: 900px) 100vw, 440px"
                  // The stylesheet sizes it (width 100%, aspect-ratio 16/9); without
                  // this the height attribute would pin it at 450px.
                  style={{ height: "auto" }}
                />
              ) : (
                <span className={s.blogArt} aria-hidden="true" />
              )}
              <div className={s.blogMeta}>
                <div className={s.blogPills}>
                  <span className={s.blogPill}>{post.category}</span>
                  <span className={s.blogPillRead}>{post.readLabel}</span>
                </div>
                <h3 className={s.blogTitle}>{post.title}</h3>
                <p className={s.blogDek}>{post.dek}</p>
                <div className={s.blogStamp}>
                  <span>{post.dateLabel}</span>
                  <span className={s.blogMore}>Read more</span>
                </div>
              </div>
            </SiteLink>
          ))}
        </div>
      </div>
  );
}

export function BlogSection() {
  return (
    <section className={s.section} id="blog">
      <div className={s.container}>
        <div {...intro}>
          <h2 className={s.sectionHead}>From the blog of Dialogos</h2>
          <p className={s.bodyText} style={{ maxWidth: 520 }}>
            What the demand data says about the conversations nobody has booked yet. The three most recent posts.
          </p>
        </div>

        <Suspense
          fallback={
            <div className={s.blogRow} {...skeletonId("blog")}>
              {/* Measured (2026-10-10): three cards a row from md, stacked below it. */}
              {Array.from({ length: 3 }).map((_, i) => (
                <Bone key={i} className={`w-full rounded-2xl md:h-[478px] ${i === 0 ? "h-[410px]" : "h-[434px]"}`} />
              ))}
            </div>
          }
        >
          <BlogCards />
        </Suspense>

        <div className={s.blogCtaRow}>
          <SiteLink className={s.btnSecondary} href="/blog" {...tracked("view_blog", "blog")}>
            Read the blog
          </SiteLink>
        </div>
      </div>
    </section>
  );
}
