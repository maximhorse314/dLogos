"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { AtSign, Check, Link2, X } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useShare, type ShareTarget } from "@/hooks/useShare";
import { ShareDeck } from "./ShareDeck";
import { RotatingLine, useWide } from "./FlowParts";
import { SOCIALS } from "./SharePanel";
import { composeShareMessage, currentOrigin, isTagged, nominationHref, shareUrl, spinLine, tagsFor } from "./flowCopy";
import { CatalystTagChips, CatalystTagHint, useSpinCatalysts } from "./SpinCatalystTags";
import s from "./spin.module.css";
import { useSpinShareDeck, type DeckCard } from "./useSpinShareCard";
import { useSpinCardLink } from "./useSpinCardLink";
import { useSpinRoom } from "./useSpinVoting";
import type { SpinLanding } from "./types";

const SHEET_HEADLINES = ["Put it out there.", "Start the chatter.", "Let them know.", "Make them book it."];

interface RevealShareSheetProps {
  landing: SpinLanding;
  loaded: Set<string>;
  onClose: () => void;
  /** On the share's analytics: /spin's "spin_reveal", or a page's own Spin. */
  surface?: string;
  /** Stacking. /spin has nothing above it; a page's Spin sits under the app's navbar and must clear it. */
  zClass?: string;
  /**
   * Render on <body>. A page's Spin is its own stacking layer (it isolates its reels and stamp), so a sheet left
   * inside it would sit under the page's navbar whatever its z-index.
   */
  portal?: boolean;
}

/**
 * Posts for a pairing nobody has voted on yet in this session. None of them
 * claims a count the fan is part of: a live nomination states its real votes,
 * anything else asks the question.
 */
export function revealPresets(landing: SpinLanding): Array<{ key: string; label: string; body: string }> {
  const guest = landing.speaker.name;
  const show = landing.show.name;
  const written = landing.card.share;
  const votes = landing.card.existing?.votes ?? 0;
  const crowd = votes > 0 ? ` ${new Intl.NumberFormat("en-US").format(votes)} fans already want it.` : "";
  return [
    // An Uncharted pairing has no take to quote, so its first preset just asks.
    landing.card.verdict === "uncharted"
      ? { key: "pitch", label: "The pitch", body: `${guest} on ${show}. Who's in?${crowd}` }
      : { key: "pitch", label: "The pitch", body: `${landing.card.headline} ${guest} on ${show}.${crowd}` },
    { key: "would", label: "Would you watch", body: `${guest} on ${show}. Would you watch that?${crowd}` },
    { key: "direct", label: "Call them out", body: written?.direct ?? `${show}: book ${guest}.${crowd}` },
  ];
}

/**
 * Share straight from the reveal, before any vote. A pairing that is already
 * a nomination shares as that nomination (its page, its share record); a fresh
 * one shares as a Spin pairing and points at Spin, since it has no page yet.
 */
export function RevealShareSheet({ landing, loaded, onClose, surface = "spin_reveal", zClass = "z-40", portal = false }: RevealShareSheetProps) {
  const wide = useWide();
  const live = Boolean(landing.card.existing) && nominationHref(landing) !== null;
  // The pairing's real public count, read now: a fresh pairing's 0 is a fact too ("you could be vote 1"), and it
  // is what lets the gallery's counting templates in. A staged (sample) count never reaches a card.
  const room = useSpinRoom(landing);
  const votes = room && !room.sampleCount ? room.count : landing.card.existing?.votes ?? null;
  const deck = useSpinShareDeck({ landing, votes });
  const presets = useMemo(() => revealPresets(landing), [landing]);
  const tags = useMemo(() => tagsFor(landing).map((t) => t.handle), [landing]);
  const { catalysts, researching } = useSpinCatalysts(landing, live);
  const [presetKey, setPresetKey] = useState(presets[0].key);
  // A live pairing links its nomination page, so Spin gets its own line under the post; a fresh one already links Spin.
  const spin = live ? spinLine(landing.id) : null;
  const [message, setMessage] = useState(() => composeShareMessage(presets[0].body, tags, spin));
  const box = useRef<HTMLTextAreaElement | null>(null);
  // Grows with what is in it, so the tags and the footer are never scrolled out of sight inside it.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 260)}px`;
  }, [message]);
  const [shown, setShown] = useState<DeckCard | null>(null);
  const url = useSpinCardLink({ landing, card: shown, baseUrl: live ? shareUrl(landing, currentOrigin()) : `${currentOrigin()}/spin`, live });
  const title = `${landing.speaker.name} on ${landing.show.name}`;

  const target: ShareTarget = live
    ? {
        kind: "guest",
        podcastId: landing.show.dlogosId ?? "",
        podcastSlug: landing.show.dlogosSlug ?? undefined,
        nomineeSlug: landing.speaker.dlogosSlug ?? undefined,
        nomineeXHandle: landing.speaker.xHandle ?? undefined,
        nomineeName: landing.speaker.name,
      }
    : { kind: "content", contentType: "spin_pairing", contentId: landing.id, title, url };
  const { share, copied } = useShare({ target, surface, url, text: message.trim(), title });

  // A modal layer: focus moves in, Tab stays inside, and focus goes back to the Share button on close.
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Phone: a bottom sheet that slides up and swipes away. Web: a panel that pops in with a bounce.
  const panel = wide
    ? {
        className: `${s.clips} relative flex max-h-[92dvh] w-full max-w-[680px] flex-col items-center overflow-y-auto [&>*]:shrink-0 rounded-[36px] border border-gray-200 bg-white px-8 pb-8 pt-9 [@media(max-height:780px)]:pb-6 [@media(max-height:780px)]:pt-7 text-gray-900 shadow-[0_40px_120px_-30px_rgba(26,20,40,0.45)] dark:border-white/15 dark:bg-[#120d22]/95 dark:text-white dark:shadow-[0_40px_120px_-30px_rgba(130,107,255,0.7),0_0_0_1px_rgba(255,204,95,0.08)]`,
        initial: { opacity: 0, scale: 0.6, rotate: -6, y: 40 },
        animate: { opacity: 1, scale: 1, rotate: 0, y: 0 },
        exit: { opacity: 0, scale: 0.85, rotate: 3, y: 20, transition: { duration: 0.16 } },
        transition: { type: "spring" as const, stiffness: 380, damping: 18 },
      }
    : {
        className: `${s.clips} relative flex max-h-[94dvh] w-full flex-col items-center overflow-y-auto [&>*]:shrink-0 rounded-t-[28px] border-t border-gray-200 bg-white px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-3 text-gray-900 shadow-[0_-30px_80px_-20px_rgba(26,20,40,0.35)] dark:border-white/15 dark:bg-[#120d22] dark:text-white dark:shadow-[0_-30px_80px_-20px_rgba(130,107,255,0.55)]`,
        initial: { y: "100%" },
        animate: { y: 0 },
        exit: { y: "100%", transition: { duration: 0.22, ease: [0.4, 0, 1, 1] as const } },
        transition: { type: "spring" as const, stiffness: 340, damping: 34 },
      };

  const sheet = (
    <motion.div
      className={`${s.revealSheet} fixed inset-0 ${zClass} flex justify-center bg-[#251633]/35 backdrop-blur-md dark:bg-[#0b0814]/75 ${wide ? "items-center p-6" : "items-end"}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${title}`}
      data-spin-reveal-share
      data-spin-share-variant={wide ? "modal" : "sheet"}
    >
      <motion.div
        ref={panelRef}
        tabIndex={-1}
        className={`${panel.className} outline-none`}
        initial={panel.initial}
        animate={panel.animate}
        exit={panel.exit}
        transition={panel.transition}
        onClick={(e) => e.stopPropagation()}
        // Phone: drag the sheet down to put it away, the way every native sheet works.
        drag={wide ? false : "y"}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 120 || info.velocity.y > 600) onClose();
        }}
      >
        {wide ? (
          <>
            <span className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[#ffcc5f]/20 blur-3xl" aria-hidden />
            <span className="pointer-events-none absolute -bottom-28 -right-20 h-72 w-72 rounded-full bg-[#826bff]/15 blur-3xl dark:bg-[#826bff]/30" aria-hidden />
          </>
        ) : (
          <span className="mb-4 h-1.5 w-11 flex-none rounded-full bg-gray-300 dark:bg-white/25" aria-hidden />
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className={`absolute ${wide ? "right-5 top-5" : "right-4 top-4"} z-10 flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 text-gray-600 transition hover:rotate-90 hover:border-gray-400 hover:text-gray-900 dark:border-white/15 dark:text-white/70 dark:hover:border-white/40 dark:hover:text-white`}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h2 className={`relative mb-6 [@media(max-height:780px)]:mb-4 w-full text-center font-semibold leading-none tracking-[-0.025em] ${wide ? "text-[44px] [@media(max-height:780px)]:text-[38px]" : "px-10 text-[28px]"}`}>
          <RotatingLine lines={SHEET_HEADLINES} className="justify-items-center" every={2200} />
        </h2>

        <ShareDeck cards={deck} landing={landing} loaded={loaded} maxHeightDvh={wide ? 24 : 19} onPicked={setShown} />

        <div className="mt-6 [@media(max-height:780px)]:mt-4 flex flex-wrap justify-center gap-2">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={p.key === presetKey}
              onClick={() => {
                setPresetKey(p.key);
                // The pair's own handles always ride along; a catalyst stays only if the fan tagged them.
                setMessage((m) => composeShareMessage(p.body, [...tags, ...catalysts.map((c) => c.handle).filter((h) => isTagged(m, h))], spin));
              }}
              className={`h-9 rounded-full px-3.5 text-[13px] font-semibold transition ${
                p.key === presetKey
                  ? "bg-gray-900 text-white dark:bg-white dark:text-[#0b0814]"
                  : "border border-gray-300 text-gray-700 hover:border-gray-400 hover:text-gray-900 dark:border-white/18 dark:text-white/75 dark:hover:border-white/45 dark:hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <textarea
          ref={box}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          maxLength={280}
          aria-label="Your message"
          className="mt-3 w-full resize-none rounded-3xl border border-gray-300 bg-white px-5 py-3.5 text-center text-[16px] leading-snug text-gray-900 outline-none transition focus:border-dld-violet dark:border-white/15 dark:bg-white/[0.05] dark:text-white dark:focus:border-white/45"
        />
        {/* The guest, show and host ride along in every line; the Tag row offers the catalysts. */}
        {(catalysts.length > 0 || researching) && (
          <div className="mt-3 flex w-full flex-wrap items-center justify-center gap-1.5" data-spin-tags>
            <span className="mr-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gray-500 dark:text-white/40">Tag</span>
            <CatalystTagChips
              catalysts={catalysts}
              researching={researching}
              message={message}
              onMessage={setMessage}
              chipClassName={(on) =>
                `flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold transition ${
                  on
                    ? "bg-[#826bff] text-white"
                    : "border border-gray-300 text-gray-700 hover:border-gray-400 hover:text-gray-900 dark:border-white/18 dark:text-white/75 dark:hover:border-white/45 dark:hover:text-white"
                }`
              }
              ghostClassName="h-8 w-20 rounded-full bg-gray-200 motion-safe:animate-pulse dark:bg-white/10"
            />
          </div>
        )}
        <CatalystTagHint show={catalysts.length > 0 || researching} className="mt-1.5 text-center text-[12px] leading-snug text-gray-500 dark:text-white/45" />

        <button type="button" onClick={() => void share("x")} className={`${s.verdictButton} ${s.yesButton} mt-5 [@media(max-height:780px)]:mt-4 w-full`} data-spin-action="reveal-share-x">
          Share on X
        </button>
        <div className="mt-4 flex items-center justify-center gap-2">
          {SOCIALS.map((social) => (
            <button
              key={social.platform}
              type="button"
              onClick={() => void share(social.platform)}
              aria-label={`Share on ${social.label}`}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition hover:scale-105 hover:border-gray-400 hover:text-gray-900 dark:border-white/18 dark:bg-white/[0.05] dark:text-white/85 dark:hover:border-white/50 dark:hover:text-white"
            >
              {social.icon ? <Icon variant={social.icon} className="h-[17px] w-[17px] [&_path]:fill-current" /> : <AtSign className="h-[17px] w-[17px]" aria-hidden />}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void share("copy_link")}
            aria-label={copied ? "Link copied" : "Copy link"}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition hover:scale-105 hover:border-gray-400 hover:text-gray-900 dark:border-white/18 dark:bg-white/[0.05] dark:text-white/85 dark:hover:border-white/50 dark:hover:text-white"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
  // Mounted only after a click, so <body> is there.
  return portal ? createPortal(sheet, document.body) : sheet;
}
