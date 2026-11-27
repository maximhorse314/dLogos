"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { ArrowRight, RotateCcw, X } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import x from "../fanHome.module.css";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCents } from "@/lib/pledging/shared";
import { nominationActivityKey, type NominationActivity } from "@/lib/nomination/activityTypes";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { PersonMark } from "@/app/_shared/sections/nominationCard/Marks";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { NominationCard } from "@/app/_shared/sections/nominationCard/NominationCard";
import {
  GREETINGS,
  STEP_META,
  buildNextActions,
  cardPrimaryFor,
  engagementTotals,
  formatCount,
  goalCaption,
  nextStep,
  provenSteps,
  selfActivity,
  stepsDone,
  visibleSteps,
} from "../lib/fanLogic";
import { pledgesByCampaign, standingPledgeCents, withPledges, type PledgeInput } from "../lib/fanDataLogic";
import type { ActionRow, Campaign, WatchEpisode } from "../lib/types";
import type { StatKey } from "./StatModal";
import { imageUrlOr } from "@/lib/images/renderable";
import { loadMyPledges } from "@/app/_shared/pledges/actions";

/**
 * THE DASHBOARD'S INTERACTIVE BOARD — `prototypes/fan-home/components/`
 * `FanHomeView` + `Masthead` + `NextActions` + `CampaignBoard`, copied as one
 * island because they share two pieces of client state:
 *
 * - **Dismissed next actions** — view state for this visit; the masthead's
 *   tagline counts the same filtered rows the band shows.
 * - **The fan's pledges** — read on the server in the board's own statement
 *   (`serverPledges`) when the identity cookie carries the Supabase user a deep
 *   sign-in verified (still linked to the profile); else read from HERE through
 *   `loadMyPledges`, with the fan's own access token (a cookie minted before the
 *   claim, or by the email-only sign-in, is not proof for money). Folded into
 *   the server's campaigns with `withPledges`: the `pledged` step, the
 *   drill-down states, the Pledges cell's amount. Read only where the pledging
 *   UI is on — elsewhere nothing on the page shows a pledge.
 *
 * Everything else is server data (props). The static sections (updates,
 * episodes, suggestions, the empty state) are Server Components passed in as
 * `updates` / `children`. Cards are the shared hook-free `NominationCard`.
 */

const StatModal = dynamic(() => import("./StatModal").then((m) => m.StatModal), { ssr: false });

/** How many campaigns a page of the board shows before "Load more". */
const PAGE_SIZE = 12;

/* ── Greeting ────────────────────────────────────────────────────── */

const noopSubscribe = () => () => {};
function greetingNow(): string {
  const h = new Date().getHours();
  return `Good ${h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"}`;
}

/** The time-of-day greeting is the VIEWER's clock: the server renders the
 *  neutral form, the client swaps in the time-aware one after hydration. */
function useGreeting(): string {
  return useSyncExternalStore(noopSubscribe, greetingNow, () => "Welcome back");
}

/* ── Pledges ─────────────────────────────────────────────────────── */

function usePledges(enabled: boolean): PledgeInput[] | null {
  const [pledges, setPledges] = useState<PledgeInput[] | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    (async () => {
      // No session token (`useOptionalAccessToken`'s rule): no request, and the
      // Pledges cell keeps "Soon".
      const { getFEAccessToken } = await import("@/utils/auth");
      const token = await getFEAccessToken().catch(() => null);
      if (!token || cancelled) return;
      try {
        const result = await loadMyPledges(token);
        if (!cancelled && result.success && Array.isArray(result.data)) setPledges(result.data as PledgeInput[]);
      } catch (error) {
        console.error("[dashboard] pledges read failed", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return pledges;
}

/* ── The island ──────────────────────────────────────────────────── */

export function DashboardBoard({
  firstName,
  campaigns: serverCampaigns,
  episodes,
  pledgingUi,
  empty,
  serverPledges,
  activity,
  activityAsOf,
  updates,
  children,
}: {
  firstName: string;
  campaigns: Campaign[];
  episodes: WatchEpisode[];
  pledgingUi: boolean;
  /** Nothing backed yet: the onboarding state (children carry it). */
  empty: boolean;
  /** The fan's pledges as the server read them (a verified backer), or null: then the island reads them. */
  serverPledges: PledgeInput[] | null;
  activity: Record<string, NominationActivity[]>;
  activityAsOf?: string;
  /** The updates panel's own boundary (a fixed frame beside the next actions); null in the onboarding state. */
  updates: React.ReactNode;
  children: React.ReactNode;
}) {
  const clientPledges = usePledges(pledgingUi && !empty && serverPledges === null);
  const pledges = serverPledges ?? clientPledges;
  const campaigns = pledges ? withPledges(serverCampaigns, pledgesByCampaign(pledges)) : serverCampaigns;
  const pledgedCents = pledges ? standingPledgeCents(pledges) : null;

  const [dismissed, setDismissed] = useState<string[]>([]);
  const allActions = buildNextActions(campaigns, episodes, pledgingUi);
  const actionRows = allActions.filter((r) => !dismissed.includes(r.id));
  const dismissedRows = allActions.filter((r) => dismissed.includes(r.id));

  return (
    <>
      <Masthead
        variant={empty ? "empty" : "full"}
        firstName={firstName}
        campaigns={campaigns}
        pledgedCents={pledgedCents}
        pledgingUi={pledgingUi}
      />
      <div className={x.page}>
        {empty ? (
          children
        ) : (
          <>
            <div className={x.split}>
              <NextActions
                rows={actionRows}
                dismissed={dismissedRows}
                onDismiss={(id) => setDismissed((d) => [...d, id])}
                onRestore={(id) => setDismissed((d) => d.filter((v) => v !== id))}
              />
              {updates}
            </div>
            <CampaignBoard campaigns={campaigns} pledgingUi={pledgingUi} activity={activity} activityAsOf={activityAsOf} />
            {children}
          </>
        )}
      </div>
    </>
  );
}

/* ── Masthead ────────────────────────────────────────────────────── */

function Masthead({
  variant,
  firstName,
  campaigns,
  pledgedCents,
  pledgingUi,
}: {
  variant: "full" | "empty";
  firstName: string;
  campaigns: Campaign[];
  pledgedCents: number | null;
  pledgingUi: boolean;
}) {
  const [openStat, setOpenStat] = useState<StatKey | null>(null);
  const greeting = useGreeting();
  const totals = engagementTotals(campaigns);

  // Questions is omitted: /api/v2/topics has no per-creator filter, so a real
  // fan's figure is unreadable (the Pages rail shows it for the sample only).
  const cells: Array<{ key: StatKey; label: string; value: string; soon?: boolean }> = [
    { key: "votes", label: "Votes", value: formatCount(totals.votes) },
    { key: "comments", label: "Comments", value: formatCount(totals.comments) },
    { key: "shares", label: "Shares", value: formatCount(totals.shares) },
    { key: "topics", label: "Topics", value: formatCount(totals.topics) },
    { key: "boosts", label: "Boosts", value: formatCount(totals.boosts) },
  ];
  if (pledgingUi && totals.pledges > 0 && pledgedCents !== null && pledgedCents > 0) {
    cells.push({ key: "pledges", label: "Pledges", value: formatCents(pledgedCents) });
  } else {
    cells.push({ key: "pledges", label: "Pledges", value: "Soon", soon: true });
  }

  return (
    <div className={x.band}>
      <ArcPattern size={520} className={x.bandArcs} />

      <div className={x.bandInner}>
        <div className={x.bandCopy}>
          <div className={`${x.eyebrowRule} ${x.eyebrowPlain}`}>
            <span className={x.eyebrow}>Your dashboard</span>
          </div>
          {/* Every greeting in one grid cell, only the current one shown: the swap after hydration
              changes no box (the title is as tall as its longest form, `skeletonFit.ts`). */}
          <h1 className={x.pageTitle}>
            <span className="grid">
              {GREETINGS.map((g) => (
                <span key={g} className="[grid-area:1/1]" style={g === greeting ? undefined : { visibility: "hidden" }} aria-hidden={g === greeting ? undefined : true}>
                  {g}, {firstName}.
                </span>
              ))}
            </span>
          </h1>
          <p className={x.tagline}>
            {variant === "empty" ? "Your first campaign is one vote away." : "Here's how you are stewarding dialogos."}
          </p>
        </div>

        {variant === "full" && (
          <div
            data-fan-stats
            data-stat-remainder={cells.length % 3 === 0 ? undefined : String(cells.length % 3)}
            className={x.statGrid}
          >
            {cells.map((cell) => (
              <button
                key={cell.key}
                type="button"
                disabled={cell.soon}
                onClick={() => !cell.soon && setOpenStat(cell.key)}
                aria-label={cell.soon ? `${cell.label}: coming soon` : `Open your ${cell.label.toLowerCase()}`}
                data-fan-stat={cell.key}
                className={x.statCell}
              >
                <div className={cell.soon ? x.statSoon : x.statValue}>{cell.value}</div>
                <div className={x.statLabel}>{cell.label}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      {openStat !== null && <StatModal openKey={openStat} onClose={() => setOpenStat(null)} campaigns={campaigns} />}
    </div>
  );
}

/* ── Next actions ────────────────────────────────────────────────── */

function NextActions({
  rows,
  dismissed,
  onDismiss,
  onRestore,
}: {
  rows: ActionRow[];
  dismissed: ActionRow[];
  onDismiss: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const [showDismissed, setShowDismissed] = useState(false);
  if (rows.length === 0 && dismissed.length === 0) return null;

  return (
    <section aria-labelledby="next-actions-h" className={x.panelLead} data-next-actions>
      <div className={x.panelHead}>
        <h2 id="next-actions-h" className={x.panelTitle}>
          Next actions
        </h2>
        {dismissed.length > 0 && (
          <button
            type="button"
            data-toggle-dismissed
            aria-expanded={showDismissed}
            onClick={() => setShowDismissed((v) => !v)}
            className={x.ghostBtn}
          >
            {showDismissed ? "Hide dismissed" : `Dismissed (${dismissed.length})`}
          </button>
        )}
      </div>

      <ul className={x.rowList}>
        {rows.map((r) => (
          <li key={r.id} className={x.row}>
            <SiteLink href={r.href} className={x.rowLink}>
              <span className={`${x.chip} ${x.chipViolet} ${x.chipWide}`}>{r.chip}</span>
              <span className={x.rowBody}>
                <span className={x.rowLabel}>{r.label}</span>
                <span className={x.rowDetail}>{r.detail}</span>
              </span>
              <ArrowRight className={x.rowArrow} aria-hidden="true" />
            </SiteLink>
            <button type="button" data-dismiss-action={r.id} aria-label={`Dismiss: ${r.label}`} onClick={() => onDismiss(r.id)} className={x.iconBtn}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}

        {showDismissed &&
          dismissed.map((r) => (
            <li key={r.id} data-dismissed-row={r.id} className={`${x.row} ${x.rowDim}`}>
              <SiteLink href={r.href} className={x.rowLink}>
                <span className={`${x.chip} ${x.chipLine} ${x.chipWide}`}>{r.chip}</span>
                <span className={`${x.rowBody} ${x.rowStruck}`}>{r.label}</span>
              </SiteLink>
              <button type="button" data-restore-action={r.id} aria-label={`Restore: ${r.label}`} onClick={() => onRestore(r.id)} className={x.iconBtn}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
      </ul>

      {rows.length === 0 && !showDismissed && <p className={x.panelNote}>All caught up. Nothing waiting on you.</p>}
    </section>
  );
}

/* ── Campaign board ──────────────────────────────────────────────── */

const proxied = (url: string | null): string | null => (url ? imageUrlOr(url) : null);

/** One reserved line per card: checklist dots, proven chips, or an empty line. */
function StepTracker({ campaign, pledgingUi, align = "center" }: { campaign: Campaign; pledgingUi: boolean; align?: "center" | "start" }) {
  const cls = `${x.tracker} ${align === "center" ? x.trackerCenter : ""}`.trim();

  if (!campaign.stepsKnown) {
    const proven = provenSteps(campaign, pledgingUi);
    return (
      <div className={cls} data-tracker={proven.length > 0 ? "chips" : "none"}>
        {proven.map((step) => (
          <span key={step} className={x.trackChip} data-step={step}>
            <span className={x.chipCheck} aria-hidden="true">
              ✓
            </span>
            {STEP_META[step].done}
          </span>
        ))}
      </div>
    );
  }

  const steps = visibleSteps(pledgingUi);
  const next = nextStep(campaign, pledgingUi);
  const done = stepsDone(campaign, pledgingUi);

  return (
    <div className={cls} data-tracker="dots" aria-label={`${done} of ${steps.length} actions done`}>
      {steps.map((step) => {
        const isDone = campaign.steps[step];
        const isNext = step === next;
        const tip = isDone
          ? step === "voted" && campaign.votedOn
            ? `${STEP_META.voted.done} ${campaign.votedOn}`
            : `${STEP_META[step].done}`
          : isNext
            ? `Next: ${STEP_META[step].todo.toLowerCase()}`
            : STEP_META[step].todo;
        return (
          <Tooltip key={step} delayDuration={100}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-step={step}
                data-done={isDone}
                aria-label={tip}
                className={`${x.dot} ${isDone ? x.dotDone : isNext ? x.dotNext : x.dotTodo}`}
              />
            </TooltipTrigger>
            <TooltipContent side="top">{tip}</TooltipContent>
          </Tooltip>
        );
      })}
      <span className={x.tcap}>{done === steps.length ? `All ${steps.length} done` : `${done} of ${steps.length} done`}</span>
    </div>
  );
}

function activityFor(activity: Record<string, NominationActivity[]>, campaign: Campaign): NominationActivity[] | undefined {
  if (!campaign.podcastId) return undefined;
  const key = nominationActivityKey({
    podcastId: campaign.podcastId,
    nomineeProfileId: campaign.nomineeProfileId ?? null,
    xHandle: campaign.nomineeXHandle ?? null,
  });
  return key ? activity[key] : undefined;
}

function CampaignCard({
  campaign,
  pledgingUi,
  activity,
  activityAsOf,
}: {
  campaign: Campaign;
  pledgingUi: boolean;
  activity?: NominationActivity[];
  activityAsOf?: string;
}) {
  const primary = cardPrimaryFor(campaign, pledgingUi);
  // A quiet room, but the fan's own vote is dated: the line says so.
  const rows = activity && activity.length > 0 ? activity : (selfActivity(campaign, activityAsOf) as NominationActivity[] | undefined);

  return (
    <NominationCard
      surface="fan_home_board"
      dataAttrs={{ "data-campaign": campaign.id }}
      guestName={campaign.guestName}
      guestImage={proxied(campaign.guestImageUrl)}
      podcastName={campaign.podcastName}
      podcastImage={proxied(campaign.podcastImageUrl || null)}
      href={campaign.href}
      podcastId={campaign.podcastId}
      xHandle={campaign.nomineeXHandle}
      nomineeProfileId={campaign.nomineeProfileId}
      votes={campaign.votes}
      pledgeTotalCents={campaign.pledgeTotalCents}
      boostTotalCents={campaign.boostTotalCents}
      weakVoteLead={
        campaign.votesKnown ? undefined : (
          <>
            <span className={x.numShimmer} aria-hidden="true" />
            <span aria-hidden="true"> Votes</span>
            <span className="sr-only">Vote count loading</span>
          </>
        )
      }
      activity={rows}
      activityAsOf={activityAsOf}
      primaryAction={primary}
      pledgingUi={pledgingUi}
      footerSlot={<StepTracker campaign={campaign} pledgingUi={pledgingUi} />}
    />
  );
}

function CampaignTable({ campaigns, pledgingUi }: { campaigns: Campaign[]; pledgingUi: boolean }) {
  const showWeek = campaigns.some((c) => (c.votesThisWeek ?? 0) > 0);

  return (
    <div className={`${x.panel} ${x.tableWrap}`}>
      <table className={x.table}>
        <thead>
          <tr>
            <th className={x.th}>Nomination</th>
            <th className={`${x.th} ${x.tdRight}`}>Votes</th>
            {showWeek && <th className={`${x.th} ${x.tdRight}`}>This week</th>}
            <th className={x.th}>Next goal</th>
            <th className={x.th}>Your actions</th>
            <th className={x.th}>Next action</th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((c) => {
            const primary = cardPrimaryFor(c, pledgingUi);
            return (
              <tr key={c.id} data-campaign-row={c.id}>
                <td className={x.td}>
                  <SiteLink href={c.href} className={x.tableName}>
                    <span className={x.pairMark}>
                      <span className={x.markSm}>
                        <PersonMark name={c.guestName} image={proxied(c.guestImageUrl)} />
                      </span>
                      <span className={x.pairBadge}>
                        <ShowArtwork name={c.podcastName} src={c.podcastImageUrl} width={16} className="rounded-[5px]" />
                      </span>
                    </span>
                    <span>
                      <span className={x.cellName}>{c.guestName}</span>
                      <span className={x.rowDetail}>on {c.podcastName}</span>
                    </span>
                  </SiteLink>
                </td>
                <td className={`${x.td} ${x.tdRight} ${x.tdName}`}>
                  {c.votesKnown ? (
                    formatCount(c.votes)
                  ) : (
                    <>
                      <span className={x.numShimmer} aria-hidden="true" />
                      <span className="sr-only">Vote count loading</span>
                    </>
                  )}
                </td>
                {showWeek && <td className={`${x.td} ${x.tdRight} ${x.deltaUp}`}>{(c.votesThisWeek ?? 0) > 0 ? `↑ ${c.votesThisWeek}` : ""}</td>}
                <td className={x.td}>{c.votesKnown ? goalCaption(c.votes) : ""}</td>
                <td className={x.td}>
                  <StepTracker campaign={c} pledgingUi={pledgingUi} align="start" />
                </td>
                <td className={x.td}>
                  <SiteLink href={primary.href} className={x.tableBtnPrimary} data-row-primary="" aria-label={primary.ariaLabel}>
                    {primary.label}
                  </SiteLink>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CampaignBoard({
  campaigns,
  pledgingUi,
  activity,
  activityAsOf,
}: {
  campaigns: Campaign[];
  pledgingUi: boolean;
  activity: Record<string, NominationActivity[]>;
  activityAsOf?: string;
}) {
  const [view, setView] = useState<"cards" | "table">("cards");
  const [shown, setShown] = useState(PAGE_SIZE);
  if (campaigns.length === 0) return null;

  const visible = campaigns.slice(0, shown);
  const remaining = campaigns.length - visible.length;

  return (
    <TooltipProvider delayDuration={100}>
      <section aria-labelledby="campaigns-h">
        <div className={s.sectionHeadRow}>
          <div>
            <div className={x.eyebrowRule}>
              <span className={x.eyebrow}>Pick up where you left off</span>
            </div>
            <h2 id="campaigns-h" className={s.sectionTitle}>
              Your nominations
              <span className={x.countBadge} aria-hidden="true">
                {campaigns.length}
              </span>
              <span className="sr-only">
                {campaigns.length} {campaigns.length === 1 ? "nomination" : "nominations"}
              </span>
            </h2>
          </div>
          <div className={s.sortSeg} role="group" aria-label="Change layout">
            {(["cards", "table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                data-campaign-view={v}
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`${s.sortSegBtn} ${view === v ? s.sortSegOn : ""}`}
              >
                {v === "cards" ? "Cards" : "Table"}
              </button>
            ))}
          </div>
        </div>

        {view === "cards" ? (
          <div className={x.rail}>
            {visible.map((c) => (
              <CampaignCard key={c.id} campaign={c} pledgingUi={pledgingUi} activity={activityFor(activity, c)} activityAsOf={activityAsOf} />
            ))}
          </div>
        ) : (
          <CampaignTable campaigns={visible} pledgingUi={pledgingUi} />
        )}

        {remaining > 0 && (
          <div className={x.loadMoreRow}>
            <button type="button" data-load-more className={x.loadMoreBtn} onClick={() => setShown((n) => n + PAGE_SIZE)}>
              Load {Math.min(remaining, PAGE_SIZE)} more
              <span className="sr-only"> nominations, {remaining} remaining</span>
            </button>
          </div>
        )}
      </section>
    </TooltipProvider>
  );
}
