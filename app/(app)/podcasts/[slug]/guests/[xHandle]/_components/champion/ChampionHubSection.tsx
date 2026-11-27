import { Check, ChevronRight, Copy } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Button from "@/components/ui/atoms/button/Button";
import {
  buildChampionActions,
  countableChampionActions,
  doneChampionActions,
  type ChampionActionId,
} from "@/lib/nomination/championHubLogic";
import type { ChampionHubData } from "../../_lib/championHub";
import { share } from "../primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { actFor, actionCopy, championShareSpec, DARK_TINT, formatCount, milestonePct } from "./championCopy";

/**
 * THE CHAMPION HUB AS A SECTION, above Supporters — the server copy of
 * `components/nomination/ChampionHub.tsx`'s `ChampionHubSection` (same markup,
 * classes and copy). Deliberately not a registry section: no nav pill, no
 * `data-section-ref-key`, so the nav and its active-section tracker never see it.
 *
 * Every act is the page's own control for it: a link into the nominate flow (the
 * page's flow hrefs, the vote on the step the flow opens), an in-page anchor
 * (`PageEffects` scrolls it) and, as delegated markup, the shares through the chokepoint
 * (`surface: champion_hub`). `data-copied` (set by `ActionHost` for 2s) swaps
 * Copy link to its copied state.
 */

/** One grid for every tile: the badge sits beside the title on a phone, so the line under it
 *  keeps the full width, and beside both lines from sm up. */
const TILE_GRID =
  "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 [grid-template-areas:'icon_title_chip'_'icon_why_why'] sm:[grid-template-areas:'icon_title_chip'_'icon_why_chip']";

/** Where an act goes, or null when it is inert: a link into the flow (`flow`) or an in-page anchor. */
export function actControl(id: ChampionActionId, data: ChampionHubData): { href: string; flow: boolean } | null {
  const act = actFor(id, data);
  if (!act) return null;
  if (act.kind === "flow") return { href: data.flowHrefs[act.flow], flow: true };
  return { href: `#${act.target}`, flow: false };
}

export function ChampionHubSection({ data }: { data: ChampionHubData }) {
  const actions = buildChampionActions(data.actionInput);
  const countable = countableChampionActions(actions);
  const done = doneChampionActions(actions);
  const spec = championShareSpec(data);
  const hasVoted = data.actionInput.hasVoted;
  const tiles = actions.filter((a) => a.id !== "share");
  const shareCopy = actionCopy("share", data);
  const pct = milestonePct(data);

  const standing = hasVoted
    ? data.voterNumber > 0
      ? `You're voter #${formatCount(data.voterNumber)}.${
          data.votesSinceYou > 0
            ? ` ${formatCount(data.votesSinceYou)} ${data.votesSinceYou === 1 ? "person" : "people"} voted after you.`
            : ""
        }`
      : "You voted."
    : `${formatCount(data.voteCount)} ${data.voteCount === 1 ? "person wants" : "people want"} this. Add your vote.`;

  return (
    <div
      aria-labelledby="champion-hub-section-title"
      role="region"
      className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d0a18] text-white shadow-[0_30px_100px_-40px_rgba(130,107,255,0.5)]"
      data-champion-hub-section
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]"
        aria-hidden="true"
      />
      <span className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-[#826bff]/25 blur-3xl" aria-hidden="true" />

      <div className="relative space-y-4 p-3.5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#ffcc5f]">Champion Hub</p>
            <h2
              id="champion-hub-section-title"
              className="mt-1 font-author text-[clamp(20px,2.4vw,24px)] font-semibold leading-tight tracking-[-0.015em]"
            >
              Help get {data.speakerName} on {data.podcast.name || "this podcast"}
            </h2>
            <p className="mt-1 text-sm text-white/60">{standing}</p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex gap-1" aria-hidden="true">
              {countable.map((a) => (
                <span key={a.id} className={`h-1.5 w-4 rounded-full ${a.done ? "bg-[#ffcc5f]" : "bg-white/15"}`} />
              ))}
            </div>
            <p className="whitespace-nowrap text-xs font-semibold text-white/70">{`${done.length} of ${countable.length} done`}</p>
          </div>
        </div>

        {data.nextMilestone > 0 && (
          <div>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-semibold">{formatCount(data.voteCount)} votes</span>
              <span className="text-white/55">Goal {formatCount(data.nextMilestone)}</span>
            </div>
            {/* The sign card's meter, on dark: one solid violet with its soft glow, no gradient. */}
            <div className="mt-1.5 h-1.5 rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#826bff] shadow-[0_0_12px_2px_rgba(130,107,255,0.55)]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Sharing leads: it is the act that brings the next votes. */}
        <div className="flex flex-col gap-2.5 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${DARK_TINT.share}`}>
              {shareCopy.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">{shareCopy.title}</span>
              <span className="block text-[13px] leading-snug text-white/60" data-champion-why>
                {shareCopy.why}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="primary"
              size="sm"
              {...share("copy_link", spec)}
              className="group/copy h-8 gap-1.5 px-3 text-[13px] font-semibold shadow-[0_0_20px_-6px_rgba(130,107,255,0.9)]"
            >
              <Copy className="h-3.5 w-3.5 group-data-[copied=true]/copy:hidden" />
              <Check className="hidden h-3.5 w-3.5 group-data-[copied=true]/copy:block" />
              <span className="group-data-[copied=true]/copy:hidden">Copy link</span>
              <span className="hidden group-data-[copied=true]/copy:inline">Copied</span>
            </Button>
            {/* On a phone X and Reddit show their marks alone (the aria-label names them) and
                More options is More, so the row fits on one line. */}
            <button
              type="button"
              {...share("x", spec)}
              aria-label="Share on X"
              className="inline-flex h-8 min-w-[32px] items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] sm:px-2.5"
            >
              <Icon variant="x" className="h-3.5 w-3.5 [&_path]:fill-current" />
              <span className="hidden sm:inline">X</span>
            </button>
            <button
              type="button"
              {...share("reddit", spec)}
              aria-label="Share on Reddit"
              className="inline-flex h-8 min-w-[32px] items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] sm:px-2.5"
            >
              <Icon variant="reddit" className="h-3.5 w-3.5 text-[#FF4500] [&_path]:fill-current" />
              <span className="hidden sm:inline">Reddit</span>
            </button>
            <SiteLink
              href={data.flowHrefs.rally}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg px-2 text-[13px] font-medium text-[#c4b8ff] transition-colors hover:bg-white/[0.06]"
            >
              <span className="sm:hidden">More</span>
              <span className="hidden sm:inline">More options</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </SiteLink>
          </div>
        </div>

        <ul className="grid gap-2 sm:grid-cols-2">
          {tiles.map((a) => {
            const copy = actionCopy(a.id, data);
            const control = a.comingSoon ? null : actControl(a.id, data);
            const inert = !control || (a.id === "vote" && a.done);
            const surface = a.done ? "bg-[#ffcc5f]/[0.06] ring-[#ffcc5f]/40" : "bg-white/[0.04] ring-white/10";
            const body = (
              <>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl [grid-area:icon] ${DARK_TINT[a.id]}`}>
                  {copy.icon}
                </span>
                <span className="min-w-0 text-[15px] font-semibold [grid-area:title]">{copy.title}</span>
                {a.comingSoon ? (
                  <span className="inline-flex items-center justify-self-end whitespace-nowrap rounded-full bg-[#ffcc5f]/15 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f] [grid-area:chip]">
                    Coming soon
                  </span>
                ) : a.done ? (
                  <span className="inline-flex items-center gap-1 justify-self-end whitespace-nowrap rounded-full bg-[#ffcc5f]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f] ring-1 ring-[#ffcc5f]/45 [grid-area:chip]">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {copy.doneLabel ?? "Done"}
                  </span>
                ) : null}
                <span className="min-w-0 text-[13px] leading-snug text-white/60 [grid-area:why]" data-champion-why>
                  {copy.why}
                </span>
              </>
            );
            const live = `h-full w-full rounded-2xl p-3 text-left ring-1 transition duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07] hover:ring-white/25 data-[pending=true]:opacity-60 ${TILE_GRID} ${surface}`;
            return (
              <li key={a.id}>
                {inert || !control ? (
                  <div className={`h-full rounded-2xl p-3 ring-1 ${TILE_GRID} ${surface}`}>{body}</div>
                ) : control.flow ? (
                  <SiteLink href={control.href} className={live}>
                    {body}
                  </SiteLink>
                ) : (
                  <a href={control.href} className={live}>
                    {body}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
