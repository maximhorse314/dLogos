import React, { useEffect, useRef, useState } from "react";
import { useRemoteSearch } from "@/components/browse-delphi/useRemoteSearch";
import { plural } from "@/lib/share-templates/shared/copy";
import type { PickedNomination, PickedPodcast, PickedSpeaker } from "@/lib/share-templates/data/liveData";
import s from "./shareCards.module.css";

export type EntityPick =
  | { kind: "nomination"; value: PickedNomination }
  | { kind: "podcast"; value: PickedPodcast }
  | { kind: "speaker"; value: PickedSpeaker };

interface Props {
  onPick: (pick: EntityPick) => void;
  placeholder?: string;
}

/**
 * The entity search: the same three Elasticsearch-backed endpoints the admin
 * picker and the browse pages read, through `useRemoteSearch` (which sends
 * `skipAutoCreate=true` on the profile search: without it that route creates a
 * profile for a handle-shaped query, j200). Results are grouped by what they
 * would render: a nomination feeds the two nomination cards, a podcast the two
 * podcast cards, a speaker the two speaker cards.
 */
/** A result row's mark: the resolved image, or an empty plate (never a stock photo). */
function Mark({ src, shape }: { src: string | null; shape: "circle" | "plate" }) {
  if (!src) return <span className={s.resultMark} data-shape={shape} aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={s.resultMark} data-shape={shape} src={src} alt="" />;
}

export function EntitySearch({ onPick, placeholder }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const results = useRemoteSearch(query, "everything");

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pick = (p: EntityPick) => {
    onPick(p);
    setOpen(false);
    setQuery("");
  };

  const hasQuery = query.trim().length >= 2;
  const nothing = hasQuery && !results.isSearching && results.podcasts.length + results.speakers.length + results.nominations.length === 0;

  return (
    <div className={s.searchWrap} ref={wrap}>
      <input
        className={s.searchInput}
        type="search"
        value={query}
        placeholder={placeholder ?? "Search a nomination, podcast or speaker (this server's data)"}
        aria-label="Search entities to render"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        data-testid="entity-search"
      />
      {open && hasQuery && (
        <div className={s.results} role="listbox" aria-label="Search results">
          {results.isSearching && <div className={s.empty}>Searching…</div>}
          {results.failed && <div className={s.empty}>Search failed. Try again.</div>}
          {nothing && !results.failed && <div className={s.empty}>Nothing matched.</div>}

          {results.nominations.length > 0 && <div className={s.group}>Nominations</div>}
          {results.nominations.map((n) => (
            <button
              key={n.id}
              type="button"
              className={s.result}
              role="option"
              aria-selected="false"
              onClick={() =>
                pick({
                  kind: "nomination",
                  value: {
                    podcastId: n.podcastId,
                    podcastName: n.podcast,
                    podcastImage: n.podcastImage,
                    guestName: n.guest,
                    guestImage: n.guestImage,
                    xHandle: n.xHandle,
                    // The canonical guest slug is the href's last segment
                    // (/podcasts/<show>/guests/<slug>); the type carries no slug field.
                    speakerSlug: n.href.split("/guests/")[1]?.split(/[?#]/)[0] ?? "",
                    votes: typeof n.votes === "number" ? n.votes : null,
                  },
                })
              }
            >
              <Mark src={n.guestImage} shape="circle" />
              <span>
                {n.guest} on {n.podcast}
              </span>
              <span className={s.resultMeta}>{typeof n.votes === "number" ? plural(n.votes, "vote") : ""}</span>
            </button>
          ))}

          {results.podcasts.length > 0 && <div className={s.group}>Podcasts</div>}
          {results.podcasts.slice(0, 8).map((p) => (
            <button
              key={p.id}
              type="button"
              className={s.result}
              role="option"
              aria-selected="false"
              onClick={() => pick({ kind: "podcast", value: { id: p.id, name: p.name, image: p.image } })}
            >
              <Mark src={p.image} shape="plate" />
              <span>{p.name}</span>
            </button>
          ))}

          {results.speakers.length > 0 && <div className={s.group}>Speakers</div>}
          {results.speakers.slice(0, 8).map((sp) => (
            <button
              key={sp.id}
              type="button"
              className={s.result}
              role="option"
              aria-selected="false"
              onClick={() => pick({ kind: "speaker", value: { id: sp.id, slug: sp.slug, xHandle: sp.xHandle, name: sp.name, image: sp.image } })}
            >
              <Mark src={sp.image} shape="circle" />
              <span>{sp.name}</span>
              <span className={s.resultMeta}>{sp.xHandle ? `@${sp.xHandle}` : "no X handle"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
