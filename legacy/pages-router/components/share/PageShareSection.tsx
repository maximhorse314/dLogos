"use client";

/**
 * "Share this podcast" / "Share this speaker" — the guest page's inline share
 * section, as a sibling for the two pages that had only a share MODAL.
 *
 * The modal stays. This is the surface a fan reaches by scrolling, and it shows
 * the card that will actually unfurl when they post the link.
 *
 * WHAT IT DRAWS is decided by `shareSectionCards` (pageShareLogic.ts) over the
 * candidates register, so the carousel holds exactly the families the admin
 * hub's gallery previews for the same page. A family whose fact is missing is
 * withheld rather than drawn as a zero, and with nothing offered the section
 * renders nothing at all.
 *
 * TWO COSTS THIS FILE MANAGES, both because it sits on a public page:
 *  - the register's drawing code is loaded through `next/dynamic` (client only),
 *    so it never lands in the page's first bundle;
 *  - the board read (up to three requests for a show, one per show for a
 *    speaker's momentum window) does not fire until the section is near the
 *    viewport. It is the last section on the page; most visits never reach it.
 * Neither is load-bearing for the section rendering: with no read at all the
 * default card still draws from the name and artwork the page already holds,
 * and the conditional family stays withheld.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { shareLinkRefFor, useShare } from "@/hooks/useShare";
import { useShareLink } from "@/hooks/useShareLink";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { ShareSectionBody } from "@/components/share/ShareSectionBody";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import {
  SHARE_SECTION_SURFACE,
  SHARE_SECTION_TITLE,
  shareCardFilename,
  shareSectionCards,
  shareSectionTarget,
  shareSectionText,
  shareSectionUrl,
  type ShareFacts,
  type ShareSectionCard,
  type ShareSubject,
} from "@/components/share/pageShareLogic";
import type { CandidateKind } from "@/lib/share-templates/shared/types";
import { loadShareSectionFacts } from "@/components/share/pageShareFacts";

/**
 * The card's own footprint, held while the chunk loads and before the section
 * comes into view, so the buttons beside it never move when the card arrives.
 */
function CardPlaceholder() {
  return <div className="w-full rounded-xl bg-gray-100 dark:bg-gray-900" style={{ aspectRatio: "1200 / 630" }} aria-hidden />;
}

const ShareCardCarousel = dynamic(() => import("@/components/share/ShareCardCarousel"), {
  ssr: false,
  loading: () => <CardPlaceholder />,
});

/**
 * The carousel with its download buttons. A saved card is recorded through the
 * `useShare` chokepoint (platform "download", with the family that was saved),
 * so it lands in the same `share_v1:*` event as every other way off this page.
 */
function CardsPreview({ subject, slides, origin }: { subject: ShareSubject; slides: ShareSectionCard[]; origin: string }) {
  const { share } = useShare({
    target: shareSectionTarget(subject),
    surface: SHARE_SECTION_SURFACE[subject.kind],
    url: shareSectionUrl(subject, origin),
    text: shareSectionText(subject),
  });
  const downloadName = useCallback((kind: CandidateKind) => shareCardFilename(subject, kind), [subject]);
  const onDownloaded = useCallback((kind: CandidateKind) => void share("download", { card_kind: kind }), [share]);
  return (
    <ShareCardCarousel
      slides={slides}
      subjectName={subject.name}
      downloadName={downloadName}
      onDownloaded={onDownloaded}
    />
  );
}

interface PageShareSectionProps {
  /** The page's entity. Null when it could not be identified: nothing renders. */
  subject: ShareSubject | null;
  /** The page's `page_config`; only `share_overrides` is read out of it. */
  pageConfig?: unknown;
  /** Admin heading override, where the page supports one. */
  title?: string;
  subtitle?: string | null;
}

export function PageShareSection({ subject, pageConfig, title, subtitle }: PageShareSectionProps) {
  const [facts, setFacts] = useState<ShareFacts>(null);
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  const overrides = useMemo(() => overridesFromPageConfig(pageConfig), [pageConfig]);
  // The page's share link: the cards print what the Share buttons send.
  const shareLink = useShareLink(subject ? shareLinkRefFor(shareSectionTarget(subject)) : null);
  const cards = useMemo(
    () => shareSectionCards(subject, facts, overrides, shareLink?.label),
    [subject, facts, overrides, shareLink],
  );

  useEffect(() => {
    const el = ref.current;
    // Every supported browser has IntersectionObserver; without one the default placeholder stays.
    if (!el || inView || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setInView(true);
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView || !subject) return;
    let live = true;
    // Best-effort, always: a read we did not get is not a zero, so a failure
    // simply leaves the conditional family withheld.
    loadShareSectionFacts(subject)
      .then((next) => {
        if (live && next) setFacts(next);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [inView, subject]);

  if (!subject || cards.offered.length === 0) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
  const heading = title?.trim() || SHARE_SECTION_TITLE[subject.kind];

  return (
    <div
      ref={ref}
      data-share-section={subject.kind}
      // The withheld families' reasons, for anyone auditing what this page is
      // offering. Admin vocabulary, so an attribute and not reading order.
      data-share-withheld={cards.withheld.map((w) => `${w.kind}: ${w.reason}`).join(" | ") || undefined}
    >
      <V3SectionHeader title={heading} subtitle={subtitle ?? undefined} collapsible={false}>
        <ShareSectionBody
          preview={
            inView ? <CardsPreview subject={subject} slides={cards.offered} origin={origin} /> : <CardPlaceholder />
          }
          shareUrl={shareSectionUrl(subject, origin)}
          shareText={shareSectionText(subject)}
          target={shareSectionTarget(subject)}
          surface={SHARE_SECTION_SURFACE[subject.kind]}
        />
      </V3SectionHeader>
    </div>
  );
}

export default PageShareSection;
