import Image from "next/image";
import { Check } from "lucide-react";
import s from "./landing.module.css";
import { USE_CASE_SHOW, type Nominee, type WallShow } from "@/lib/landing/data";
import { artThumb } from "@/lib/landing/imageUrls";
import { SPEAKER_FACES, SPEAKERS_GENERIC_FOOTNOTE, TABS, portraitsForTab, type Portrait, type UseCaseTab } from "@/lib/landing/useCaseLogic";

/**
 * "Who it's for": the tabs and the panel for one state (a tab and a portrait). Pure: the server
 * renders the first state into the HTML, and the `UseCases` island renders the same view once its
 * code loads, driving the tab and the rotation. The section's reveal is `LandingEffects`' observer.
 */

interface UseCaseContent {
  portraitSrc: string;
  portraitAlt: string;
  portraitIsArtwork?: boolean;
  portraitFocusCenter?: boolean;
  title: string;
  checks: string[];
  footnote: string;
}

const CONTENT: Record<UseCaseTab, UseCaseContent> = {
  Fans: {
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

/** What the section needs from the landing data, resolved on the server. */
export interface UseCasesData {
  /** Each tab's rotating portraits (`portraitsForTab`). */
  portraits: Record<UseCaseTab, Portrait[]>;
  /** The community counters the Fans and Podcasters footnotes quote. */
  fans?: string;
  nominations?: string;
  /** `landing.module.css`'s `revealIn`, the panel's reveal hook. */
  revealClass: string;
}

export function portraitsByTab(nominees: Nominee[], wallShows: WallShow[]): Record<UseCaseTab, Portrait[]> {
  const entries = TABS.map((tab) => [tab, portraitsForTab(tab, nominees, wallShows, { src: CONTENT[tab].portraitSrc, alt: CONTENT[tab].portraitAlt })]);
  return Object.fromEntries(entries) as Record<UseCaseTab, Portrait[]>;
}

export function UseCasesView({
  portraits,
  fans,
  nominations,
  revealClass,
  tab,
  rotation,
  revealed = false,
  onTab,
}: UseCasesData & {
  tab: UseCaseTab;
  /** Ticks of the portrait rotation; the active frame is this modulo the tab's frame count. */
  rotation: number;
  /** The panel was already revealed when the island replaced the server markup. */
  revealed?: boolean;
  onTab?: (tab: UseCaseTab) => void;
}) {
  const frames = portraits[tab];
  const activeIndex = rotation % frames.length;
  const active = frames[activeIndex];
  const content = CONTENT[tab];
  const footnote =
    tab === "Fans" && fans
      ? `${fans} fans have joined dLogos. Voting is free.`
      : tab === "Podcasters" && nominations
        ? `Every show already has a page. ${nominations} nominations are open across them.`
        : active?.footnote ?? content.footnote;

  return (
    <>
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
            onClick={onTab && (() => onTab(t))}
            onKeyDown={
              onTab &&
              ((e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const delta = e.key === "ArrowRight" ? 1 : -1;
                const next = TABS[(TABS.indexOf(tab) + delta + TABS.length) % TABS.length];
                onTab(next);
                document.getElementById(`usecase-tab-${next}`)?.focus();
              })
            }
          >
            {t}
          </button>
        ))}
      </div>

      <div className={revealed ? `${s.reveal} ${revealClass}` : s.reveal} data-reveal={revealClass}>
        <div key={tab} id="usecase-panel" role="tabpanel" aria-labelledby={`usecase-tab-${tab}`} className={s.useCaseGrid}>
          <div className={content.portraitIsArtwork ? `${s.useCasePortrait} ${s.useCasePortraitArt}` : s.useCasePortrait}>
            {content.portraitIsArtwork && active.src && (
              <Image className={s.useCasePortraitArtBg} src={active.src} alt="" aria-hidden="true" width={480} height={480} />
            )}
            {frames.map((portrait, i) => (
              // Every frame is laid out and decoded once; only its opacity changes.
              <Image
                key={portrait.src}
                src={portrait.src}
                width={800}
                height={800}
                sizes="(max-width: 900px) 100vw, 560px"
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
            <p className={s.useCaseFootnote}>{footnote}</p>
          </div>
        </div>
      </div>
    </>
  );
}
