// components/admin/hub/HubEntitySearch.tsx
"use client";
import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";
import { HubEntityMark } from "./HubEntityMark";
import type { HubEntity, HubEntityKind, HubSearchSource } from "./types";

const KINDS: readonly HubEntityKind[] = ["podcast", "speaker", "nomination"];

interface Props {
  source: HubSearchSource;
  onPick: (entity: HubEntity) => void;
  /**
   * The kinds offered, in segment order. Default all three. The /admin Pledges pane
   * passes nomination + podcast: causes belong to a nomination or a show, never a
   * speaker alone.
   */
  kinds?: readonly HubEntityKind[];
  placeholder?: string;
  /** The chip on each result row: "Open hub" here, "Pick" where picking fills a form. */
  actionLabel?: string;
}

/**
 * Segmented kind + one search field, the browse pages' toolbar anatomy (spec §2.2).
 * The ONE admin entity picker: the /admin Hub tab and the /admin Pledges pane both use
 * it, over the same three endpoints the cmd+k overlay reads (data/liveSearch.ts).
 */
export function HubEntitySearch({ source, onPick, kinds = KINDS, placeholder = HUB_COPY.search.placeholder, actionLabel = HUB_COPY.search.open }: Props) {
  const [kind, setKind] = useState<HubEntityKind>(kinds.includes("nomination") ? "nomination" : kinds[0]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<HubEntity[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await source.search(kind, q);
        if (cancelled) return;
        setResults(r);
        setFailed(false);
      } catch (error) {
        // Unhandled before this, which left the box on "Searching" for good AND
        // surfaced as an unhandled rejection. The results are DROPPED rather than
        // left standing, so a stale list cannot read as the answer to this query.
        if (cancelled) return;
        console.warn("[admin-hub] entity search failed:", error);
        setResults(null);
        setFailed(true);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [source, kind, q]);

  return (
    <div className={h.section}>
      <div className={e.toolbarRow}>
        <div className={e.searchWrap}>
          <Search size={16} aria-hidden />
          <input className={e.searchInput} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={placeholder} aria-label={placeholder} />
          {searching && <span className={e.searching}>{HUB_COPY.search.searching}</span>}
        </div>
        <div className={e.sortSeg} role="tablist" aria-label="Entity kind">
          {kinds.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={`${e.sortSegBtn} ${kind === k ? e.sortSegOn : ""}`} onClick={() => setKind(k)}>
              {HUB_COPY.search.kinds[k]}
            </button>
          ))}
        </div>
      </div>
      {failed && <div className={`${h.notice} ${h.noticeWarn}`}>{HUB_COPY.search.failed}</div>}
      {/* Only an answer to something typed: the live source returns [] for an empty box. */}
      {!failed && results && results.length === 0 && q.trim() !== "" && <div className={e.empty}>{HUB_COPY.search.empty}</div>}
      {results && results.length > 0 && (
        <div className={h.list}>
          {results.map((r) => (
            <button key={r.key} type="button" className={h.row} onClick={() => onPick(r)} style={{ textAlign: "left", cursor: "pointer" }}>
              <HubEntityMark entity={r} />
              <div className={h.rowBody}>
                <p className={h.rowTitle}>{r.name}</p>
                <p className={h.rowMeta}>{HUB_COPY.search.kinds[r.kind]}</p>
              </div>
              <span className={`${h.chip} ${h.chipAccent}`}>{actionLabel}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
