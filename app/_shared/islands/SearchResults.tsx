"use client";

import { useEffect, useRef, useState } from "react";
import s from "@/app/_shared/styles/explore.module.css";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { CardsSkeleton } from "../primitives/SectionSkeleton";
import { PodcastGridCard, SpeakerGridCard } from "../sections/browse/GridCards";
import { NominationCard } from "../sections/nominationCard/NominationCard";
import { searchBrowse, type BrowseSearchResults } from "../sections/browse/actions";

export type SearchScope = "podcasts" | "speakers" | "everything" | "nominations";

const DEBOUNCE_MS = 300;

type Settled = { query: string; results: BrowseSearchResults | null; message: string };

/**
 * The browse search box's results, loaded with the first typed query (`BrowseSearch`). A typed
 * query goes to the `searchBrowse` Server Action after a pause; an answer to an older query is
 * dropped. The cards are the same hook-free components the server renders, with the counts the
 * search returned (none for shows and people: their fact rows are left out, never zero).
 */
export function SearchResults({
  scope,
  query,
  returnTo,
  pledgingUi,
  onClear,
  onSearching,
}: {
  scope: SearchScope;
  query: string;
  returnTo: string;
  pledgingUi: boolean;
  onClear: () => void;
  onSearching: (searching: boolean) => void;
}) {
  const trimmed = query.trim();
  const [settled, setSettled] = useState<Settled | null>(null);
  const latest = useRef(trimmed);

  useEffect(() => {
    latest.current = trimmed;
    onSearching(true);
    const timer = window.setTimeout(async () => {
      const result = await searchBrowse({ scope, query: trimmed }).catch(() => null);
      if (latest.current !== trimmed) return;
      setSettled({
        query: trimmed,
        results: result?.success && result.data ? result.data : null,
        message: result?.message ?? "Search isn't available right now. Try again in a moment.",
      });
      onSearching(false);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [scope, trimmed, onSearching]);

  const results = settled?.results;
  const podcastHref = (slug: string) => nominateFlowHref({ podcast: slug, returnTo });
  const speakerHref = (slug: string | null) => nominateFlowHref({ guest: slug, returnTo });
  const empty = results && results.nominations.length + results.podcasts.length + results.speakers.length === 0;

  return (
    <div className={s.container}>
      <section className={s.section}>
        <div className={s.sectionHeadRow}>
          <h2 className={s.sectionTitle}>{`"${settled?.query || trimmed}"`}</h2>
        </div>
        {!settled ? (
          <CardsSkeleton cards={6} className={scope === "everything" || scope === "nominations" ? `${s.grid} ${s.gridNom}` : s.grid} cardClassName="h-[300px]" />
        ) : !results ? (
          <div className={s.empty}>
            <p>{settled.message}</p>
          </div>
        ) : empty ? (
          <div className={s.empty}>
            <p>Nothing matches. Try different words, or clear the filters.</p>
            <button type="button" className={s.clearBtn} onClick={onClear}>
              Clear filters
            </button>
          </div>
        ) : (
          <>
            {results.nominations.length > 0 && (
              <div className={`${s.grid} ${s.gridNom}`}>
                {results.nominations.map((n) => (
                  <NominationCard
                    key={n.id}
                    guestName={n.guest}
                    guestImage={n.guestImage}
                    podcastName={n.podcast}
                    podcastImage={n.podcastImage}
                    href={n.href}
                    podcastId={n.podcastId}
                    xHandle={n.xHandle}
                    nomineeProfileId={n.nomineeProfileId}
                    votes={n.votes}
                    surface="explore"
                    pledgingUi={pledgingUi}
                    voteHref={
                      n.nomineeSlug
                        ? nominateFlowHref({ entry: "quick", podcast: n.podcastSlug, guest: n.nomineeSlug, returnTo, pledgeOffer: results.voteOffers[n.id] })
                        : null
                    }
                  />
                ))}
              </div>
            )}
            {results.podcasts.length > 0 && (
              <div className={scope === "everything" ? s.section : undefined} data-search-shows>
                {scope === "everything" && (
                  <div className={s.sectionHeadRow}>
                    <h2 className={s.sectionTitle}>Shows</h2>
                  </div>
                )}
                <div className={s.grid}>
                  {results.podcasts.map((pod) => (
                    <PodcastGridCard key={pod.id} pod={pod} nominateHref={podcastHref(pod.slug)} />
                  ))}
                </div>
              </div>
            )}
            {results.speakers.length > 0 && (
              <div className={scope === "everything" ? s.section : undefined} data-search-speakers>
                {scope === "everything" && (
                  <div className={s.sectionHeadRow}>
                    <h2 className={s.sectionTitle}>Speakers</h2>
                  </div>
                )}
                <div className={s.grid}>
                  {results.speakers.map((sp) => (
                    <SpeakerGridCard key={sp.id} speaker={sp} nominateHref={speakerHref(sp.slug)} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
