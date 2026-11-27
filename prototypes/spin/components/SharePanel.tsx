"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AtSign, Check, Link2, Plus } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { useShare, type SharePlatform } from "@/hooks/useShare";
import { RotatingLine, StepFrame, useWide } from "./FlowParts";
import { SHARE_HEADLINES, composeShareMessage, currentOrigin, isTagged, nominationHref, sharePresets, shareUrl, spinLine, tagsFor, toggleTag } from "./flowCopy";
import s from "./spin.module.css";
import { useSpinShareDeck, type DeckCard } from "./useSpinShareCard";
import { useSpinCardLink } from "./useSpinCardLink";
import { ShareDeck } from "./ShareDeck";
import { getUserInfo } from "@/utils/userStorage";
import { CatalystTagChips, CatalystTagHint, useSpinCatalysts } from "./SpinCatalystTags";
import type { SpinVote } from "./types";

interface SharePanelProps {
  vote: SpinVote;
  /** How many fans are in on this pairing, the fan included. */
  fans: number;
  loaded: Set<string>;
  /** Hands the arena the function its big button calls. The share itself lives here, with the message. */
  bind: (share: ((platform: SharePlatform) => void) | null) => void;
  onShared: (platform: string) => void;
}

/** Past this the message box scrolls inside itself (a fan who wrote an essay); every preset fits well under it. */
const MESSAGE_MAX_PX = 260;

/** The other doors, in the order people reach for them. Threads has no mark in the icon set, so it wears the @ it is known by. */
/** One chip of the Tag row: the guest, show and host, and any catalysts beside them. */
const tagChipClass = (on: boolean) =>
  `flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold transition ${
    on ? "bg-[#826bff] text-white" : "border border-white/18 text-white/75 hover:border-white/45 hover:text-white"
  }`;

export const SOCIALS: Array<{ platform: SharePlatform; label: string; icon: "whatsapp" | "telegram" | "linkedin" | "facebook" | "reddit" | null }> = [
  { platform: "whatsapp", label: "WhatsApp", icon: "whatsapp" },
  { platform: "telegram", label: "Telegram", icon: "telegram" },
  { platform: "facebook", label: "Facebook", icon: "facebook" },
  { platform: "threads", label: "Threads", icon: null },
  { platform: "reddit", label: "Reddit", icon: "reddit" },
  { platform: "linkedin", label: "LinkedIn", icon: "linkedin" },
];

/** How the fan's comment is signed on its card: their first name, else their username. */
function commenterName(): string | undefined {
  const u = getUserInfo();
  return u?.first_name?.trim() || u?.username?.trim() || undefined;
}

/**
 * Make it loud. The card is the thing: the real share card, big, landing like
 * it was thrown. Under it a message that is already written (pick another, or
 * edit it), the people worth tagging, and the places to send it.
 *
 * Every send goes through `useShare`, the app's one share chokepoint, as the
 * nomination's own `guest` target: sharing comes after the vote, so the
 * pairing is a real nomination by now and the share is recorded against it.
 * The big "Share on X" button lives in the arena's zone and calls back into
 * this panel.
 */
export function SharePanel({ vote, fans, loaded, bind, onShared }: SharePanelProps) {
  const wide = useWide();
  const { landing } = vote;
  const deck = useSpinShareDeck({ landing, votes: fans, comment: vote.comment, commenter: commenterName() });
  const presets = useMemo(() => sharePresets(landing, fans, vote.pledge?.amount ?? null, vote.comment), [landing, fans, vote.pledge, vote.comment]);
  const tags = useMemo(() => tagsFor(landing), [landing]);
  // Sharing comes after the vote, so a pairing with ids is a nomination by now.
  const { catalysts, researching } = useSpinCatalysts(landing, nominationHref(landing) !== null);
  const [presetKey, setPresetKey] = useState(presets[0].key);
  // The box holds the whole post as it will go out; a chip is on when its handle is in the words.
  const spin = spinLine(landing.id);
  const [message, setMessage] = useState(() => composeShareMessage(presets[0].body, [], spin));
  const text = message.trim();
  const box = useRef<HTMLTextAreaElement | null>(null);
  // The box grows with what is in it, so the tags and the footer are never scrolled out of sight inside it.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, MESSAGE_MAX_PX)}px`;
  }, [message]);
  // The nomination page, carrying the card on show once it is in storage (useSpinCardLink): what X unfurls.
  const [shown, setShown] = useState<DeckCard | null>(null);
  const url = useSpinCardLink({ landing, card: shown, baseUrl: shareUrl(landing, currentOrigin()), live: nominationHref(landing) !== null });
  const title = `${landing.speaker.name} on ${landing.show.name}`;

  const { share, copied } = useShare({
    target: {
      kind: "guest",
      podcastId: landing.show.dlogosId ?? "",
      podcastSlug: landing.show.dlogosSlug ?? undefined,
      nomineeSlug: landing.speaker.dlogosSlug ?? undefined,
      nomineeXHandle: landing.speaker.xHandle ?? undefined,
      nomineeName: landing.speaker.name,
    },
    surface: "spin_share",
    url,
    text,
    title,
  });

  useEffect(() => {
    bind((platform) => {
      void share(platform);
      onShared(platform);
    });
    return () => bind(null);
  }, [bind, onShared, share]);

  const send = (platform: SharePlatform) => {
    void share(platform);
    onShared(platform);
  };

  return (
    <StepFrame wide={wide} name="share">
      {/* The card and the words scroll on a short phone (and sit centred with air on a tall one). The doors never
          do: they stay at the bottom, right above Share on X. */}
      <div className={`${s.clips} -mx-5 flex min-h-0 w-[calc(100%+2.5rem)] max-w-none flex-1 flex-col overflow-y-auto overscroll-contain px-5`} data-spin-share-scroll>
      <div className="flex min-h-full w-full flex-none flex-col items-center justify-center pb-3">
      <h2 className="mt-[clamp(8px,2.4dvh,28px)] w-full flex-none text-center text-[min(clamp(30px,8.4vw,56px),7.6dvh)] font-semibold leading-[1] tracking-[-0.025em]">
        <RotatingLine lines={SHARE_HEADLINES} className="justify-items-center" every={2400} />
      </h2>

      {/* THE thing to share, led by the fan's own words when they wrote some. */}
      <div className="mt-[clamp(12px,2.6dvh,30px)] w-full flex-none">
        <ShareDeck cards={deck} landing={landing} loaded={loaded} onPicked={setShown} />
      </div>

      {/* Already written. Pick another voice, or make it yours. */}
      <div className={`${s.clips} -mx-5 mt-[clamp(14px,2.8dvh,28px)] flex w-[calc(100%+2.5rem)] max-w-none flex-none overflow-x-auto px-5`} data-spin-presets>
        <div className="mx-auto flex w-max gap-2">
        {presets.map((p) => {
          const on = p.key === presetKey;
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setPresetKey(p.key);
                // A new voice keeps who they tagged (catalysts too), and the footer.
                setMessage((m) => composeShareMessage(p.body, [...tags.map((t) => t.handle), ...catalysts.map((c) => c.handle)].filter((h) => isTagged(m, h)), spin));
              }}
              className={`h-9 flex-none rounded-full px-3.5 text-[13px] font-semibold transition ${
                on ? "bg-white text-[#0b0814]" : "border border-white/18 text-white/75 hover:border-white/45 hover:text-white"
              }`}
              data-spin-preset={p.key}
            >
              {p.label}
            </button>
          );
        })}
        </div>
      </div>
      <textarea
        ref={box}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={3}
        maxLength={280}
        aria-label="Your message"
        className="mt-3 w-full flex-none resize-none overflow-y-auto rounded-3xl border border-white/15 bg-white/[0.05] px-5 py-3.5 text-center text-[clamp(15px,4.2vw,17px)] leading-snug text-white outline-none transition focus:border-white/45"
        style={{ userSelect: "text" }}
        data-spin-share-message
      />

      {(tags.length > 0 || catalysts.length > 0 || researching) && (
        <div className="mt-3 flex w-full flex-none flex-wrap items-center justify-center gap-1.5" data-spin-tags>
          <span className="mr-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white/40">Tag</span>
          {tags.map((t) => {
            const on = isTagged(message, t.handle);
            return (
              <button
                key={t.handle}
                type="button"
                aria-pressed={on}
                aria-label={`${on ? "Remove" : "Tag"} ${t.label}`}
                onClick={() => setMessage((m) => toggleTag(m, t.handle))}
                className={tagChipClass(on)}
                data-spin-tag={t.handle}
              >
                {on ? <Check className="h-3 w-3" aria-hidden /> : <Plus className="h-3 w-3" aria-hidden />}@{t.handle}
              </button>
            );
          })}
          <CatalystTagChips
            catalysts={catalysts}
            researching={researching}
            message={message}
            onMessage={setMessage}
            chipClassName={tagChipClass}
            ghostClassName="h-8 w-20 rounded-full border border-white/18 motion-safe:animate-pulse"
          />
        </div>
      )}
      <CatalystTagHint show={catalysts.length > 0 || researching} className="mt-1.5 w-full flex-none text-center text-[12px] leading-snug text-white/45" />

      </div>
      </div>

      {/* X is the big button right below. These are the other doors, sitting next to it. */}
      <div className="flex w-full flex-none items-center justify-center gap-2 pb-1 pt-2" data-spin-socials>
        {SOCIALS.map((social) => (
          <button
            key={social.platform}
            type="button"
            onClick={() => send(social.platform)}
            aria-label={`Share on ${social.label}`}
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-white/18 bg-white/[0.05] text-white/85 transition hover:scale-105 hover:border-white/50 hover:text-white"
            data-spin-social={social.platform}
          >
            {social.icon ? <Icon variant={social.icon} className="h-[17px] w-[17px] [&_path]:fill-current" /> : <AtSign className="h-[17px] w-[17px]" aria-hidden />}
          </button>
        ))}
        <button
          type="button"
          onClick={() => send("copy_link")}
          aria-label={copied ? "Link copied" : "Copy link"}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-white/18 bg-white/[0.05] text-white/85 transition hover:scale-105 hover:border-white/50 hover:text-white"
          data-spin-social="copy_link"
          data-copied={copied || undefined}
        >
          {copied ? <Check className="h-4 w-4 text-emerald-300" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
        </button>
      </div>
    </StepFrame>
  );
}
