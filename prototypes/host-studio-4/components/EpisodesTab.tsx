"use client";

import React, { useState } from "react";
import {
  Check, Eye, EyeOff, ExternalLink, Link2, MoreVertical, Pin, Star, FileText,
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { AiSearch } from "./AiSearch";
import { ClipsSection } from "./ClipsSection";
import { copyText } from "./copyText";
import { EpisodeDrawer } from "./EpisodeDrawer";
import { TabHeader } from "./TabHeader";
import { TabStats } from "./TabStats";
import { ViewToggle } from "./ViewToggle";
import {
  buildShowNotesText, EPISODE_EXAMPLE_QUERIES, EPISODE_FILTERS, formatCount, matchesEpisode, searchEpisodes,
} from "./studioLogic";
import type { EpisodeFilter } from "./studioLogic";
import type { EpisodeRow } from "./types";
import type { StudioState } from "./useStudio";

interface EpisodesTabProps {
  studio: StudioState;
}

export function EpisodesTab({ studio }: EpisodesTabProps) {
  const [pill, setPill] = useState<EpisodeFilter>("all");
  // A typed query outranks the pill, same contract as the other three lists.
  const filter: EpisodeFilter = studio.episodeQuery.filter ?? pill;

  const searched = searchEpisodes(studio.episodes, studio.episodeQuery);
  const rows = searched.filter((e) => matchesEpisode(e, filter));
  const hiddenCount = studio.episodes.filter((e) => e.hidden).length;
  const showUrl = `https://dlogos.xyz/podcasts/${studio.data.podcast.slug}`;

  // The rail counts the catalogue, not the current filter. "Audience-driven"
  // is a guest booked because a fan asked for them, the same pipeline the
  // Guest Requests tab ranks — so it takes the third cell over a second
  // decorative total.
  const transcribed = studio.episodes.filter((e) => e.transcribed).length;
  const audienceDriven = studio.episodes.filter((e) => !!e.guestName && !e.hidden).length;

  /** Clicking a pill has to beat a stale interpreted query. */
  const choosePill = (id: EpisodeFilter) => {
    if (studio.episodeQuery.filter) studio.setEpisodeSearch("");
    setPill(id);
  };

  const exportShowNotes = (e: EpisodeRow) =>
    void copyText(buildShowNotesText(e), "Show notes copied", "Paste them straight into your episode description.");

  return (
    <div className="space-y-8">
      <TabHeader
        eyebrow="Episodes"
        title="Your episodes on dLogos"
        sub="Transcripts and AI breakdowns turn your back catalog into shareable, searchable pages fans can act on."
        right={
          <TabStats
            stats={[
              { key: "episodes", label: "Episodes", value: formatCount(studio.episodes.length) },
              { key: "transcribed", label: "Transcribed", value: formatCount(transcribed) },
              { key: "needs", label: "Audience-driven", value: formatCount(audienceDriven) },
            ]}
          />
        }
      />

      <AiSearch
        id="episode-search"
        label="Search episodes"
        placeholder="Search a title or a guest, or ask in plain words"
        value={studio.episodeSearch}
        onChange={studio.setEpisodeSearch}
        examples={EPISODE_EXAMPLE_QUERIES}
        interpreted={studio.episodeQuery.interpreted}
      />

      {/* Filter pills, with the view switch on the same line: the Cards/Table
          pair sits directly above the list it drives, on every list tab. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-1" role="tablist" aria-label="Filter episodes">
        {EPISODE_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={f.id === filter}
            data-episode-filter={f.id}
            onClick={() => choosePill(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              f.id === filter
                ? "bg-dld-violet text-white"
                : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {f.label}
          </button>
        ))}
        {hiddenCount > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={filter === "hidden"}
            data-episode-filter="hidden"
            onClick={() => choosePill("hidden")}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              filter === "hidden"
                ? "bg-dld-violet text-white"
                : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            Hidden <span className="tabular-nums opacity-60">({hiddenCount})</span>
          </button>
        )}
        </div>
        <ViewToggle name="episode" value={studio.episodeView} onChange={studio.setEpisodeView} />
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15">
          Nothing matches that.
        </p>
      ) : studio.episodeView === "table" ? (
        <div
          data-episode-table
          className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
        >
          <table className="w-full min-w-[860px] border-collapse">
            <thead className="border-b border-gray-100 dark:border-white/5">
              <tr>
                {["Episode", "Guest", "Date", "Status", "Actions"].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`px-3 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400 ${
                      i === 4 ? "text-right" : "text-left"
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5">
              {rows.map((e) => {
                const pinned = studio.pinnedEpisodeId === e.id;
                const running = studio.transcribingId === e.id;
                return (
                  <tr
                    key={e.id}
                    data-episode-row={e.id}
                    data-episode-transcribed={e.transcribed ? "true" : "false"}
                    data-episode-featured={e.featured ? "true" : "false"}
                    data-episode-hidden={e.hidden ? "true" : "false"}
                    data-episode-pinned={pinned ? "true" : "false"}
                    onClick={() => studio.openEpisode(e.id)}
                    className={`cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03] ${e.hidden ? "opacity-50" : ""}`}
                  >
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */}
                        <img
                          src={imageUrlOr(e.artworkUrl, "")}
                          alt=""
                          className="h-9 w-9 flex-shrink-0 rounded-md object-cover"
                        />
                        <span className="min-w-0 max-w-[280px] truncate text-sm font-medium text-gray-900 dark:text-white">
                          {e.title}
                        </span>
                        {pinned && <Pin className="h-3.5 w-3.5 flex-shrink-0 text-dld-violet" />}
                        {e.featured && (
                          <Star className="h-3.5 w-3.5 flex-shrink-0 text-[#947845] dark:text-[#FFCC5F]" fill="currentColor" />
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-500 dark:text-gray-400">{e.guestName ?? "—"}</td>
                    <td className="font-mono px-3 py-3 text-xs text-gray-400 dark:text-gray-500">{e.dateLabel}</td>
                    <td className="px-3 py-3">
                      {e.transcribed ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                          <Check className="h-3 w-3" /> Transcribed
                        </span>
                      ) : running ? (
                        <span className="text-[11px] font-medium text-dld-violet dark:text-violet-300">
                          Transcribing…
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-generate-transcript={e.id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            studio.generateTranscription(e.id);
                          }}
                          className="text-[11px] font-medium text-dld-violet hover:underline"
                        >
                          Transcribe
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end" onClick={(ev) => ev.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={`Actions for ${e.title}`}
                              data-episode-menu={e.id}
                              className="flex-shrink-0 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/10 dark:hover:text-white"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem data-menu-feature={e.id} onClick={() => studio.toggleEpisodeFeatured(e.id)}>
                              <Star className="mr-2 h-4 w-4" />
                              {e.featured ? "Unfeature" : "Feature on page"}
                            </DropdownMenuItem>
                            <DropdownMenuItem data-menu-hide={e.id} onClick={() => studio.toggleEpisodeHidden(e.id)}>
                              {e.hidden ? <Eye className="mr-2 h-4 w-4" /> : <EyeOff className="mr-2 h-4 w-4" />}
                              {e.hidden ? "Unhide" : "Hide from page"}
                            </DropdownMenuItem>
                            <DropdownMenuItem data-menu-pin={e.id} onClick={() => studio.pinEpisode(e.id)}>
                              <Pin className="mr-2 h-4 w-4" />
                              {pinned ? "Unpin" : "Pin to top"}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem data-menu-copy={e.id} onClick={() => void copyText(e.listenUrl, "Episode link copied")}>
                              <Link2 className="mr-2 h-4 w-4" />
                              Copy episode link
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              data-menu-export={e.id}
                              disabled={!e.transcribed}
                              title={e.transcribed ? undefined : "Transcribe first"}
                              onClick={() => e.transcribed && exportShowNotes(e)}
                            >
                              <FileText className="mr-2 h-4 w-4" />
                              {e.transcribed ? "Export show notes" : "Export show notes (transcribe first)"}
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild data-menu-view={e.id}>
                              <a href={showUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="mr-2 h-4 w-4" />
                                View public page ↗
                              </a>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((e) => {
            const pinned = studio.pinnedEpisodeId === e.id;
            const running = studio.transcribingId === e.id;
            return (
              <li key={e.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => studio.openEpisode(e.id)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    studio.openEpisode(e.id);
                  }
                }}
                data-episode-row={e.id}
                data-episode-transcribed={e.transcribed ? "true" : "false"}
                data-episode-featured={e.featured ? "true" : "false"}
                data-episode-hidden={e.hidden ? "true" : "false"}
                data-episode-pinned={pinned ? "true" : "false"}
                className={`cursor-pointer rounded-xl border bg-white p-4 transition-colors hover:bg-gray-50 dark:bg-gray-900 dark:hover:bg-white/[0.03] ${
                  pinned
                    ? "border-dld-violet/40 dark:border-dld-violet/40"
                    : "border-gray-200 dark:border-white/10"
                } ${e.hidden ? "opacity-50" : ""}`}
              >
                <div className="flex flex-wrap items-start gap-4">
                  {/* Per-episode art — plain rounded tile, proxied. */}
                  {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */}
                  <img
                    src={imageUrlOr(e.artworkUrl, "")}
                    alt=""
                    data-episode-art={e.id}
                    className="h-14 w-14 flex-shrink-0 rounded-lg object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-semibold text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                          <Pin className="h-3 w-3" /> Pinned
                        </span>
                      )}
                      {e.featured && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2 py-0.5 text-[11px] font-semibold text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                          <Star className="h-3 w-3" fill="currentColor" /> Featured
                        </span>
                      )}
                      {e.hidden && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-white/10 dark:text-gray-400">
                          <EyeOff className="h-3 w-3" /> Hidden
                        </span>
                      )}
                    </div>

                    <h3 className="font-author mt-1 font-semibold leading-snug text-gray-900 dark:text-white">
                      {e.title}
                    </h3>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {e.dateLabel} · {e.duration}
                      {e.guestName && (
                        <>
                          {" · "}
                          {/* Linked only where the guest HAS a dLogos page. A link
                              to a page that does not exist is worse than no link,
                              so an unlinked name is the honest default. */}
                          {e.guestProfileUrl ? (
                            <a
                              href={e.guestProfileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-episode-guest-link={e.id}
                              onClick={(ev) => ev.stopPropagation()}
                              className="font-medium text-dld-violet hover:underline"
                            >
                              {e.guestName} ↗
                            </a>
                          ) : (
                            <span data-episode-guest={e.id}>{e.guestName}</span>
                          )}
                        </>
                      )}
                    </p>

                    {/* Transcript state */}
                    <div className="mt-3">
                      {e.transcribed ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                          <span
                            data-episode-chips={e.id}
                            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                          >
                            <Check className="h-3 w-3" />
                            Transcript ✓ · {e.takeaways} takeaways · {e.chapters} chapters
                          </span>
                          <button
                            type="button"
                            data-view-breakdown={e.id}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              toast("Prototype: breakdown view not mocked", {
                                description: "In the real product this opens the episode's AI breakdown page.",
                              });
                            }}
                            className="text-xs font-medium text-dld-violet hover:underline"
                          >
                            View breakdown →
                          </button>
                        </div>
                      ) : running ? (
                        <div
                          data-episode-running={e.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-dld-violet/30 px-3 py-2 text-sm font-medium text-dld-violet dark:text-violet-300"
                        >
                          <span
                            aria-hidden
                            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
                          />
                          Transcribing…
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          data-generate-transcript={e.id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            studio.generateTranscription(e.id);
                          }}
                        >
                          Generate transcription
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Admin menu */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Actions for ${e.title}`}
                        data-episode-menu={e.id}
                        onClick={(ev) => ev.stopPropagation()}
                        className="flex-shrink-0 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem
                        data-menu-feature={e.id}
                        onClick={() => studio.toggleEpisodeFeatured(e.id)}
                      >
                        <Star className="mr-2 h-4 w-4" />
                        {e.featured ? "Unfeature" : "Feature on page"}
                      </DropdownMenuItem>

                      <DropdownMenuItem data-menu-hide={e.id} onClick={() => studio.toggleEpisodeHidden(e.id)}>
                        {e.hidden ? <Eye className="mr-2 h-4 w-4" /> : <EyeOff className="mr-2 h-4 w-4" />}
                        {e.hidden ? "Unhide" : "Hide from page"}
                      </DropdownMenuItem>

                      <DropdownMenuItem data-menu-pin={e.id} onClick={() => studio.pinEpisode(e.id)}>
                        <Pin className="mr-2 h-4 w-4" />
                        {pinned ? "Unpin" : "Pin to top"}
                      </DropdownMenuItem>

                      <DropdownMenuSeparator />

                      <DropdownMenuItem
                        data-menu-copy={e.id}
                        onClick={() => void copyText(e.listenUrl, "Episode link copied")}
                      >
                        <Link2 className="mr-2 h-4 w-4" />
                        Copy episode link
                      </DropdownMenuItem>

                      {/* Export needs a transcript to export anything, so it is
                          disabled rather than silently producing an empty file. */}
                      <DropdownMenuItem
                        data-menu-export={e.id}
                        disabled={!e.transcribed}
                        title={e.transcribed ? undefined : "Transcribe first"}
                        onClick={() => e.transcribed && exportShowNotes(e)}
                      >
                        <FileText className="mr-2 h-4 w-4" />
                        {e.transcribed ? "Export show notes" : "Export show notes (transcribe first)"}
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild data-menu-view={e.id}>
                        <a href={showUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="mr-2 h-4 w-4" />
                          View public page ↗
                        </a>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-gray-400 dark:text-gray-500">
        Episodes are real, pulled from this show&rsquo;s feed. A guest name links out only when that person has a
        dLogos speaker page today. Transcript, feature and pin states are prototype state only. Nothing is
        written anywhere.
      </p>

      <ClipsSection studio={studio} />

      <EpisodeDrawer studio={studio} />
    </div>
  );
}
