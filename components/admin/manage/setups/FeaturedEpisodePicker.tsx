"use client";

import React, { use, useTransition } from "react";
import { ExternalLink, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HubBoundary } from "@/components/admin/hub/HubBoundary";
import { MAX_FEATURED_EPISODES_PER_PODCAST } from "@/constants/featuredEpisodes";
import type { FeaturedEpisodePick } from "@/schemas/featuredEpisode";
import { generateBreakdown, liveJob, useBreakdownStatus, type BreakdownStatus } from "@/utils/admin/featuredEpisodeApi";
import { EpisodeSearchPicker } from "./EpisodeSearchPicker";

export interface FeaturedEpisodePickerProps {
  podcastId: string;
  podcastSlug?: string;
  picks: FeaturedEpisodePick[];
  onChange: (next: FeaturedEpisodePick[]) => void;
  disabled?: boolean;
  /**
   * Show each pick's breakdown state (Manage): `status` alone when the section footer
   * carries the Generate button (one pick), `generate` to put it in the row. The seed
   * flow leaves it off: its Generate step queues the breakdown for the pick.
   */
  breakdownControls?: "status" | "generate";
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/**
 * The podcast's featured episode(s): the picks, and a feed search to add one. At the
 * cap (MAX_FEATURED_EPISODES_PER_PODCAST) a new pick replaces the last, so the UI
 * never builds a set the API would refuse. Only a synced episode (one with an
 * `episodes` row) can be featured — the flag lives on that row.
 */
export function FeaturedEpisodePicker({ podcastId, podcastSlug, picks, onChange, disabled, breakdownControls }: FeaturedEpisodePickerProps) {
  return (
    <div className="space-y-3">
      {picks.length > 0 && (
        <ul className="rounded-xl border bg-card divide-y">
          {picks.map((pick) => (
            <li key={pick.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium leading-snug">{pick.title || "Untitled episode"}</p>
                <p className="text-[11px] text-muted-foreground">{formatDate(pick.date_published)}</p>
                {breakdownControls && (
                  <BreakdownControl episodeId={pick.id} disabled={disabled} withGenerate={breakdownControls === "generate"} />
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {podcastSlug && pick.slug && (
                  <a
                    href={`/podcasts/${podcastSlug}/episodes/${pick.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                    aria-label="Open the episode page"
                    title="Open the episode page"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onChange(picks.filter((p) => p.id !== pick.id))}
                  disabled={disabled}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  aria-label="Stop featuring this episode"
                  title="Stop featuring this episode"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <EpisodeSearchPicker
        podcastId={podcastId}
        selectedTitle=""
        disabled={disabled}
        onSelect={(ep) => {
          if (!ep.id) {
            toast.error("That episode hasn’t synced to our catalog yet — try again in a minute.");
            return;
          }
          if (picks.some((p) => p.id === ep.id)) return;
          const pick: FeaturedEpisodePick = {
            id: ep.id,
            title: ep.title,
            slug: ep.slug ?? null,
            date_published: ep.date_published ?? null,
            has_breakdown: ep.has_breakdown,
          };
          const kept = picks.length >= MAX_FEATURED_EPISODES_PER_PODCAST ? picks.slice(0, MAX_FEATURED_EPISODES_PER_PODCAST - 1) : picks;
          onChange([...kept, pick]);
        }}
      />
      <p className="text-[11px] text-muted-foreground">
        {MAX_FEATURED_EPISODES_PER_PODCAST === 1
          ? "The podcast page features one episode — picking another replaces it."
          : `The podcast page features up to ${plural(MAX_FEATURED_EPISODES_PER_PODCAST, "episode")}.`}
      </p>
    </div>
  );
}

/** The pick's breakdown state, with a re-check — and, in `generate` mode, its Generate button. */
function BreakdownControl({ episodeId, disabled, withGenerate }: { episodeId: string; disabled?: boolean; withGenerate?: boolean }) {
  const { refresh } = useBreakdownStatus(episodeId);
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <HubBoundary
        fallback={<BreakdownLine label="Checking the breakdown…" spinning onRecheck={refresh} rechecking />}
        onRetry={refresh}
        failed={(message, retry) => <BreakdownLine label={`Couldn’t check the breakdown${message ? ` (${message})` : ""}`} tone="text-destructive" onRecheck={retry} />}
      >
        <BreakdownState episodeId={episodeId} />
      </HubBoundary>
      {withGenerate && <GenerateBreakdownButton episodeId={episodeId} disabled={disabled} size="sm" />}
    </div>
  );
}

function BreakdownState({ episodeId }: { episodeId: string }) {
  const { promise, refresh } = useBreakdownStatus(episodeId);
  const status = use(promise);
  const live = liveJob(status);
  const failed = breakdownFailed(status);
  const label = live
    ? `Generating (${live.job_type}) — this takes a few minutes`
    : status.has_breakdown
      ? "Breakdown ready"
      : failed
        ? "The last breakdown run failed"
        : "No breakdown yet";
  const tone = status.has_breakdown && !live ? "text-emerald-700 dark:text-emerald-400" : failed ? "text-destructive" : "text-muted-foreground";
  return <BreakdownLine label={label} tone={tone} spinning={!!live} onRecheck={refresh} />;
}

function BreakdownLine({ label, tone = "text-muted-foreground", spinning, rechecking, onRecheck }: { label: string; tone?: string; spinning?: boolean; rechecking?: boolean; onRecheck: () => unknown }) {
  return (
    <>
      <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${tone}`}>
        {spinning && <Loader2 className="h-3 w-3 animate-spin" />}
        {label}
      </span>
      <button
        type="button"
        onClick={() => void onRecheck()}
        disabled={rechecking}
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
        aria-label="Check again"
        title="Check again"
      >
        <RefreshCw className="h-3 w-3" />
      </button>
    </>
  );
}

const breakdownFailed = (status: BreakdownStatus | undefined) =>
  !liveJob(status ?? null) && !!status?.jobs.some((j) => j.status === "failed") && !status.has_breakdown;

/**
 * Generate / Regenerate / Retry the episode's breakdown. Hidden until the state is first read and
 * while a run is live — the pick's status line says so (and a failed read). `size="sm"` is the
 * compact in-row form; the default is the section footer's primary action.
 */
export function GenerateBreakdownButton(props: { episodeId: string; disabled?: boolean; size?: "sm" }) {
  const { refresh } = useBreakdownStatus(props.episodeId);
  return (
    <HubBoundary fallback={null} onRetry={refresh} failed={() => null}>
      <GenerateBreakdownAction {...props} />
    </HubBoundary>
  );
}

function GenerateBreakdownAction({ episodeId, disabled, size }: { episodeId: string; disabled?: boolean; size?: "sm" }) {
  const status = use(useBreakdownStatus(episodeId).promise);
  const [pending, startTransition] = useTransition();
  if (liveJob(status)) return null;

  const onClick = () =>
    startTransition(async () => {
      try {
        const out = await generateBreakdown(episodeId);
        toast.success(out.already ? "A breakdown is already being generated for this episode." : "Breakdown queued — it will appear on the podcast page when it’s done.");
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        // Generation is paid work (transcription + LLM): dLogos admins only, not podcast managers.
        if (code === "forbidden") toast.error("Only dLogos admins can generate breakdowns — ask the dLogos team.");
        else toast.error("Couldn’t queue the breakdown — try again.", { description: code || undefined });
      }
    });

  const compact = size === "sm";
  const Icon = pending ? Loader2 : Sparkles;
  return (
    <Button
      type="button"
      variant={compact ? "outline" : "default"}
      size="sm"
      // The footer's one weighty action: solid near-black, not the violet primary.
      className={compact ? "h-7 gap-1.5 text-xs" : "gap-1.5 bg-foreground text-background hover:bg-foreground/85"}
      onClick={onClick}
      disabled={disabled || pending}
      title={status.has_breakdown ? "Runs the whole pipeline again, transcript included." : undefined}
    >
      <Icon className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"}${pending ? " animate-spin" : ""}`} />
      {status.has_breakdown ? "Regenerate breakdown" : breakdownFailed(status) ? "Retry breakdown" : "Generate breakdown"}
    </Button>
  );
}
