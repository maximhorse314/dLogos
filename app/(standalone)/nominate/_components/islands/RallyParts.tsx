"use client";

import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import type { SharePlatform } from "@/hooks/useShare";
import { amountToggleLabel } from "@/lib/nominate/shareCard";
import { CatalystTagRow } from "@/app/_shared/share/CatalystTagRow";
import { CatalystAddContext } from "@/app/_shared/share/catalystAddContext";
import { ShareImageCarousel } from "@/app/_shared/share/ShareImageCarousel";
import { rallyOffersAmount, useRally, XMark } from "./RallyControls";
import { RallyAmountChoicePulse, RallyCatalystsPulse, RallyDeckPulse } from "./rallyPulses";
import { pendingProps } from "../pulses";
import s from "../nominate.module.css";

/*
 * RALLY'S LAZY PARTS (their own chunk, `rallyLazy.tsx`): each reads the step's state
 * (`useRally()`, `RallyControls.tsx`) and, until the data is there, pulses in its own place.
 */

/**
 * THE CARD LEADS (Brian, 2026-09-26): the image a fan is about to put in front of people, drawn
 * on the server and shown by the one share carousel; its box pulses until the deck is known.
 */
export function RallyDeck() {
  const rally = useRally();
  if (!rally) return <RallyDeckPulse />;
  return <ShareImageCarousel slides={rally.slides} index={rally.cardIndex} onShown={rally.onShown} themed sizes="(min-width: 640px) 560px, 92vw" />;
}

/**
 * The amount control, with the tones (the same kind of decision: what this share says about the
 * fan). Only for a committed amount, which only the signed-in fan's own row gives. Before the data,
 * `held` (the fan's own money in the URL, `rallyAmountHeld`) keeps its line for a hinted signed-in
 * visitor, so it does not push the row down when it arrives; otherwise nothing.
 */
export function RallyAmountChoice({ held = false }: { held?: boolean }) {
  const rally = useRally();
  if (!rally) return held ? <RallyAmountChoicePulse /> : null;
  if (!rallyOffersAmount(rally)) return null;
  return (
    <label className={s.cardOption}>
      <input type="checkbox" className={s.cardOptionBox} checked={rally.includeAmount} onChange={(e) => rally.setIncludeAmount(e.target.checked)} />
      <span className={s.cardOptionLabel}>{amountToggleLabel(rally.backing)}</span>
    </label>
  );
}

/** The catalysts to tag (the + only for the roles `AddCatalystGate` lets through), pulsing in the row's own classes until known. */
export function RallyCatalysts() {
  const rally = useRally();
  if (!rally) return <RallyCatalystsPulse />;
  return (
    <CatalystAddContext value={rally.catalystPair ? rally.addCatalystByHandle : null}>
      <CatalystTagRow
        catalysts={rally.catalysts}
        taggedIds={rally.taggedIds}
        onToggle={rally.toggleCatalyst}
        researching={rally.catalystsResearching}
        add={rally.data.addCatalyst ?? undefined}
        pendingIds={rally.pendingIds}
        removableIds={rally.removableIds}
        onRemove={rally.removeAddedCatalyst}
      />
    </CatalystAddContext>
  );
}

/**
 * The real brand marks, from the house Icon atom the production share row uses. Every button
 * shares through the step's one `useShare` binding (`RallyControls`). Pending until the data is there.
 */
export function RallyPlatforms() {
  const rally = useRally();
  const ready = rally !== null;
  const copied = rally?.copied ?? false;
  const share = (platform: SharePlatform) => rally?.share(platform);
  const btn = (extra?: string) => pendingProps(ready, extra ? `${s.platformBtn} ${extra}` : s.platformBtn);
  return (
    <div className={s.platformRow}>
      <button type="button" {...btn(copied ? s.platformCopied : undefined)} onClick={() => share("copy_link")} aria-label={copied ? "Link copied" : "Copy link"}>
        {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
      </button>
      {rally?.canNativeShare ? (
        <button type="button" {...btn()} onClick={() => share("native")} aria-label="Share with another app">
          <Share2 size={18} aria-hidden="true" />
        </button>
      ) : null}
      <button type="button" {...btn(s.platformText)} onClick={() => share("text")} aria-label="Share by message">
        <MessageCircle size={18} aria-hidden="true" />
      </button>
      <button type="button" {...btn(s.platformX)} onClick={() => share("x")} aria-label="Share on X">
        <XMark />
      </button>
      <button type="button" {...btn(s.platformInstagram)} onClick={() => share("copy_link")} aria-label="Copy for Instagram">
        <Icon variant="instagram" className={s.platformGlyph} />
      </button>
      <button type="button" {...btn(s.platformWhatsapp)} onClick={() => share("whatsapp")} aria-label="Share on WhatsApp">
        <Icon variant="whatsapp" className={s.platformGlyph} />
      </button>
      <button type="button" {...btn(s.platformFacebook)} onClick={() => share("facebook")} aria-label="Share on Facebook">
        <Icon variant="facebook" className={s.platformGlyph} />
      </button>
    </div>
  );
}
