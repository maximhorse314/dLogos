import { Suspense, type CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import e from "@/app/_shared/styles/explore.module.css";
import ps from "@/app/_shared/styles/polls.module.css";
import { getCategoryLabel } from "@/constants/categories";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { Poll } from "@/services/polls";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone, SectionFailed, TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { PollCard } from "@/app/_shared/sections/polls/islands/PollCard";
import { PublishPollNumbers, PublishViewerVotes } from "@/app/_shared/sections/polls/islands/liveNumbers";
import { startOgPage } from "@/app/_shared/share/ogImage";
import { ViewerHoles, ViewerSlot, type PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { loadPollGate, loadPollLive, loadRelated, loadViewerVotes } from "./_lib/loaders";
import { CARD_DEFAULT, POLL_FIT_IDS, POLL_FIT_ROOT, cardFitVars, relatedFitVars } from "./_lib/pollFit";
import { pollOgRef, startPageReads } from "./_lib/firstWave";
import { pollJsonLd, pollMetadata, pollUnavailableMetadata } from "./_lib/metadata";
import { RelatedPolls, RelatedPollsSkeleton } from "./_components/RelatedPolls";

/**
 * /polls/[slug]: frame first, daily tier (docs/routes/polls.md, docs/playbooks/page.md).
 *
 * - The default export is synchronous: the hero's frame and the back link are static. Every region
 *   awaits `params`, starts the page's one wave (`startPageReads`: every read keyed by the slug) and
 *   awaits only its own read inside its own `<Suspense>`: the subject line and the card the poll (the
 *   gate), the related polls theirs, the live hole the counts, the viewer hole the viewer's votes.
 * - `generateMetadata` runs the gate and calls `notFound()` for a missing poll: a real 404 for
 *   HTML-limited bots, 200 + noindex for browsers. A failed gate is never a 404: the head is the
 *   minimal one, and each region that shows the poll renders its own failure
 *   (`SectionErrorBoundary`); the related polls and the counts go on without it.
 * - The cards render the cached counts; the live hole hands them the current counts
 *   (`PublishPollNumbers`) and the viewer hole a signed-in viewer's own votes, read on the server in
 *   the same response (`PublishViewerVotes`); until then a signed-in visitor's cards show no vote
 *   state. A vote is the `votePoll` Server Action.
 */

type RouteProps = { params: Promise<{ slug: string }> };

/** The route's slug, with the page's one wave started. */
async function slugOf(params: RouteProps["params"]): Promise<string> {
  const { slug } = await params;
  startPageReads(slug);
  return slug;
}

/** The poll a region shows: a miss is the 404; a failed read throws into the region's error boundary. */
async function poll(params: RouteProps["params"]): Promise<Poll> {
  const gate = await loadPollGate(await slugOf(params));
  if (gate.kind === "missing") notFound();
  if (gate.kind === "unavailable") throw new Error("poll gate unavailable");
  return gate.poll;
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const slug = await slugOf(params);
  const gate = await loadPollGate(slug);
  // HTML-limited bots wait for metadata, so this is a real 404 for them (docs/playbooks/page.md §10).
  if (gate.kind === "missing") notFound();
  if (gate.kind === "unavailable") return pollUnavailableMetadata(slug);
  return pollMetadata(gate.poll, startOgPage(pollOgRef(slug)));
}

/** One real poll prerendered at build turns on saved pages for every other poll
 *  (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.poll.params();
}

/** JSON-LD and the page view: no output on the page. */
async function HeadRegion({ params }: RouteProps) {
  const p = await poll(params);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pollJsonLd(p)).replace(/</g, "\\u003c") }} />
      <BrowsePageEffects
        pageView={{
          event: ANALYTICS_EVENTS.polls.pollView,
          props: { poll_id: p.id, poll_slug: p.slug, subject_type: p.subject?.type ?? null, kind: p.kind, archetype: p.archetype },
        }}
      />
    </>
  );
}

/** The subject line and categories (`PollDetail` names no classes for them; unstyled, as on Pages). */
async function SubjectRegion({ params }: RouteProps) {
  const { subject, categories } = await poll(params);
  return (
    <div {...skeletonTarget("poll-subject")}>
      {subject && (
        <p>
          {subject.type === "podcast" ? "Asked on " : "About "}
          <SiteLink href={subject.href}>{subject.name}</SiteLink>
          {subject.podcastName && subject.type === "nomination" && (
            <>
              {" on "}
              <span>{subject.podcastName}</span>
            </>
          )}
        </p>
      )}
      {categories.length > 0 && (
        <p>
          {categories.map((c) => (
            <span key={c}>{getCategoryLabel(c)}</span>
          ))}
        </p>
      )}
    </div>
  );
}

function SubjectSkeleton() {
  return (
    <div aria-hidden="true" {...skeletonId("poll-subject")}>
      <p>
        <TextBone text="Asked on The Joe Rogan Experience" />
      </p>
      <p>
        <TextBone text="Technology" />
      </p>
    </div>
  );
}

async function CardRegion({ params }: RouteProps) {
  // The permalink IS this poll's page, so its question does not link to itself and is the page's h1.
  return (
    <div {...skeletonTarget("poll-card")}>
      <PollCard poll={await poll(params)} surface="polls_permalink" linkToPermalink={false} questionAs="h1" />
    </div>
  );
}

/** The card while the poll streams: one bone as tall as the card at its width (`_lib/pollFit.ts`). */
function CardSkeleton() {
  const style = { "--n": 1, "--i": 0, "--w": `var(--sk-pw,${CARD_DEFAULT.w})`, "--a": `var(--sk-pa,${CARD_DEFAULT.a})`, marginBottom: 0 } as CSSProperties;
  return (
    <div aria-hidden="true" {...skeletonId("poll-card")}>
      <div className={ps.skSlot} style={style}>
        <Bone className={`${ps.skSlotBone} rounded-[18px]`} />
      </div>
    </div>
  );
}

/** The card skeleton's fit, from the poll (no box: a `<style>`); nothing when the poll could not be read. */
async function CardFitRegion({ params }: RouteProps) {
  const gate = await loadPollGate(await slugOf(params));
  return gate.kind === "ok" ? <SkeletonFitStyle root={POLL_FIT_ROOT} id={POLL_FIT_IDS.card} vars={cardFitVars(gate.poll)} /> : null;
}

/** The related polls skeleton's fit, from their own read (no box: a `<style>`). */
async function RelatedFitRegion({ params }: RouteProps) {
  return <SkeletonFitStyle root={POLL_FIT_ROOT} id={POLL_FIT_IDS.related} vars={relatedFitVars(await loadRelated(await slugOf(params)))} />;
}

async function RelatedRegion({ params }: RouteProps) {
  return <RelatedPolls slug={await slugOf(params)} />;
}

/** The live hole: the current counts of the poll and its related polls, by the slug (never the gate). */
async function LiveNumbers({ params }: RouteProps) {
  const slug = await slugOf(params);
  // Request time only: a saved-page render would abort the uncached read.
  await connection();
  return <PublishPollNumbers value={await loadPollLive(slug)} />;
}

/** The page's one viewer hole: the signed-in viewer's own votes on the poll and its related ones, by the slug. */
function pollViewerHoles(slug: Promise<string>): PageHoleRenderer {
  return async function renderPollViewerHole(hole, viewer) {
    if (hole.id !== "votes" || !viewer.identity) return null;
    return <PublishViewerVotes votes={await loadViewerVotes(await slug, viewer.identity.profile_id)} />;
  };
}

export default function PollPermalinkPage({ params }: RouteProps) {
  return (
    <ViewerHoles render={pollViewerHoles(params.then((p) => p.slug))}>
      <div className={e.root} data-poll-root>
        {/* The skeleton fits: a `<style>` each, on its own read, no box. */}
        <Suspense>
          <CardFitRegion params={params} />
        </Suspense>
        <Suspense>
          <RelatedFitRegion params={params} />
        </Suspense>
        {/* JSON-LD and the page view: nothing visible to hold. */}
        <SectionErrorBoundary sectionId="poll-head" fallback={null}>
          <Suspense>
            <HeadRegion params={params} />
          </Suspense>
        </SectionErrorBoundary>
        {/* The live counts and the viewer's own votes, handed to the cards: no output of their own. */}
        <Suspense>
          <LiveNumbers params={params} />
        </Suspense>
        <ViewerSlot id="votes" pending="none">
          <PublishViewerVotes votes={{}} />
        </ViewerSlot>

        <section className={e.hero}>
          <ArcPattern className={e.heroArcs} size={430} />
          <div className={e.container}>
            <SiteLink href="/polls">
              <ArrowLeft size={15} aria-hidden="true" /> All polls
            </SiteLink>
            <SectionErrorBoundary sectionId="poll-subject" fallback={null}>
              <Suspense fallback={<SubjectSkeleton />}>
                <SubjectRegion params={params} />
              </Suspense>
            </SectionErrorBoundary>
          </div>
        </section>

        <div className={e.container}>
          <section className={e.section}>
            <SectionErrorBoundary sectionId="poll-card" fallback={<SectionFailed title="This poll" />}>
              <Suspense fallback={<CardSkeleton />}>
                <CardRegion params={params} />
              </Suspense>
            </SectionErrorBoundary>
          </section>

          <Suspense fallback={<RelatedPollsSkeleton />}>
            <RelatedRegion params={params} />
          </Suspense>
        </div>
      </div>
    </ViewerHoles>
  );
}
