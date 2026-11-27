/**
 * Use Cases tab section, cloned from delphi.ai's "Who it's for" block:
 * centered intro, quiet text tabs, then a portrait + checklist panel pair.
 * Speaker portraits are well-known faces from public/faces; podcaster plates
 * are real prod artwork via artThumb(); the fans one is a local asset.
 */
import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { USE_CASE_SHOW } from "./data";
import { artThumb, useReveal, useRotator } from "./hooks";
import { useLandingData } from "./landingData";
import {
  PORTRAIT_ROTATE_MS,
  SPEAKER_FACES,
  SPEAKERS_GENERIC_FOOTNOTE,
  TABS,
  portraitsForTab,
  type Portrait,
  type UseCaseTab,
} from "./useCaseLogic";

// Pure rules live in useCaseLogic.ts; re-exported for existing importers.
export { SPEAKER_FACES, portraitsForTab, type Portrait } from "./useCaseLogic";

interface UseCaseContent {
  portraitSrc: string;
  portraitAlt: string;
  /** Square show artwork rather than a photograph, so it is fitted whole
   *  instead of cropped — a crop cuts the show's own wordmark off. */
  portraitIsArtwork?: boolean;
  /** The default crop pulls toward the top, where a single subject's face
   *  sits. A group scene has no such anchor and loses half the room to it. */
  portraitFocusCenter?: boolean;
  title: string;
  checks: string[];
  footnote: string;
}

const CONTENT: Record<UseCaseTab, UseCaseContent> = {
  Fans: {
    /* The one portrait that is NOT a real nominee, deliberately: the fans tab
       is about the audience, not about a person we can name. A local asset
       rather than img() — that helper proxies external hosts, and a
       same-origin path needs no proxy. */
    portraitSrc: "/images/landing/fans-community.webp",
    portraitAlt: "A group of fans talking over coffee",
    portraitFocusCenter: true,
    title: "Bring your dream episodes to life.",
    checks: [
      "Vote for the guest you want on the show",
      "Submit the question that should get asked",
      "Rally friends with one link",
      "Get credited when the episode happens",
    ],
    footnote: "1,834 fans are rallying right now. Voting is free.",
  },
  Speakers: {
    portraitSrc: SPEAKER_FACES[0].src,
    portraitAlt: SPEAKER_FACES[0].name,
    title: "Know where you're wanted.",
    checks: [
      "See which shows fans want you on",
      "Read the questions before you accept",
      "Say yes when the room is already warm",
      "Spread your ideas on big shows",
    ],
    footnote: SPEAKERS_GENERIC_FOOTNOTE,
  },
  Podcasters: {
    portraitSrc: artThumb(USE_CASE_SHOW.imageUrl, 800),
    portraitAlt: `${USE_CASE_SHOW.name} show artwork`,
    portraitIsArtwork: true,
    title: "Grow your show before recording",
    checks: [
      "See guests ranked by your audience's votes",
      "Walk in with fan-filed topics and questions",
      "Claim your show's page and run it",
      "Connect authentically with fans to grow your show",
    ],
    footnote: "Every show already has a page. 3,381 nominations are open across them.",
  },
};

export function UseCasesSection() {
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  const [tab, setTab] = useState<UseCaseTab>(TABS[0]);
  const [revealRef, inView] = useReveal<HTMLDivElement>();
  const { communityStats, nominees, wallShows } = useLandingData();
  const baseContent = CONTENT[tab];
  const fans = communityStats.find((stat) => stat.label === "Fans")?.value;
  const nominations = communityStats.find((stat) => stat.label === "Nominations")?.value;

  // Rules and rationale live on portraitsForTab above.
  const portraits = useMemo<Portrait[]>(
    () =>
      portraitsForTab(tab, nominees, wallShows, {
        src: baseContent.portraitSrc,
        alt: baseContent.portraitAlt,
      }),
    [tab, nominees, wallShows, baseContent.portraitSrc, baseContent.portraitAlt],
  );

  // The rotator keeps counting across a tab switch, so every read is modulo the
  // CURRENT pool — otherwise moving from a 6-portrait tab to a 1-portrait one
  // indexes past the end and the frame renders empty.
  const rotation = useRotator(portraits.length, PORTRAIT_ROTATE_MS);
  const activeIndex = rotation % portraits.length;
  const active = portraits[activeIndex];

  const footnote = tab === "Fans" && fans
    ? `${fans} fans have joined dLogos. Voting is free.`
    : tab === "Podcasters" && nominations
      ? `Every show already has a page. ${nominations} nominations are open across them.`
      : active?.footnote ?? baseContent.footnote;
  const content = { ...baseContent, footnote };

  return (
    <section className={s.section}>
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          <span className={s.eyebrow}>Who it&apos;s for</span>
          <h2 className={s.sectionHead}>
            Everyone plays a part.
            <br />
            <span className={s.mutedLine}>Dialogos is shaped by:</span>
          </h2>
        </div>

        <div className={s.tabsRow} role="tablist" aria-label="Who dLogos is for">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`usecase-tab-${t}`}
              aria-selected={t === tab}
              aria-controls="usecase-panel"
              tabIndex={t === tab ? 0 : -1}
              className={t === tab ? `${s.tab} ${s.tabActive}` : s.tab}
              onClick={() => setTab(t)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const delta = e.key === "ArrowRight" ? 1 : -1;
                const next = TABS[(TABS.indexOf(tab) + delta + TABS.length) % TABS.length];
                setTab(next);
                document.getElementById(`usecase-tab-${next}`)?.focus();
              }}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Reveal wrapper stays mounted; the grid inside re-keys per tab. */}
        <div ref={revealRef} className={`${s.reveal} ${inView ? s.revealIn : ""}`}>
          <div
            key={tab}
            id="usecase-panel"
            role="tabpanel"
            aria-labelledby={`usecase-tab-${tab}`}
            className={s.useCaseGrid}
          >
            <div
              className={
                content.portraitIsArtwork
                  ? `${s.useCasePortrait} ${s.useCasePortraitArt}`
                  : s.useCasePortrait
              }
            >
              {/* Deliberately unkeyed and outside the stack: swapping this
                  element's src lets the browser hold the old blur until the new
                  one decodes, where a keyed remount would flash the frame's
                  bare backdrop between plates. */}
              {content.portraitIsArtwork && (
                <img
                  className={s.useCasePortraitArtBg}
                  src={active.src}
                  alt=""
                  aria-hidden="true"
                />
              )}
              {/* Every candidate is laid out and decoded once, and only opacity
                  changes — the existing `.useCasePortrait img` rule already
                  stacks them at inset 0. Rendering one image and swapping its
                  src would rotate through undecoded frames instead. */}
              {portraits.map((portrait, i) => (
                <img
                  key={portrait.src}
                  src={portrait.src}
                  // Only the visible frame is described; eight names announced
                  // for one illustrative portrait is noise, not access.
                  alt={i === activeIndex ? portrait.alt : ""}
                  className={[
                    content.portraitFocusCenter ? s.useCasePortraitCenter : "",
                    s.useCasePortraitSlide,
                    i === activeIndex ? s.useCasePortraitSlideActive : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
              ))}
            </div>
            <div className={s.useCasePanel}>
              <h3 className={s.cardTitle} style={{ fontSize: 34 }}>
                {content.title}
              </h3>
              <ul className={s.checkList}>
                {content.checks.map((check) => (
                  <li key={check} className={s.checkItem}>
                    <span className={s.checkIcon} aria-hidden="true">
                      <Check size={13} />
                    </span>
                    {check}
                  </li>
                ))}
              </ul>
              <p className={s.useCaseFootnote}>{content.footnote}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
