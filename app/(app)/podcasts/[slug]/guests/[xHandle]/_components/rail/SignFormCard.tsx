import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Check, Info, Lightbulb, MessageSquare, Share2, Video, Wand2 } from "lucide-react";
import Text from "@/components/ui/atoms/typography/Text";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { NOMINATION_RAIL_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import { cn } from "@/utils/utils";
import { railHeadline, type RailHeadline } from "../../_lib/railHeadline";
import { PledgeHeadline } from "./PledgeHeadline";
import type { LiveSectionProps, SectionProps } from "../../_lib/sectionTypes";
import type { NominationLiveModel } from "../../_lib/liveModel";
import type { LiveTally } from "../../_lib/pageData";
import type { NominationViewer } from "../../_lib/types";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { dialog } from "../primitives/delegated";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";
import { VoteForm, type VoteFormPending, type VoteFormProfile } from "../islands/VoteForm";
import { LocalVoteRecovery } from "../islands/LocalVoteRecovery";
import { recoverVotedPart, type RecoverPart } from "../../_lib/viewerRecoveryActions";
import { sectionTarget } from "../../_lib/requestModel";
import { BackingRow } from "./BackingRow";
import { VoteCardSupporters } from "./VoteCardSupporters";
import { localVoteStorageKeys } from "../../_lib/championHub";

/**
 * THE SIGN CARD — `components/nomination/NominationSignForm.tsx` (+ its
 * `NominationSignedCard`), server-rendered.
 *
 * - The count, progress bar, goal line and backing row are server markup from
 *   the live model (the current count, never the saved page's). Only the form's inputs hydrate
 *   (`islands/VoteForm`), and only on the rail.
 * - Voted vs not comes from `model.data.viewer()`, read inside the card's live hole;
 *   an anonymous request never reads it.
 * - `variant="mobile"` is the canonical `mobileSheetMode` card: compact (count +
 *   progress + one Vote button) plus the fixed bottom Vote bar that
 *   `PageEffects` fades in (`data-mobile-vote-card` / `data-mobile-vote-bar`).
 *   Their Vote (`mobileVoteAttrs`) is canonical `handleMobileInlineVote`: signed
 *   in → the nominate flow's quick entry; signed out → the lazy full-screen form
 *   sheet (`islands/dialogs/VoteSheet`), with the iOS keyboard warmer
 *   (`[data-keyboard-warmer]`, focused by `ActionHost` inside the tap).
 *
 * Canonical renders the card only when the nominee has an X handle; this
 * renders it for any resolvable nominee (an X-less nominee votes through the
 * same flow).
 */

type Variant = "rail" | "mobile";

/**
 * THE VOTE CARD'S SURFACE, shared by the voted card and the sign form so the two states of the
 * one card cannot drift (the original's `VOTE_CARD_SURFACE`, Brian 2026-09-26, from the airy
 * prototype): larger radius, a hairline ring instead of a border, and a deep soft shadow that
 * lifts it off the page, in both themes as the prototype has it. The shadow reaches 28px past each
 * side and 56px below; the rail's scroller pads for both (`RailScroller`), and the rail's
 * `space-y-14` keeps the next card clear of it (page.tsx).
 */
const VOTE_CARD_SURFACE =
  "overflow-hidden rounded-[24px] border-0 bg-[#fdfaf5] ring-1 ring-[#342249]/[0.08] " +
  "shadow-[0_1px_0_rgba(52,34,73,0.04),0_28px_64px_-36px_rgba(52,34,73,0.42)] " +
  "dark:bg-[#171226] dark:ring-white/[0.08]";
/** The prototype card's padding, for both states (the original's `VOTE_CARD_PADDING`). */
const VOTE_CARD_CONTENT = "p-6 sm:p-7";

function formatCount(count: number): string {
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}K`;
  return count.toLocaleString();
}

/** The Button atom (`variant="primary" size="lg"`) — same classes, same inner wrapper.
 *  `href` renders it as a `next/link` with prefetch off (the site's link policy); no `href`
 *  keeps it a plain button, for the signed-out mobile Vote CTA (opens the lazy `vote-sheet`
 *  dialog instead). */
function PrimaryButton({
  href,
  className,
  children,
  ...rest
}: { href?: string; className?: string; children: React.ReactNode } & Record<string, unknown>) {
  const cls = cn(buttonVariants({ variant: "primary", size: "lg" }), className);
  if (href) {
    return (
      <SiteLink href={href} className={cls}>
        <div className="relative z-10 flex items-center justify-center gap-2">{children}</div>
      </SiteLink>
    );
  }
  return (
    <button type="button" className={cls} {...rest}>
      <div className="relative z-10 flex items-center justify-center gap-2">{children}</div>
    </button>
  );
}

function VotesInfo() {
  return (
    <HoverTip label="dLogos verifies that votes are from real people." side="bottom" bubbleClassName="z-50 max-w-[200px] mt-1.5">
      <button
        type="button"
        className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
        aria-label="About votes"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
    </HoverTip>
  );
}

function CountHeader({ count }: { count: number }) {
  return (
    <>
      <span className="text-5xl font-black tracking-tight text-gray-900 dark:text-white">{count.toLocaleString()}</span>
      <div className="flex items-center justify-center gap-1 mt-2">
        <Text variant="bodyS" as="span" className="text-gray-600 dark:text-gray-400 font-medium">
          Verified Votes
        </Text>
        <VotesInfo />
      </div>
    </>
  );
}

/** The card's headline from the live counts (`tally`); `count` is the viewer's own total where they voted. */
function headlineOf(model: NominationLiveModel, tally: LiveTally, count = tally.signatureCount): RailHeadline {
  return railHeadline({
    pledgeReady: model.pledgeReady,
    pledgeStats: tally.pledgeStats as Record<string, unknown> | null,
    signatureCount: count,
  });
}

function Headline({ headline }: { headline: RailHeadline }) {
  return headline.kind === "pledges" ? (
    <PledgeHeadline
      totalCents={headline.totalCents}
      goalCents={headline.goalCents}
      backers={headline.backers}
      votes={headline.votes}
      info={<VotesInfo />}
    />
  ) : (
    <CountHeader count={headline.count} />
  );
}

function HeadlineBar({ headline }: { headline: RailHeadline }) {
  return headline.kind === "pledges" ? (
    <ProgressBar value={headline.totalCents} goal={headline.goalCents} tone="pledge" />
  ) : (
    <ProgressBar value={headline.count} goal={headline.goal} />
  );
}

/** The bar's right-hand label: the next goal. A pledge headline states its goal inline instead. */
function goalLabel(headline: RailHeadline): string | null {
  return headline.kind === "pledges" ? null : `Next goal: ${formatCount(headline.goal)}`;
}

const PLEDGE_BAR_FILL = "linear-gradient(90deg, #e0c995 0%, #ffcc5f 55%, #f3b53d 100%)";

/** Static by design (canonical): the gradient look, no perpetual motion. */
function ProgressBar({ value, goal, tone = "vote" }: { value: number; goal: number; tone?: "vote" | "pledge" }) {
  const progress = goal > 0 ? Math.min((value / goal) * 100, 100) : 0;
  const fill = tone === "pledge" ? PLEDGE_BAR_FILL : "linear-gradient(90deg, #826bff, #826bff, #826bff)";
  return (
    <div className="relative h-2.5 rounded-full overflow-visible">
      <div className="absolute inset-0 bg-gray-200 dark:bg-dld-white/10 rounded-full shadow-inner" />
      <div
        className="absolute -inset-1 rounded-full opacity-50 blur-md"
        style={{ width: `calc(${progress}% + 8px)`, background: fill }}
      />
      <div className="absolute inset-y-0 left-0 rounded-full overflow-hidden" style={{ width: `${progress}%` }}>
        <div className="absolute inset-0" style={{ background: fill }} />
        <div
          className="absolute inset-x-0 top-0 h-1/2 rounded-t-full"
          style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0) 100%)" }}
        />
      </div>
    </div>
  );
}

// ─── Unvoted ────────────────────────────────────────────────────────────────

/** The mobile Vote buttons (compact card + sticky bar). Signed in → a
 *  Link straight into the nominate flow's quick entry; signed out →
 *  the lazy full-screen sheet (no route to prefetch). */
function mobileVoteAttrs(model: NominationLiveModel): { href: string } | Record<string, string> {
  if (model.isSignedIn) return { href: model.flowCtx.flowHrefs.quick };
  return {
    ...dialog("vote-sheet", {
      xHandle: model.xHandle ?? model.nomineeIdentifier,
      speakerName: model.nomineeName || "this guest",
    }),
    "data-focus-warmer": "",
  };
}

function voteFormProfile(viewer: NominationViewer | null): VoteFormProfile | null {
  const p = viewer?.profile;
  if (!p) return null;
  return {
    id: p.id ?? null,
    firstName: p.first_name ?? "",
    lastName: p.last_name ?? "",
    email: p.email ?? "",
    imageUrl: resolveAvatarSrc(p.image_url),
  };
}

function pendingFields(model: NominationLiveModel): VoteFormPending {
  const { podcast, nominee, resolvedNominee } = model.core;
  const speakerName = model.nomineeName || "this guest";
  return {
    podcastId: podcast.id,
    xHandle: model.xHandle ?? model.nomineeIdentifier,
    podcastSlug: podcast.slug ?? undefined,
    podcastName: podcast.name ?? undefined,
    podcastImageUrl: podcast.image_url ?? undefined,
    guestName: `${nominee?.first_name ?? ""} ${nominee?.last_name ?? ""}`.trim() || speakerName,
    guestImageUrl: nominee?.image_url ?? undefined,
    guestSlug: resolvedNominee.slug ?? nominee?.slug ?? undefined,
  };
}

function UnvotedCard({
  model,
  variant,
  viewer,
  tally,
}: {
  model: NominationLiveModel;
  variant: Variant;
  viewer: NominationViewer | null;
  tally: LiveTally;
}) {
  const headline = headlineOf(model, tally);
  return (
    <Card className={VOTE_CARD_SURFACE}>
      <CardContent className={VOTE_CARD_CONTENT}>
        <div className={cn("mb-5", headline.kind === "pledges" ? "text-left" : "text-center")}>
          <div className="mb-4">
            <Headline headline={headline} />
          </div>
          <HeadlineBar headline={headline} />
          {goalLabel(headline) ? (
            <div className="flex items-center justify-end mt-2">
              <p className="text-xs text-gray-500 dark:text-gray-400">{goalLabel(headline)}</p>
            </div>
          ) : null}
        </div>

        {variant === "mobile" ? (
          <PrimaryButton {...mobileVoteAttrs(model)} className="nom-cta h-[42px] w-full text-base">
            <Wand2 className="h-4 w-4" />
            Vote
          </PrimaryButton>
        ) : (
          <VoteForm
            isSignedIn={model.isSignedIn}
            speakerName={model.nomineeName || "this guest"}
            profile={voteFormProfile(viewer)}
            pending={pendingFields(model)}
          />
        )}

        <BackingRow
          pledge={model.pledgeReady}
          boost={model.boostReady}
          pledgeHref={model.flowCtx.flowHrefs.pledge}
          boostHref={model.flowCtx.flowHrefs.boost}
          className="mt-3"
        />
        <VoteCardSupporters model={model} />
      </CardContent>
    </Card>
  );
}

// ─── Voted (NominationSignedCard) ───────────────────────────────────────────

function SecondaryAction({ label, href, children }: { label: string; href?: string; children: React.ReactNode }) {
  const className =
    "flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/[0.06] dark:hover:text-white";
  return (
    <HoverTip label={label} side="top">
      <SiteLink
        href={href ?? "#"}
        aria-label={label}
        data-signed-action
        className={className}
      >
        {children}
      </SiteLink>
    </HoverTip>
  );
}

function VotedCard({ model, viewer, tally }: { model: NominationLiveModel; viewer: NominationViewer; tally: LiveTally }) {
  const stats = viewer.signerStats;
  const count = stats?.total_signatures || tally.signatureCount;
  const signatureNumber: number = stats?.signature_number || viewer.signature?.signature_number || 0;
  const hasOrdinal = signatureNumber > 0;
  const headline = headlineOf(model, tally, count);

  return (
    <div>
      <Card className={VOTE_CARD_SURFACE}>
        <CardContent className={VOTE_CARD_CONTENT}>
          <div className={headline.kind === "pledges" ? "text-left" : "text-center"}>
            <div className={headline.kind === "pledges" ? "mb-4" : "mb-5"}>
              <Headline headline={headline} />
            </div>
            <HeadlineBar headline={headline} />
            <div className="flex items-center justify-between mt-2">
              {hasOrdinal ? (
                // Left-anchored bubble: the ordinal sits at the card's left edge,
                // where Radix would have shifted it inside the (clipping) rail.
                <HoverTip label={COPY.voterOrdinalShare} side="top" bubbleClassName="left-0 translate-x-0">
                  <SiteLink
                    href={model.flowCtx.flowHrefs["voter-rally"]}
                    data-voter-ordinal
                    className="flex items-center gap-1 rounded-md text-[13.5px] font-medium text-emerald-600 underline decoration-dotted underline-offset-4 transition-colors hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
                  >
                    <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} />
                    {COPY.voterOrdinal(signatureNumber)}
                  </SiteLink>
                </HoverTip>
              ) : (
                <p className="flex items-center gap-1 text-[13.5px] font-medium text-emerald-600 dark:text-emerald-400">
                  <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} />
                  {COPY.voteConfirmedFallback}
                </p>
              )}
              {goalLabel(headline) ? <p className="text-xs text-gray-500 dark:text-gray-400">{goalLabel(headline)}</p> : null}
            </div>
          </div>

          <div className="mt-6">
            <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
              {COPY.nextStepEyebrow}
            </p>

            <PrimaryButton href={model.flowCtx.flowHrefs.rally} className="nom-cta h-[42px] w-full text-base">
              <Share2 className="h-4 w-4" />
              {COPY.shareLabel}
            </PrimaryButton>

            <BackingRow
              pledge={model.pledgeReady}
              boost={model.boostReady}
              pledgeHref={model.flowCtx.flowHrefs.pledge}
              boostHref={model.flowCtx.flowHrefs.boost}
              className="mt-2.5"
            />

            <div className="mt-4 flex items-center justify-center gap-2">
              <SecondaryAction label={COPY.recordVideo} href={model.flowCtx.flowHrefs.record}>
                <Video className="h-[18px] w-[18px]" />
              </SecondaryAction>
              <SecondaryAction label={COPY.sayWhy} href={model.flowCtx.flowHrefs.write}>
                <MessageSquare className="h-[18px] w-[18px]" />
              </SecondaryAction>
              <SecondaryAction label={COPY.suggestTopics} href="#shape">
                <Lightbulb className="h-[18px] w-[18px]" />
              </SecondaryAction>
            </div>
          </div>
          <VoteCardSupporters model={model} />
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Viewer-dependent halves ────────────────────────────────────────────────
// The card is a live hole (`page.tsx`): it renders once the viewer, the live count and the
// supporters list are read, inside its own boundary, so it needs no inner one.

/** The mobile bar's frame classes; the bar itself is static in `page.tsx` (PageEffects observes it). */
export const MOBILE_VOTE_BAR_CLASS =
  "md:hidden fixed inset-x-0 z-40 bg-white dark:bg-[#0d0718] px-3 pt-2 pb-0 transition-[opacity,transform,visibility] duration-[250ms] ease-out data-[visible=false]:invisible data-[visible=false]:pointer-events-none data-[visible=false]:translate-y-3 data-[visible=false]:opacity-0";
const STICKY_BUTTON_CLASS = "w-full shadow-lg shadow-purple-500/20";

export type VotedPartName = "card" | "sticky";

/** The voted card or the voted sticky button — what `recoverVotedPart` renders
 *  for a fan recovered from localStorage. */
export async function VotedPart({ model, part, viewer }: { model: NominationLiveModel; part: VotedPartName; viewer: NominationViewer }) {
  return part === "card" ? (
    <VotedCard model={model} viewer={viewer} tally={await model.data.tally()} />
  ) : (
    <PrimaryButton href={model.flowCtx.flowHrefs.rally} className={STICKY_BUTTON_CLASS}>
      Take the next step!
    </PrimaryButton>
  );
}

/**
 * Signed-out only: the server knows no viewer, but this browser may have voted
 * (anonymous / shallow sessions live in localStorage — the Pages route's
 * `nomination_signature_*` / `nomination_invite_code_*` / `userInfo`). The
 * island checks those and, on a match, swaps in the voted part.
 */
export function Recoverable({ model, part, children }: { model: NominationLiveModel; part: RecoverPart; children: React.ReactNode }) {
  return (
    <LocalVoteRecovery
      storageKeys={localVoteStorageKeys(model)}
      action={recoverVotedPart.bind(null, sectionTarget(model), part)}
    >
      {children}
    </LocalVoteRecovery>
  );
}

function StickyVoteButton({ model }: { model: NominationLiveModel }) {
  return (
    <PrimaryButton {...mobileVoteAttrs(model)} className={STICKY_BUTTON_CLASS}>
      <Wand2 className="h-4 w-4" />
      Vote
    </PrimaryButton>
  );
}

/** The mobile bar's button. Voted → the canonical "Take the next step!" (the rally step). */
export async function MobileStickyVote({ model }: LiveSectionProps) {
  if (!model.core.podcast?.id || !model.nomineeIdentifier) return null;
  if (!model.isSignedIn) {
    return (
      <Recoverable model={model} part="sticky">
        <StickyVoteButton model={model} />
      </Recoverable>
    );
  }
  const viewer = await model.data.viewer();
  if (!viewer?.signature) return <StickyVoteButton model={model} />;
  return (
    <PrimaryButton href={model.flowCtx.flowHrefs.rally} className={STICKY_BUTTON_CLASS}>
      Take the next step!
    </PrimaryButton>
  );
}

export async function SignFormCard({ model, variant }: LiveSectionProps & { variant: Variant }) {
  if (!model.core.podcast?.id || !model.nomineeIdentifier) return null;

  // The card's own parts: the live counts and, signed in, the viewer's row (both started in the first wave).
  const [viewer, tally] = await Promise.all([model.isSignedIn ? model.data.viewer() : null, model.data.tally()]);
  const card = viewer?.signature ? (
    <VotedCard model={model} viewer={viewer} tally={tally} />
  ) : model.isSignedIn ? (
    <UnvotedCard model={model} variant={variant} viewer={viewer} tally={tally} />
  ) : (
    <Recoverable model={model} part="card">
      <UnvotedCard model={model} variant={variant} viewer={null} tally={tally} />
    </Recoverable>
  );

  if (variant === "rail") return <div>{card}</div>;
  return (
    <>
      {!model.isSignedIn && (
        <input
          data-keyboard-warmer=""
          type="text"
          aria-hidden="true"
          tabIndex={-1}
          style={{ position: "absolute", opacity: 0, pointerEvents: "none", width: 1, height: 1, left: 0, top: 0, fontSize: 16 }}
        />
      )}
      {card}
    </>
  );
}
