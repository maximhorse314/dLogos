"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Search, X } from "lucide-react";
import { getInitials } from "@/utils/utils";
import { reelImage } from "@/app/_shared/sections/play/spin/Reels";
import { useDlogosSearch } from "./dlogosSearch";
import { useAutoScroll } from "./useAutoScroll";
import { EMPTY_FILTER, isFilterActive, poolForFilter, type SpinFilter } from "@/lib/spin/spinLogic";
import { laneMaps, laneTiles } from "@/lib/spin/spinTaxonomy";
import s from "@/app/_shared/sections/play/spin/spin.module.css";
import type { SpinShow, SpinSpeaker } from "@/lib/spin/types";

interface SpinSettingsProps {
  open: boolean;
  onClose: () => void;
  filter: SpinFilter;
  onChange: (next: SpinFilter) => void;
  speakers: SpinSpeaker[];
  shows: SpinShow[];
  /** Image URLs whose bytes are in; anything else shows initials. */
  loaded: Set<string>;
  reducedMotion: boolean;
  /** A little click under every pick. */
  onPick?: () => void;
  /** A person or show found on dLogos (outside the pool) was picked: the arena keeps them in the pool from now on. */
  onAdopt?: (kind: "speaker" | "show", item: SpinSpeaker | SpinShow) => void;
  /** Open on this section's search (a tap on a window), instead of on the close button. */
  focus?: "speakers" | "shows" | null;
}

/** How many placeholder tiles hold the row while dLogos answers. */
const SKELETONS = [0, 1, 2, 3];
const SEARCH_FAILED = "Couldn't search dLogos just now. Try again in a moment.";

const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
const matches = (query: string, ...fields: string[]) => {
  const q = query.trim().toLowerCase();
  return q.length === 0 || fields.some((f) => f.toLowerCase().includes(q));
};

/**
 * "Feeling picky?": pick the categories, people and shows it draws from.
 * Nothing picked means everyone. Every pick applies at once, to the next pull.
 *
 * Three rows that never sit still: categories drift right, people drift left,
 * shows drift right, and each one stops for a finger, a cursor or a search.
 */
export function SpinSettings({ open, onClose, filter, onChange, speakers, shows, loaded, reducedMotion, onPick, onAdopt, focus = null }: SpinSettingsProps) {
  const [qCategory, setQCategory] = useState("");
  const [qSpeaker, setQSpeaker] = useState("");
  const [qShow, setQShow] = useState("");
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const dialog = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    // Opened from a window: straight to that side's search.
    const section = focus ? dialog.current?.querySelector<HTMLElement>(`[data-spin-settings-section="${focus}"]`) : null;
    if (section) {
      section.scrollIntoView({ block: "start" });
      section.querySelector("input")?.focus({ preventScroll: true });
    } else {
      closeButton.current?.focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, focus]);

  // Past the pool: anyone on dLogos, found through the site's own search. Only people and shows the pool lacks.
  const foundSpeakers = useDlogosSearch("speakers", qSpeaker, open);
  const foundShows = useDlogosSearch("shows", qShow, open);
  const outsideSpeakers = useMemo(() => {
    const known = new Set(speakers.flatMap((x) => [x.key, x.dlogosSlug ?? x.key]));
    return foundSpeakers.items.filter((x) => !known.has(x.key) && !known.has(x.dlogosSlug ?? x.key));
  }, [foundSpeakers.items, speakers]);
  const outsideShows = useMemo(() => {
    const known = new Set(shows.flatMap((x) => [x.key, x.dlogosSlug ?? x.key]));
    return foundShows.items.filter((x) => !known.has(x.key) && !known.has(x.dlogosSlug ?? x.key));
  }, [foundShows.items, shows]);

  const lanes = useMemo(() => laneMaps(speakers, shows), [speakers, shows]);
  const categories = useMemo(() => laneTiles(speakers, shows), [speakers, shows]);
  const pick = (next: SpinFilter) => {
    onPick?.();
    onChange(next);
  };

  const pool = poolForFilter(filter, { speakers, shows }, lanes);
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const onePerson = pool?.speakers.length === 1 ? pool.speakers[0] : null;
  const oneShow = pool?.shows.length === 1 ? pool.shows[0] : null;
  // One choice on a side is a lock: say so, because that is what the spinner will show.
  const summary = !pool
    ? "Nothing picked, so it draws from everyone."
    : onePerson && oneShow
      ? `Locked in: ${onePerson.name} on ${oneShow.name}.`
      : onePerson
        ? `${onePerson.name} is locked in. Drawing from ${count(pool.shows.length, "show", "shows")}.`
        : oneShow
          ? `${oneShow.name} is locked in. Drawing from ${count(pool.speakers.length, "person", "people")}.`
          : `Drawing from ${count(pool.speakers.length, "person", "people")} and ${count(pool.shows.length, "show", "shows")}.`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-md sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
          onClick={onClose}
          data-spin-settings
        >
          <motion.div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="spin-settings-title"
            className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[32px] border border-white/10 bg-[#0d0a18]/95 shadow-[0_40px_140px_-20px_rgba(130,107,255,0.55)] backdrop-blur-2xl sm:w-[min(760px,92vw)] sm:rounded-[32px]"
            initial={{ y: 60, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, transition: { duration: 0.16 } }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Gold on the left, violet on the right: the two rooms, in one hairline. */}
            <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]" aria-hidden />
            <span className="mx-auto mt-2.5 block h-1 w-10 flex-none rounded-full bg-white/20 sm:hidden" aria-hidden />

            <div className="flex flex-none items-start justify-between gap-4 px-5 pb-1 pt-4 sm:px-7 sm:pt-6">
              <div>
                <h2 id="spin-settings-title" className="text-[clamp(26px,5vw,34px)] font-semibold leading-none tracking-[-0.02em]">
                  Feeling picky?
                </h2>
                <p className="mt-1.5 text-[14px] text-white/55">Pick what it draws from. Pick nothing and it is everyone.</p>
              </div>
              <button
                ref={closeButton}
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:border-white/40 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pb-3">
              <Section
                title="Categories"
                picked={filter.categories.length}
                onClear={() => pick({ ...filter, categories: [] })}
                query={qCategory}
                onQuery={setQCategory}
              >
                <AutoRow direction={1} still={reducedMotion || qCategory.trim().length > 0} label="Categories">
                  {categories
                    .filter((c) => matches(qCategory, c.label))
                    .map((c) => {
                      const on = filter.categories.includes(c.lane);
                      return (
                        <button
                          key={c.lane}
                          type="button"
                          aria-pressed={on}
                          onClick={() => pick({ ...filter, categories: toggle(filter.categories, c.lane) })}
                          className={`group relative h-[88px] w-[140px] flex-none overflow-hidden rounded-2xl text-left transition duration-200 ${
                            on ? "ring-2 ring-[#ffcc5f] shadow-[0_0_28px_-6px_rgba(255,204,95,0.7)]" : "ring-1 ring-white/10 hover:ring-white/35"
                          }`}
                          data-spin-pick="category"
                        >
                          {loaded.has(c.coverUrl) && (
                            // eslint-disable-next-line @next/next/no-img-element -- a reel frame: the exact URL the spin preloaded (the loaded set), so it paints the frame it lands
                            <img
                              src={reelImage(c.coverUrl)}
                              alt=""
                              draggable={false}
                              className={`absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105 ${on ? "" : "saturate-[0.55]"}`}
                              style={{ objectPosition: "50% 22%" }}
                            />
                          )}
                          <span className="absolute inset-0 bg-gradient-to-t from-[#0b0814] via-[#0b0814]/55 to-[#1c1240]/30" aria-hidden />
                          <span className="absolute inset-x-3 bottom-2.5">
                            <span className="block text-[15px] font-semibold leading-tight text-white">{c.label}</span>
                            <span className="block text-[11px] text-white/55">
                              {c.people} people, {c.rooms} shows
                            </span>
                          </span>
                          {on && <Tick className="right-2 top-2" />}
                        </button>
                      );
                    })}
                </AutoRow>
              </Section>

              <Section
                title="Speakers"
                picked={filter.speakers.length}
                onClear={() => pick({ ...filter, speakers: [] })}
                query={qSpeaker}
                onQuery={setQSpeaker}
              >
                <AutoRow
                  direction={-1}
                  still={reducedMotion || qSpeaker.trim().length > 0}
                  label="Speakers"
                  empty={foundSpeakers.failed ? SEARCH_FAILED : undefined}
                >
                  {speakers
                    .filter((x) => matches(qSpeaker, x.name, x.tagline))
                    .map((x) => (
                      <FaceTile
                        key={x.key}
                        kind="speaker"
                        name={x.name}
                        url={x.imageUrl}
                        loaded={loaded}
                        on={filter.speakers.includes(x.key)}
                        dim={filter.speakers.length > 0}
                        onClick={() => pick({ ...filter, speakers: toggle(filter.speakers, x.key) })}
                      />
                    ))}
                  {outsideSpeakers.map((x) => (
                    <FaceTile
                      key={`found-${x.key}`}
                      kind="speaker"
                      name={x.name}
                      url={x.imageUrl}
                      loaded={loaded}
                      live
                      on={false}
                      dim={filter.speakers.length > 0}
                      onClick={() => {
                        onAdopt?.("speaker", x);
                        pick({ ...filter, speakers: [...filter.speakers, x.key] });
                      }}
                    />
                  ))}
                  {foundSpeakers.loading && SKELETONS.map((i) => <SkeletonTile key={`skeleton-${i}`} kind="speaker" />)}
                </AutoRow>
              </Section>

              <Section title="Shows" picked={filter.shows.length} onClear={() => pick({ ...filter, shows: [] })} query={qShow} onQuery={setQShow}>
                <AutoRow direction={1} still={reducedMotion || qShow.trim().length > 0} label="Shows" empty={foundShows.failed ? SEARCH_FAILED : undefined}>
                  {shows
                    .filter((x) => matches(qShow, x.name, x.host))
                    .map((x) => (
                      <FaceTile
                        key={x.key}
                        kind="show"
                        name={x.name}
                        url={x.imageUrl}
                        loaded={loaded}
                        on={filter.shows.includes(x.key)}
                        dim={filter.shows.length > 0}
                        onClick={() => pick({ ...filter, shows: toggle(filter.shows, x.key) })}
                      />
                    ))}
                  {outsideShows.map((x) => (
                    <FaceTile
                      key={`found-${x.key}`}
                      kind="show"
                      name={x.name}
                      url={x.imageUrl}
                      loaded={loaded}
                      live
                      on={false}
                      dim={filter.shows.length > 0}
                      onClick={() => {
                        onAdopt?.("show", x);
                        pick({ ...filter, shows: [...filter.shows, x.key] });
                      }}
                    />
                  ))}
                  {foundShows.loading && SKELETONS.map((i) => <SkeletonTile key={`skeleton-${i}`} kind="show" />)}
                </AutoRow>
              </Section>
            </div>

            <div className="flex flex-none items-center gap-3 border-t border-white/10 bg-black/30 px-5 py-3.5 sm:px-7">
              <p className="min-w-0 flex-1 text-[13px] leading-snug text-white/65" data-spin-settings-summary>
                {summary}
              </p>
              <button
                type="button"
                onClick={() => pick(EMPTY_FILTER)}
                disabled={!isFilterActive(filter)}
                className="h-11 flex-none rounded-full px-4 text-[14px] font-semibold text-white/70 transition hover:text-white disabled:opacity-30"
                data-spin-settings-reset
              >
                Reset
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-11 flex-none rounded-full bg-gradient-to-b from-[#ffe08a] to-[#ffcc5f] px-6 text-[15px] font-bold text-[#1a1206] shadow-[0_6px_0_0_#7a5516] transition active:translate-y-[4px] active:shadow-[0_2px_0_0_#7a5516]"
                data-spin-settings-done
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Section({
  title,
  picked,
  onClear,
  query,
  onQuery,
  children,
}: {
  title: string;
  picked: number;
  onClear: () => void;
  query: string;
  onQuery: (q: string) => void;
  children: React.ReactNode;
}) {
  return (
    <section className="pt-4" data-spin-settings-section={title.toLowerCase()}>
      <div className="flex items-center gap-2 px-5 sm:px-7">
        <h3 className="text-[19px] font-semibold tracking-[-0.01em]">{title}</h3>
        {picked > 0 && (
          <>
            <span className="rounded-full bg-[#ffcc5f] px-2 py-0.5 text-[11px] font-bold text-[#1a1206]">{picked} picked</span>
            <button type="button" onClick={onClear} className="text-[12px] text-white/50 underline underline-offset-4 hover:text-white">
              Clear
            </button>
          </>
        )}
      </div>
      <label className="mx-5 mt-2 flex h-10 items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-3.5 transition focus-within:border-white/40 focus-within:bg-white/[0.08] sm:mx-7">
        <Search className="h-4 w-4 flex-none text-white/40" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={`Search ${title.toLowerCase()}`}
          aria-label={`Search ${title.toLowerCase()}`}
          className={`${s.bareSearch} h-full min-w-0 flex-1 bg-transparent text-[15px] text-white placeholder-white/35 outline-none`}
          style={{ userSelect: "text" }}
        />
        {query && (
          <button type="button" onClick={() => onQuery("")} aria-label={`Clear ${title.toLowerCase()} search`} className="text-white/45 hover:text-white">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </label>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const SPEED = 26; // px per second

/**
 * A row that drifts on its own and still belongs to the hand (`useAutoScroll`).
 * Two copies of the items make it endless. `direction` 1 drifts the pictures
 * left to right, -1 right to left.
 */
function AutoRow({
  direction,
  still,
  label,
  empty = "Nothing matches.",
  children,
}: {
  direction: 1 | -1;
  still: boolean;
  label: string;
  /** What an empty row says. */
  empty?: string;
  children: React.ReactNode;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const items = React.Children.toArray(children);

  useAutoScroll(scroller, { axis: "x", direction, speed: SPEED, still, contentKey: items.length });

  if (items.length === 0) return <p className="px-5 py-5 text-[14px] text-white/45 sm:px-7">{empty}</p>;

  return (
    <div
      ref={scroller}
      className={`${s.clips} ${s.rowFade} flex overflow-x-auto overscroll-x-contain py-1.5`}
      data-spin-row={label.toLowerCase()}
      data-spin-row-still={still || undefined}
      role="group"
      aria-label={label}
    >
      <div className={`flex flex-none gap-3 pr-3 ${still ? "pl-5 sm:pl-7" : ""}`}>{items}</div>
      {!still && (
        // The second copy is only there to make the row endless. It is real buttons (a thumb lands on it as often as
        // on the first), but one copy is enough for a screen reader or a keyboard.
        <div className="flex flex-none gap-3 pr-3" aria-hidden data-spin-row-copy>
          {items.map((child) => (React.isValidElement(child) ? React.cloneElement(child as React.ReactElement<{ tabIndex?: number }>, { tabIndex: -1 }) : child))}
        </div>
      )}
    </div>
  );
}

function FaceTile({
  kind,
  name,
  url,
  loaded,
  on,
  dim,
  onClick,
  tabIndex,
  live = false,
}: {
  kind: "speaker" | "show";
  name: string;
  url: string;
  loaded: Set<string>;
  /** Not in the arena's preloaded set (a search result): load the picture here, initials until it arrives. */
  live?: boolean;
  on: boolean;
  /** Something in this row is picked and this is not it. */
  dim: boolean;
  onClick: () => void;
  tabIndex?: number;
}) {
  const round = kind === "speaker";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={name}
      onClick={onClick}
      tabIndex={tabIndex}
      className={`group flex w-[78px] flex-none flex-col items-center gap-1.5 transition duration-200 ${dim && !on ? "opacity-45 hover:opacity-90" : ""}`}
      data-spin-pick={kind}
    >
      <span
        className={`relative block h-[68px] w-[68px] p-[2.5px] transition duration-200 group-hover:scale-105 ${round ? "rounded-full" : "rounded-[16px]"} ${
          on ? (round ? "shadow-[0_0_26px_-4px_rgba(255,204,95,0.85)]" : "shadow-[0_0_26px_-4px_rgba(130,107,255,0.95)]") : ""
        }`}
        style={{
          background: round ? "linear-gradient(90deg, #947845, #ffcc5f, #e0c995)" : "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)",
        }}
      >
        <span className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0b0814] ${round ? "rounded-full" : "rounded-[13px]"}`}>
          {loaded.has(url) ? (
            // eslint-disable-next-line @next/next/no-img-element -- a reel frame: the exact URL the spin preloaded (the loaded set), so it paints the frame it lands
            <img src={reelImage(url)} alt="" draggable={false} className="h-full w-full object-cover" style={{ objectPosition: "50% 16%" }} />
          ) : live && url ? (
            <LiveFace url={url} name={name} />
          ) : (
            <span className="text-[15px] font-semibold text-white/70">{getInitials(name)}</span>
          )}
        </span>
        {on && <Tick className="-right-0.5 -top-0.5" />}
      </span>
      <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-[1.15] text-white/80">{name}</span>
    </button>
  );
}

/** A picture that loads itself: initials underneath until it arrives, and for good if it never does. */
function LiveFace({ url, name }: { url: string; name: string }) {
  const [state, setState] = useState<"loading" | "ok" | "broken">("loading");
  return (
    <>
      {state !== "ok" && <span className="text-[15px] font-semibold text-white/70">{getInitials(name)}</span>}
      {state !== "broken" && (
        // eslint-disable-next-line @next/next/no-img-element -- the live face fades in on its own load, the same URL the reels preload
        <img
          src={reelImage(url)}
          alt=""
          draggable={false}
          onLoad={() => setState("ok")}
          onError={() => setState("broken")}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${state === "ok" ? "opacity-100" : "opacity-0"}`}
          style={{ objectPosition: "50% 16%" }}
        />
      )}
    </>
  );
}

/** Holds a tile's place while dLogos answers: the tile's own shape, with a slow sheen across it. */
function SkeletonTile({ kind }: { kind: "speaker" | "show" }) {
  return (
    <span className="flex w-[78px] flex-none flex-col items-center gap-1.5" aria-hidden data-spin-skeleton={kind}>
      <span className={`${s.skeleton} block h-[68px] w-[68px] ${kind === "speaker" ? "rounded-full" : "rounded-[16px]"}`} />
      <span className={`${s.skeleton} block h-2.5 w-14 rounded-full`} />
    </span>
  );
}

function Tick({ className }: { className: string }) {
  return (
    <span className={`absolute flex h-5 w-5 items-center justify-center rounded-full bg-[#ffcc5f] text-[#1a1206] shadow-[0_2px_8px_rgba(0,0,0,0.5)] ${className}`} aria-hidden>
      <Check className="h-3 w-3" strokeWidth={3.5} />
    </span>
  );
}
