"use client";

import React from "react";
import NextLink from "next/link";
import { ArrowRight } from "lucide-react";
import { ShowMark, PersonMark } from "@/components/explore-delphi/Marks";
import { imageUrlOr } from "@/lib/images/renderable";
import s from "@/components/explore-delphi/explore.module.css";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import type { DeliveredEpisode, WatchEpisode } from "./types";

/**
 * The payoff shelf: the fan's saved episodes, led by a delivered-conversation
 * card when there is one.
 *
 * `delivered` is null for a real account, and that is not a bug: no nomination
 * has become an episode through dLogos yet, and there is no nomination-to-
 * episode route to ask even when one does. Only the seeded sample carries one,
 * and it wears a "sample" tag so it can never read as the fan's own.
 *
 * The chips are conditional for the same reason. The watchlist payload has no
 * runtime, takeaway count or fact-check state, so those chips appear for rows
 * that genuinely carry the numbers and are absent otherwise — an unconditional
 * "0 takeaways" would be a claim about the episode, not a missing field.
 */
export function EpisodesShelf({
  episodes,
  delivered = null,
}: {
  episodes: WatchEpisode[];
  delivered?: DeliveredEpisode | null;
}) {
  if (episodes.length === 0 && !delivered) return null;

  return (
    <section id="your-episodes" aria-labelledby="episodes-h">
      <div className={s.sectionHeadRow}>
        <div>
          <div className={x.eyebrowRule}>
            <span className={x.eyebrow}>The payoff</span>
          </div>
          <h2 id="episodes-h" className={s.sectionTitle}>
            Episodes on your watchlist
          </h2>
        </div>
      </div>

      {delivered && (
        <NextLink href={delivered.href} data-delivered-card className={x.deliveredCard}>
          <PersonMark name={delivered.guestName} image={imageUrlOr(delivered.guestImageUrl ?? "")} />
          <div className={x.deliveredBody}>
            <div className={x.deliveredTags}>
              <span className={`${x.chip} ${x.chipGold}`}>It happened</span>
              <span className={x.micro}>sample</span>
            </div>
            <p className={x.deliveredTitle}>
              {delivered.guestName} on {delivered.podcastName}
            </p>
            <p className={x.rowDetail}>
              You voted {delivered.votedOn}. It aired {delivered.airedOn}.
            </p>
          </div>
          <span className={x.deliveredCta}>
            Read the breakdown <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </NextLink>
      )}

      {episodes.length > 0 && (
        <div className={x.panel}>
          <ul className={x.rowList}>
            {episodes.map((e) => (
              <li key={e.id} className={x.row}>
                <NextLink href={e.href} className={x.rowLink}>
                  <span className={x.markMd}>
                    <ShowMark name={e.podcastName} image={imageUrlOr(e.imageUrl)} />
                  </span>
                  <span className={x.rowBody}>
                    <span className={x.rowLabel}>{e.title}</span>
                    <span className={x.rowDetail}>{e.podcastName}</span>
                  </span>
                  <span className={x.chipGroup}>
                    {e.takeawaysCount > 0 && (
                      <span className={`${x.chip} ${x.chipLine}`}>{e.takeawaysCount} takeaways</span>
                    )}
                    {e.factChecked && <span className={`${x.chip} ${x.chipViolet}`}>Fact-checked</span>}
                    {e.durationMin > 0 && (
                      <span className={`${x.chip} ${x.chipLine}`}>{e.durationMin} min</span>
                    )}
                  </span>
                </NextLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
