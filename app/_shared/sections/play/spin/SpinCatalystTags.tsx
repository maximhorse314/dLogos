"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import { CATALYST_TAG_HINT, CatalystChip } from "@/app/_shared/share/CatalystTagRow";
import { useCatalystResearchAt, useCatalystsAt, type NominationCatalystsState } from "@/app/_shared/share/useCatalystResearch";
import type { TagCatalyst } from "@/lib/nominate/liveData";
import { offeredCatalysts, spinCatalystPair, taggedCatalystIds } from "@/lib/spin/catalystTags";
import { tagsFor, toggleTag } from "@/lib/spin/flowCopy";
import type { SpinLanding } from "@/lib/spin/types";
import { loadPairCatalysts } from "../actions";

const NO_CATALYSTS: TagCatalyst[] = [];

/**
 * A live nomination's catalysts for a Spin or Swipe share sheet: research is asked for
 * once when the sheet opens (the server runs it at most once per nomination), and the
 * list re-reads while it runs. Anyone already offered as the guest, show or host is left
 * out.
 */
export function useSpinCatalysts(landing: SpinLanding, live: boolean): NominationCatalystsState {
  const catalystPair = spinCatalystPair(landing, live);
  const startedAt = useCatalystResearchAt(catalystPair, true);
  // Read once as the sheet opens (`loadPairCatalysts`); re-read only while research runs.
  const pairKey = catalystPair ? `${landing.show.dlogosSlug}:${landing.speaker.dlogosSlug}` : null;
  const [initial, setInitial] = useState<{ key: string; catalysts: TagCatalyst[] } | null>(null);
  useEffect(() => {
    if (!pairKey || !landing.show.dlogosSlug || !landing.speaker.dlogosSlug) return undefined;
    let live = true;
    void loadPairCatalysts({ podcast: landing.show.dlogosSlug, guest: landing.speaker.dlogosSlug })
      .catch(() => null)
      .then((r) => {
        if (live && r?.success && r.data) setInitial({ key: pairKey, catalysts: r.data });
      });
    return () => {
      live = false;
    };
  }, [pairKey, landing.show.dlogosSlug, landing.speaker.dlogosSlug]);
  const state = useCatalystsAt(catalystPair, startedAt, initial?.key === pairKey ? initial.catalysts : NO_CATALYSTS);
  const pair = tagsFor(landing).map((t) => t.handle);
  return { catalysts: offeredCatalysts(state.catalysts, pair), researching: state.researching };
}

/**
 * The nomination's catalysts as more chips of a share sheet's own Tag row, dressed by
 * the sheet (chipClassName) so they read like the guest and show chips beside them.
 * The post's own words are the tag state, as with those chips, so a hand edit and a
 * chip never disagree. While research runs with nothing found yet, placeholder chips
 * hold the row's space.
 */
export function CatalystTagChips({
  catalysts,
  researching,
  message,
  onMessage,
  chipClassName,
  ghostClassName,
}: {
  catalysts: TagCatalyst[];
  researching: boolean;
  message: string;
  onMessage: (update: (message: string) => string) => void;
  chipClassName: (on: boolean) => string;
  ghostClassName: string;
}) {
  const tagged = useMemo(() => taggedCatalystIds(message, catalysts), [message, catalysts]);
  if (catalysts.length === 0) {
    if (!researching) return null;
    return (
      <>
        {[0, 1, 2].map((i) => (
          <span key={i} className={ghostClassName} aria-hidden="true" />
        ))}
        <span className="sr-only" role="status">
          Finding people you could tag
        </span>
      </>
    );
  }
  return (
    <>
      {catalysts.map((c) => {
        const on = tagged.has(c.id);
        return (
          <CatalystChip
            key={c.id}
            catalyst={c}
            on={on}
            cardTokens
            className={chipClassName(on)}
            aria-label={`${on ? "Remove" : "Tag"} ${c.name}`}
            data-spin-catalyst={c.handle}
            onToggle={() => onMessage((m) => toggleTag(m, c.handle))}
          >
            {on ? <Check className="h-3 w-3" aria-hidden /> : <Plus className="h-3 w-3" aria-hidden />}@{c.handle}
          </CatalystChip>
        );
      })}
    </>
  );
}

/** The line under a sheet's Tag row, while it offers catalysts or is finding them. */
export function CatalystTagHint({ show, className }: { show: boolean; className: string }) {
  if (!show) return null;
  return <p className={className}>{CATALYST_TAG_HINT}</p>;
}
