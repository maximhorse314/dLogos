import { Fragment, Suspense } from "react";
import Image from "next/image";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { initialsOf } from "@/app/_shared/lib/browseLogic";
import { tracked } from "@/app/_shared/primitives/delegated";
import { TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SiteFooter } from "@/app/_shared/sections/siteFooter/SiteFooter";
import { X } from "@/components/ui/atoms/icons/components/X";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { Reddit } from "@/components/ui/atoms/icons/components/Reddit";
import { Spotify } from "@/components/ui/atoms/icons/components/Spotify";
import { Discord } from "@/components/ui/atoms/icons/components/Discord";
import { ApplePodcasts } from "@/components/ui/atoms/icons/components/ApplePodcasts";
import { Threads } from "@/components/ui/atoms/icons/components/Threads";
import { PersonaNav } from "../../_components/PersonaNav";
import { TEAM_MEMBER } from "@/lib/podcasters/data";
import {
  ASKS,
  CASES,
  GAP,
  HERO,
  HOW,
  LINEAGE,
  MARKET,
  NAME,
  NAV,
  NOW,
  RECORDING,
  SPINE,
  TEAM,
  VALUES,
  WORD,
  spineEntry,
  type AskPlatform,
  type CaseFile,
  type CasePerson,
  type Era,
  type Founder,
  type FounderLine,
  type SectionId,
} from "../_lib/content";
import { formatClock } from "../_lib/clock";
import { dealSlots } from "../_lib/live";
import type { LiveNomination, LiveQuote } from "../_lib/types";
import { loadLive, loadTotals } from "../_lib/loaders";
import { LazyMarketStage, LazyWordField } from "./islands/lazy";
import { WordFieldView } from "./WordFieldView";
import { MarketStageView } from "./MarketStageView";
import s from "./about.module.css";

/**
 * /about-us as server markup, frame first. Copy lives in `_lib/content.ts`; the two pieces built
 * from data (the totals and the live nominations, in "Now") read their own deploy-tier loaders
 * inside their own `<Suspense>`, whose fallback is the piece's own shape. The islands are the
 * hero's word field, the discourse market's stage (its orb field loads near the viewport) and the
 * page effects (spine, name story, case files, reveals, analytics). Crawlers read the whole page.
 */

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** The Cal link /for-hosts and /for-guests use. */
const CAL_URL = TEAM_MEMBER.calUrl;

const WHOLE = new Intl.NumberFormat("en-US");
const formatWhole = (n: number) => WHOLE.format(Math.round(n));

/** The word so far: the letters before this section, this section's letter, and the rest still to come. */
function Sigil({ id }: { id: SectionId }) {
  const index = SPINE.findIndex((entry) => entry.id === id);
  const letters = Array.from(WORD);
  return (
    <p className={s.sigil}>
      <span className={s.sigilWord} lang="el" aria-hidden="true">
        <span className={s.sigilPast}>{letters.slice(0, index).join("")}</span>
        <span className={s.sigilNow}>{letters[index]}</span>
        <span className={s.sigilNext}>{letters.slice(index + 1).join("")}</span>
      </span>
      <span className={s.sigilLabel}>{spineEntry(id).label}</span>
    </p>
  );
}

function SectionHead({ id, title, center = false }: { id: SectionId; title: string; center?: boolean }) {
  return (
    <div className={center ? `${s.head} ${s.headCenter}` : s.head}>
      <Sigil id={id} />
      <h2 id={`${id}-title`} className={s.h2}>
        {title}
      </h2>
    </div>
  );
}

/** A huge, faint letter behind a section: texture, not content. */
function Watermark({ id }: { id: SectionId }) {
  return (
    <span className={s.watermark} lang="el" aria-hidden="true">
      {spineEntry(id).letter}
    </span>
  );
}

function Spine() {
  return (
    <nav className={s.spine} aria-label="Sections">
      <ol className={s.spineList}>
        {SPINE.map((entry) => (
          <li key={entry.id}>
            <a href={`#${entry.id}`} className={s.spineLink} data-spine-link={entry.id}>
              <span className={s.spineLetter} lang="el" aria-hidden="true">
                {entry.letter}
              </span>
              <span className={s.spineLabel}>{entry.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A Cal link. `data-book-call` is how AboutEffects tracks the opening, by surface. */
function CallLink({ surface, className, children }: { surface: string; className: string; children: React.ReactNode }) {
  return (
    <a href={CAL_URL} target="_blank" rel="noopener noreferrer" className={className} data-book-call={surface}>
      {children}
    </a>
  );
}

/** The signed-in header (the one /for-hosts and /for-guests wear signed in): plain links, one bordered call link on a phone. */
function Header() {
  return (
    <header className={s.header}>
      <div className={`${s.wrap} ${s.headerInner}`}>
        <SiteLink href="/" className={s.wordmark}>
          dLogos
        </SiteLink>
        <nav className={s.nav} aria-label="Main">
          <SiteLink href="/vision" className={s.navLink}>
            {NAV.vision}
          </SiteLink>
          <SiteLink href="/for-hosts" className={s.navLink}>
            {NAV.shows}
          </SiteLink>
          <SiteLink href="/for-guests" className={s.navLink}>
            {NAV.guests}
          </SiteLink>
          <SiteLink href="/explore" className={s.navLink}>
            {NAV.explore}
          </SiteLink>
          <CallLink surface="header" className={s.navLink}>
            {NAV.call}
          </CallLink>
          <CallLink surface="header_mobile" className={s.navCall}>
            {NAV.call}
          </CallLink>
        </nav>
      </div>
    </header>
  );
}

/** The house platform icons, gold as everywhere else on the site. */
const ASK_ICONS: Record<AskPlatform, React.FC<React.SVGProps<SVGSVGElement>>> = {
  x: X,
  youtube: YouTube,
  reddit: Reddit,
  spotify: Spotify,
  discord: Discord,
  applePodcasts: ApplePodcasts,
  threads: Threads,
};

/**
 * When each card lights ("+1 counted"): a fixed shuffle of 0..13 across the two rows, so the
 * light jumps between rows and along them. One card lights per step of the cycle (CSS).
 */
const LIT_ORDER: readonly (readonly number[])[] = [
  [0, 9, 4, 12, 2, 7, 11],
  [5, 1, 13, 8, 3, 10, 6],
];

/** The marquee's seconds per lap: a row a little slower than the one above it, the other way. */
const ROW_SECONDS = [90, 110];

/**
 * Two rows of asks drifting under the hero, opposite ways, one card lit at a time. CSS only:
 * each row is two copies of its cards, the second hidden from assistive tech, sliding half
 * their width per lap. Still under reduced motion.
 */
function AskRows() {
  return (
    <div className={s.asks} role="region" aria-label={ASKS.label}>
      {ASKS.rows.map((row, r) => (
        <div key={r} className={s.askRow}>
          <div
            className={r % 2 ? `${s.askTrack} ${s.askTrackReverse}` : s.askTrack}
            style={{ "--dur": `${ROW_SECONDS[r] ?? 100}s` } as Vars}
          >
            {[0, 1].map((copy) => (
              <ul key={copy} className={s.askList} aria-hidden={copy === 1 ? "true" : undefined}>
                {row.map((ask, i) => {
                  const Icon = ASK_ICONS[ask.platform];
                  return (
                    <li key={`${ask.where}-${i}`} className={s.askCard} style={{ "--k": String(LIT_ORDER[r]?.[i] ?? i) } as Vars}>
                      <span className={s.askWhere}>
                        <Icon className={s.askIcon} aria-hidden="true" focusable="false" />
                        {ask.where}
                      </span>
                      <span className={s.askText}>{ask.text}</span>
                      <span className={s.askBadge} aria-hidden="true">
                        {ASKS.counted}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ))}
          </div>
        </div>
      ))}
      <p className={s.askCaption}>
        {ASKS.caption.lead} <b>{ASKS.caption.accent}</b>
      </p>
    </div>
  );
}

function Hero() {
  return (
    <section id="top" className={s.hero} data-spine-section="" aria-labelledby="about-title">
      <div className={s.heroGlow} aria-hidden="true" />
      <div className={`${s.wrap} ${s.heroInner}`}>
        <p className={s.heroEyebrow}>{HERO.eyebrow}</p>
        <LazyWordField words={HERO.words}>
          <WordFieldView words={HERO.words} />
        </LazyWordField>
        <h1 id="about-title" className={s.heroTitle}>
          {HERO.title}
        </h1>
        <p className={s.heroLede}>{HERO.lede}</p>
        <div className={s.ctaRow}>
          <SiteLink href="/nominate" className={`${s.btn} ${s.btnPrimary}`} {...tracked("start_nomination", "about_hero")}>
            {HERO.primary}
          </SiteLink>
          <a href="#now" className={`${s.btn} ${s.btnGhost}`}>
            {HERO.secondary}
          </a>
        </div>
      </div>
      <AskRows />
    </section>
  );
}

/**
 * The name, as one word that turns through three states (the stage's `data-beat`):
 * dia·logos, then dLogos (the d goes gold), then decentralizing the Logos. Pieces that
 * come and go open and close in place (`data-on` lists the beats a piece shows in), so
 * the d and the "ogos" never move to another element.
 */
function NameMorph() {
  const { glosses } = NAME;
  return (
    <p className={s.morph}>
      <span className={s.morphPart}>
        <span className={s.morphD}>d</span>
        <span className={s.morphSeg} data-on="0">
          ia
        </span>
        <span className={s.morphSeg} data-on="2">
          ecentralizing
        </span>
        <span className={s.morphGloss} data-on="0">
          {glosses.dia}
        </span>
        <span className={`${s.morphGloss} ${s.morphGlossGold}`} data-on="1">
          {glosses.d}
        </span>
      </span>
      <span className={s.morphSeg} data-on="0">
        <span className={s.morphDot}>
          <i />
        </span>
      </span>
      <span className={s.morphSeg} data-on="2">
        {" the "}
      </span>
      <span className={s.morphPart}>
        <span className={s.morphSeg} data-on="0">
          l
        </span>
        <span className={s.morphSeg} data-on="1 2">
          L
        </span>
        <span>ogos</span>
        <span className={s.morphGloss} data-on="0 1">
          {glosses.logos}
        </span>
      </span>
    </p>
  );
}

function Name() {
  return (
    <section id="name" className={s.section} data-spine-section="" aria-labelledby="name-title">
      <Watermark id="name" />
      <div className={s.wrap}>
        <SectionHead id="name" title={NAME.title} />
      </div>
      <div className={s.nameScroll}>
        <div className={s.nameSticky}>
          <div className={`${s.wrap} ${s.nameStage}`} data-name-stage="" data-beat="0">
            <div className={s.nameWords} aria-hidden="true">
              <NameMorph />
            </div>
            <div className={s.nameBodies}>
              {NAME.beats.map((beat, i) => (
                <p key={beat.key} className={s.nameBody} data-beat-body={String(i)}>
                  {beat.body}
                </p>
              ))}
            </div>
            <ol className={s.nameDots} aria-hidden="true">
              {NAME.beats.map((beat, i) => (
                <li key={beat.key} data-beat-dot={String(i)} />
              ))}
            </ol>
          </div>
        </div>
        <div className={s.nameSteps} aria-hidden="true">
          {NAME.beats.map((beat, i) => (
            <div key={beat.key} className={s.nameStep} data-beat-step={String(i)} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** Now: a nomination (a person, a show) with its crowd around it. */
function NowArt() {
  return (
    <div className={s.nowArt} aria-hidden="true">
      <span className={s.nowCrowd}>
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={s.nowHex} style={{ "--i": String(i) } as Vars} />
        ))}
      </span>
      <span className={s.nowPair}>
        <span className={s.nowRing} />
        <span className={s.nowPlate} />
      </span>
    </div>
  );
}

function EraArt({ era }: { era: Era }) {
  if (!era.image) return <NowArt />;
  return (
    <>
      {/* A committed static file: no image optimizer request (see _lib/loaders.ts on the budget). */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a committed static file served as is (no optimizer request, see _lib/loaders.ts) */}
      <img
        className={s.eraImg}
        src={era.image.src}
        alt={era.image.alt}
        width={era.image.width}
        height={era.image.height}
        loading="lazy"
        decoding="async"
        style={era.image.position ? { objectPosition: era.image.position } : undefined}
      />
      {era.recording && (
        // Decorative: a red light and a clock three hours into a conversation. AboutEffects
        // advances the clock while the card is on screen.
        <span className={s.rec} aria-hidden="true">
          <span className={s.recLabel}>
            <i className={s.recDot} />
            {RECORDING.label}
          </span>
          <span className={s.recTime} data-rec-time={String(RECORDING.startSeconds)}>
            {formatClock(RECORDING.startSeconds)}
          </span>
        </span>
      )}
    </>
  );
}

function Lineage() {
  return (
    <section id="lineage" className={`${s.section} ${s.band}`} data-spine-section="" aria-labelledby="lineage-title">
      <Watermark id="lineage" />
      <div className={s.wrap}>
        <SectionHead id="lineage" title={LINEAGE.title} />
        <ol className={s.eras} data-reveal="">
          {LINEAGE.eras.map((era, i) => (
            <li key={era.key} className={era.live ? `${s.era} ${s.eraLive}` : s.era} style={{ "--i": String(i) } as Vars}>
              <div className={s.eraArt}>
                <EraArt era={era} />
              </div>
              <p className={s.eraWhen}>
                <span className={s.eraDot} aria-hidden="true" />
                {era.when}
              </p>
              <h3 className={s.eraName}>{era.name}</h3>
              <p className={s.eraLine}>{era.line}</p>
              {era.image && (
                <p className={s.eraCredit}>
                  {era.image.creditHref ? (
                    <a href={era.image.creditHref} target="_blank" rel="noopener noreferrer">
                      {era.image.credit}
                    </a>
                  ) : (
                    era.image.credit
                  )}
                </p>
              )}
            </li>
          ))}
        </ol>
        <p className={s.coda}>{LINEAGE.coda}</p>
      </div>
    </section>
  );
}

/** The label over a section that carries no letter of the word (the case files, the market). */
function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className={s.eyebrow}>{children}</p>;
}

function Portrait({ person, side }: { person: CasePerson; side: "left" | "right" }) {
  return (
    <figure className={side === "left" ? `${s.portrait} ${s.portraitLeft}` : s.portrait}>
      <span className={s.portraitFrame}>
        <span className={s.portraitInner}>
          {/* A committed static file: no image optimizer request. Inactive panels are `hidden`, so their portraits wait. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a committed static file served as is (no optimizer request, see _lib/loaders.ts) */}
          <img
            className={s.portraitImg}
            src={person.photo.src}
            alt={person.name}
            width={person.photo.width}
            height={person.photo.height}
            loading="lazy"
            decoding="async"
          />
        </span>
      </span>
      <figcaption className={s.portraitCaption}>
        <span className={s.portraitName}>{person.name}</span>
        <span className={s.portraitRole}>{person.role}</span>
      </figcaption>
    </figure>
  );
}

function PhotoCredit({ person }: { person: CasePerson }) {
  return (
    <>
      <a href={person.photo.href} target="_blank" rel="noopener noreferrer">
        {person.photo.author}
      </a>
      , {person.photo.license}.
    </>
  );
}

/** A title whose hyphenated words never break at the hyphen ("multimillion-" / "dollar"). */
function KeepHyphensWhole({ text }: { text: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {word.includes("-") ? <span className={s.keepWhole}>{word}</span> : word}
        </Fragment>
      ))}
    </>
  );
}

/** One exhibit: the pair, the way to its nomination (or, for Exhibit A, what was pledged), and three beats. */
function CasePanel({ file, index }: { file: CaseFile; index: number }) {
  return (
    <div
      id={`case-panel-${file.key}`}
      role="tabpanel"
      aria-labelledby={`case-tab-${file.key}`}
      className={s.casePanel}
      data-case-panel={String(index)}
      hidden={index !== 0}
    >
      <div className={s.caseHead}>
        <p className={s.caseWhen}>{file.when}</p>
        <h3 className={s.caseTitle}>
          <KeepHyphensWhole text={file.title} />
        </h3>
      </div>
      <div className={s.caseStage}>
        <Portrait person={file.left} side="left" />
        <div className={s.caseCenter}>
          {file.nomination ? (
            <SiteLink
              href={file.nomination}
              className={`${s.btn} ${s.btnPrimary} ${s.caseView}`}
              {...tracked("open_nomination", "about_cases", { case: file.key })}
            >
              {CASES.view} →
            </SiteLink>
          ) : file.pledged ? (
            <p className={s.casePledged}>
              <span className={s.casePledgedAmount}>{file.pledged.amount}</span>
              <span className={s.casePledgedLabel}>{file.pledged.label}</span>
            </p>
          ) : null}
        </div>
        <Portrait person={file.right} side="right" />
      </div>
      <ol className={s.caseBeats}>
        {file.beats.map((beat, i) => (
          <li key={i} className={s.caseBeat}>
            <span className={s.caseBeatNum} aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>{beat}</span>
          </li>
        ))}
      </ol>
      <p className={s.caseCredit}>
        {CASES.photos} <PhotoCredit person={file.left} /> <PhotoCredit person={file.right} />
      </p>
    </div>
  );
}

/**
 * The case files (no letter). Five exhibits behind tabs: the first panel is server
 * markup, the rest are `hidden` until chosen. AboutEffects wires the tabs (click, arrow
 * keys) and turns them every ten seconds while the deck is on screen and the pointer
 * and focus are elsewhere; the active tab's underline fills over those ten seconds.
 */
function Cases() {
  return (
    <section id="cases" className={`${s.section} ${s.cases}`} aria-labelledby="cases-title">
      <div className={s.casesGlow} aria-hidden="true" />
      <div className={s.wrap}>
        <div className={`${s.head} ${s.headCenter}`}>
          <h2 id="cases-title" className={s.h2}>
            {CASES.title}
          </h2>
          <p className={s.casesSub}>{CASES.sub}</p>
        </div>
        <div className={s.caseDeck} data-cases="" data-paused="true">
          <div role="tablist" aria-label={CASES.tabsLabel} className={s.caseTabs}>
            {CASES.files.map((file, i) => (
              <button
                key={file.key}
                type="button"
                role="tab"
                id={`case-tab-${file.key}`}
                aria-controls={`case-panel-${file.key}`}
                aria-selected={i === 0}
                tabIndex={i === 0 ? 0 : -1}
                className={s.caseTab}
                data-case-tab={String(i)}
              >
                <span className={s.caseTabLetter} aria-hidden="true">
                  {file.letter}
                </span>
                {file.tab}
                <i className={s.caseTabBar} aria-hidden="true" />
              </button>
            ))}
          </div>
          {CASES.files.map((file, i) => (
            <CasePanel key={file.key} file={file} index={i} />
          ))}
        </div>
      </div>
    </section>
  );
}

function Gap() {
  return (
    <section id="gap" className={s.section} data-spine-section="" aria-labelledby="gap-title">
      <Watermark id="gap" />
      <div className={s.wrap}>
        <SectionHead id="gap" title={GAP.title} />
        <div className={s.gap} data-reveal="">
          <div className={s.gapHead} aria-hidden="true">
            <span>{GAP.today}</span>
            <span />
            <span>{GAP.here}</span>
          </div>
          <ul className={s.gapRows}>
            {GAP.rows.map((row, i) => (
              <li key={row.before} className={s.gapRow} style={{ "--i": String(i) } as Vars}>
                <span className={s.gapBefore}>
                  <span className={s.srOnly}>{GAP.today}: </span>
                  <s>{row.before}</s>
                </span>
                <span className={s.gapArrow} aria-hidden="true">
                  <BlinkerArrow size="sm" />
                </span>
                <span className={s.gapAfter}>
                  <span className={s.srOnly}>{GAP.here}: </span>
                  {row.after}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function How() {
  return (
    <section id="how" className={`${s.section} ${s.band}`} data-spine-section="" aria-labelledby="how-title">
      <Watermark id="how" />
      <div className={s.wrap}>
        <SectionHead id="how" title={HOW.title} />
        <ol className={s.steps} data-reveal="">
          {HOW.steps.map((step, i) => (
            <li key={step.key} className={s.step} style={{ "--i": String(i) } as Vars}>
              <span className={s.stepNode} aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className={s.stepName}>
                {step.name}
                <span className={s.stepWho}>{step.who}</span>
              </h3>
              <p className={s.stepBody}>{step.body}</p>
              {step.tags.length > 0 && (
                <p className={s.stepTags}>
                  {step.tags.map((tag) => (
                    <span key={tag.label} className={tag.kind === "live" ? s.tagLive : s.tagRolling}>
                      {tag.label}
                    </span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Mark({ kind, name, image }: { kind: "person" | "show"; name: string; image: string | null }) {
  return (
    <span className={kind === "person" ? s.markPerson : s.markShow}>
      <span className={s.markInner}>
        <span className={s.markInitials}>{initialsOf(name)}</span>
        {image && <Image className={s.markImg} src={image} alt="" width={96} height={96} />}
      </span>
    </span>
  );
}

/** The quote's meta line: the votes on a question or topic, or that a comment came with a vote. */
function quoteMeta(quote: LiveQuote): string {
  if (quote.kind === "comment") return NOW.leftWithVote;
  return quote.votes > 0 ? `${formatWhole(quote.votes)} ${quote.votes === 1 ? "vote" : "votes"}` : NOW.filedByFan;
}

/**
 * One live nomination. Every card has the same slots at the same heights, whatever its data:
 * marks, name (one line), "on Show" (two lines reserved), a hairline, the count, and the fan's
 * words (a question, a topic or a vote comment), so the cards line up and a card turning in its
 * slot never moves the page. Queued cards are `hidden` until AboutEffects turns them in.
 */
function LiveCard({ nomination, hidden }: { nomination: LiveNomination; hidden: boolean }) {
  const { quote } = nomination;
  return (
    <article className={s.liveCard} data-live-card="" hidden={hidden}>
      <div className={s.liveMarks} aria-hidden="true">
        <Mark kind="person" name={nomination.guest} image={nomination.guestImage} />
        <BlinkerArrow size="md" />
        <Mark kind="show" name={nomination.show} image={nomination.showImage} />
      </div>
      <h3 className={s.liveTitle}>
        <SiteLink
          href={nomination.href}
          className={s.liveLink}
          {...tracked("open_nomination", "about_now", { vote_count: nomination.votes, quote: quote.kind })}
        >
          <span className={s.liveGuest}>{nomination.guest}</span>{" "}
          <span className={s.liveShow}>
            <span className={s.liveOn}>on </span>
            {nomination.show}
          </span>
        </SiteLink>
      </h3>
      <p className={s.liveCount}>
        <span className={s.liveNum}>{formatWhole(nomination.votes)}</span>
        <span className={s.liveUnit}>{NOW.votes}</span>
        {nomination.votesThisWeek > 0 && (
          <span className={s.liveWeek}>
            +{formatWhole(nomination.votesThisWeek)} {NOW.thisWeek}
          </span>
        )}
      </p>
      <figure className={s.liveQuestion} data-quote={quote.kind}>
        <figcaption className={s.liveQuestionLabel}>{NOW.quote[quote.kind]}</figcaption>
        <blockquote className={s.liveQuestionText}>{quote.text}</blockquote>
        <span className={s.liveQuestionMeta}>{quoteMeta(quote)}</span>
      </figure>
      <span className={s.liveOpen} aria-hidden="true">
        {NOW.open} →
      </span>
    </article>
  );
}

async function Totals() {
  const data = await loadTotals();
  const totals = data
    ? [
        { key: "nominations", value: data.nominations, label: NOW.totals.nominations },
        { key: "votes", value: data.votes, label: NOW.totals.votes },
        { key: "speakers", value: data.speakers, label: NOW.totals.speakers },
        { key: "podcasts", value: data.podcasts, label: NOW.totals.podcasts },
      ].filter((t) => t.value > 0)
    : [];
  if (totals.length === 0) return null;
  return (
    <div className={s.totalsBlock} data-reveal="" {...skeletonTarget("about-totals")}>
      <dl className={s.totals}>
        {totals.map((t) => (
          <div key={t.key} className={s.total}>
            <dt className={s.totalLabel}>{t.label}</dt>
            <dd className={s.totalNum}>{formatWhole(t.value)}</dd>
          </div>
        ))}
      </dl>
      <p className={s.totalsNote}>
        <span className={s.liveDot} aria-hidden="true" />
        {NOW.totalsNote}
      </p>
    </div>
  );
}

function TotalsSkeleton() {
  return (
    <div className={s.totalsBlock} aria-hidden="true" {...skeletonId("about-totals")}>
      <div className={s.totals}>
        {[NOW.totals.nominations, NOW.totals.votes, NOW.totals.speakers, NOW.totals.podcasts].map((label) => (
          <div key={label} className={s.total}>
            <div className={s.totalLabel}>{label}</div>
            <div className={s.totalNum}>
              <TextBone text="00,000" />
            </div>
          </div>
        ))}
      </div>
      <p className={s.totalsNote}>
        <span className={s.liveDot} />
        {NOW.totalsNote}
      </p>
    </div>
  );
}

async function LiveList() {
  const live = await loadLive();
  if (live.length === 0) return <p className={s.empty}>{NOW.empty}</p>;
  return (
    <ul className={s.liveList} data-reveal="" data-live-rotate="" aria-label={NOW.listLabel} {...skeletonTarget("about-live")}>
      {dealSlots(live).map((cards, slot) => (
        <li key={cards[0].key} className={s.liveSlot} style={{ "--i": String(slot) } as Vars}>
          {cards.map((n, i) => (
            <LiveCard key={n.key} nomination={n} hidden={i !== 0} />
          ))}
        </li>
      ))}
    </ul>
  );
}

/** A card's slots at their heights, as bones: the marks, the name lines, the count and the quote. */
function LiveCardSkeleton() {
  return (
    <div className={s.liveCard}>
      <div className={s.liveMarks}>
        <span className={s.markPerson}>
          <span className={s.markInner} />
        </span>
        <BlinkerArrow size="md" />
        <span className={s.markShow}>
          <span className={s.markInner} />
        </span>
      </div>
      <div className={s.liveTitle}>
        <span className={s.liveGuest}>
          <TextBone text="A guest's name" />
        </span>{" "}
        <span className={s.liveShow}>
          <TextBone text="on a show with a long name" />
        </span>
      </div>
      <p className={s.liveCount}>
        <span className={s.liveNum}>
          <TextBone text="000" />
        </span>
        <span className={s.liveUnit}>{NOW.votes}</span>
      </p>
      <div className={s.liveQuestion}>
        <span className={s.liveQuestionLabel}>
          <TextBone text={NOW.quote.question} />
        </span>
        <span className={s.liveQuestionText}>
          <TextBone text="What a fan wrote, at about the length of a real one." />
        </span>
        <span className={s.liveQuestionMeta}>
          <TextBone text="00 votes" />
        </span>
      </div>
      <span className={s.liveOpen}>{NOW.open} →</span>
    </div>
  );
}

function LiveListSkeleton() {
  return (
    <div className={s.liveList} aria-hidden="true" {...skeletonId("about-live")}>
      {[0, 1, 2].map((slot) => (
        <div key={slot} className={s.liveSlot}>
          <LiveCardSkeleton />
        </div>
      ))}
    </div>
  );
}

function Now() {
  return (
    <section id="now" className={s.section} data-spine-section="" aria-labelledby="now-title">
      <Watermark id="now" />
      <div className={s.wrap}>
        <SectionHead id="now" title={NOW.title} />
        <Suspense fallback={<TotalsSkeleton />}>
          <Totals />
        </Suspense>
        <Suspense fallback={<LiveListSkeleton />}>
          <LiveList />
        </Suspense>
        <SiteLink href="/explore" className={s.textLink} {...tracked("explore", "about_now")}>
          {NOW.explore} →
        </SiteLink>
      </div>
    </section>
  );
}

function FounderLineText({ line }: { line: FounderLine }) {
  const at = line.link ? line.text.indexOf(line.link.phrase) : -1;
  if (!line.link || at < 0) return <>{line.text}</>;
  return (
    <>
      {line.text.slice(0, at)}
      <a
        href={line.link.href}
        className={s.founderLink}
        target="_blank"
        rel="noopener noreferrer"
        {...tracked("open_external", "about_team", { link: line.link.phrase })}
      >
        {line.link.phrase}
      </a>
      {line.text.slice(at + line.link.phrase.length)}
    </>
  );
}

function FounderCard({ founder, index }: { founder: Founder; index: number }) {
  return (
    <article className={s.founder} style={{ "--i": String(index) } as Vars}>
      <span className={s.founderRing}>
        <span className={s.founderSpacer}>
          {/* A committed static file: no image optimizer request. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a committed static file served as is (no optimizer request, see _lib/loaders.ts) */}
          <img className={s.founderImg} src={founder.photo} alt={founder.name} width={160} height={160} loading="lazy" decoding="async" />
        </span>
      </span>
      <h3 className={s.founderName}>{founder.name}</h3>
      <p className={s.founderRole}>{founder.role}</p>
      <ul className={s.founderLines}>
        {founder.lines.map((line) => (
          <li key={line.text}>
            <FounderLineText line={line} />
          </li>
        ))}
      </ul>
    </article>
  );
}

function Team() {
  const [left, right] = TEAM.founders;
  return (
    <section id="team" className={`${s.section} ${s.band}`} data-spine-section="" aria-labelledby="team-title">
      <Watermark id="team" />
      <div className={s.wrap}>
        <SectionHead id="team" title={TEAM.title} />
        <div className={s.founders} data-reveal="">
          <FounderCard founder={left} index={0} />
          <div className={s.thread} style={{ "--i": "1" } as Vars} aria-hidden="true">
            <span className={s.threadLine} />
            <span className={s.threadSpark} />
          </div>
          <FounderCard founder={right} index={2} />
        </div>
      </div>
    </section>
  );
}

/**
 * The closing section (ς). The mission is the heading, big and centred; each word
 * carries its index so the page effects can light the line word by word, dark to
 * light, as it scrolls up the screen (fully lit without JS or with reduced motion).
 */
function Values() {
  const words = VALUES.mission.text.split(" ");
  return (
    <section id="values" className={`${s.section} ${s.valuesSection}`} data-spine-section="" aria-labelledby="values-title">
      <Watermark id="values" />
      <div className={s.wrap}>
        <div className={`${s.head} ${s.headCenter}`}>
          <Sigil id="values" />
        </div>
        <div className={s.missionBlock}>
          <p className={s.missionLabel}>{VALUES.mission.label}</p>
          <h2
            id="values-title"
            className={s.missionStatement}
            data-scroll-light=""
            style={{ "--n": String(words.length) } as Vars}
          >
            {words.map((word, i) => (
              <Fragment key={`${word}-${i}`}>
                {i > 0 && " "}
                <span className={s.missionWord} style={{ "--i": String(i) } as Vars}>
                  {word}
                </span>
              </Fragment>
            ))}
          </h2>
        </div>
        <ul className={s.values} data-reveal="">
          {VALUES.values.map((value, i) => (
            <li key={value.name} className={s.value} style={{ "--i": String(i) } as Vars}>
              <span className={s.valueNum} aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className={s.valueName}>{value.name}</h3>
              <p className={s.valueBody}>{value.body}</p>
            </li>
          ))}
        </ul>
        <Charter />
      </div>
    </section>
  );
}

/**
 * The seal: the legal form on a ring that turns slowly around a fixed face.
 * Two SVGs so the turn is a transform on a box (composited), not on SVG
 * children. The ring carries its own gold sheen, so the light travels with
 * it. Decorative: the same words are in the charter's text.
 */
function Seal() {
  const { ring, greek, name, mark } = VALUES.charter.seal;
  return (
    <div className={s.seal} aria-hidden="true">
      <svg className={s.sealRing} viewBox="0 0 240 240" focusable="false">
        <defs>
          <path id="about-seal-path" d="M 24 120 A 96 96 0 1 1 216 120 A 96 96 0 1 1 24 120" />
          <linearGradient id="about-seal-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#947845" stopOpacity="0.35" />
            <stop offset="0.42" stopColor="#ffcc5f" />
            <stop offset="0.5" stopColor="#fff3d6" />
            <stop offset="0.58" stopColor="#ffcc5f" />
            <stop offset="1" stopColor="#947845" stopOpacity="0.3" />
          </linearGradient>
        </defs>
        <circle cx="120" cy="120" r="115" fill="none" stroke="url(#about-seal-sheen)" strokeWidth="1.5" />
        {/* 72 ticks, a coin's edge: 2πr / 72 = 7.505 per tick. */}
        <circle
          className={s.sealTicks}
          cx="120"
          cy="120"
          r="86"
          fill="none"
          strokeWidth="6"
          strokeDasharray="1.25 6.255"
        />
        <text className={s.sealText}>
          {/* Ends where it starts, so the turn has no seam: the circle is 2π × 96 ≈ 603 long. */}
          <textPath href="#about-seal-path" textLength="602" lengthAdjust="spacing">
            {`${ring.toUpperCase()} · `}
            <tspan className={s.sealGreek}>{greek}</tspan>
            {" · "}
          </textPath>
        </text>
      </svg>
      <svg className={s.sealFace} viewBox="0 0 240 240" focusable="false">
        <defs>
          <linearGradient id="about-seal-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#947845" />
            <stop offset="0.5" stopColor="#ffcc5f" />
            <stop offset="1" stopColor="#e0c995" />
          </linearGradient>
          <radialGradient id="about-seal-disc" cx="0.36" cy="0.3" r="0.85">
            <stop offset="0" stopColor="#2b2046" />
            <stop offset="1" stopColor="#120e1f" />
          </radialGradient>
        </defs>
        <circle cx="120" cy="120" r="74" fill="url(#about-seal-disc)" stroke="url(#about-seal-gold)" strokeOpacity="0.7" />
        <circle cx="120" cy="120" r="68" fill="none" stroke="#ffffff" strokeOpacity="0.07" />
        <text className={s.sealName} x="120" y="101" textAnchor="middle">
          {name}
        </text>
        <line x1="107" x2="133" y1="111" y2="111" stroke="url(#about-seal-gold)" />
        <text className={s.sealMark} x="121" y="152" textAnchor="middle" fill="url(#about-seal-gold)">
          {mark}
        </text>
      </svg>
    </div>
  );
}

/**
 * The page's last word: the company's legal form and the public benefit it
 * answers to, framed like the document it is, with the three parts of the
 * benefit underneath.
 */
function Charter() {
  const { charter } = VALUES;
  return (
    <div className={s.charter} data-reveal="">
      <div className={s.charterHead} style={{ "--i": "0" } as Vars}>
        <Seal />
        <div>
          <h3 className={s.charterTitle}>
            <span className={s.charterLead}>{charter.title.lead}</span>{" "}
            <span className={s.charterAccent}>{charter.title.accent}</span>,{" "}
            <span className={s.charterTail}>{charter.title.tail}</span>
          </h3>
          <p className={s.charterBody}>{charter.body}</p>
        </div>
      </div>
      <ul className={s.benefits} style={{ "--i": "1" } as Vars}>
        {charter.benefits.map((benefit) => (
          <li key={benefit.name} className={s.benefit}>
            <h4 className={s.benefitName}>{benefit.name}</h4>
            <p className={s.benefitBody}>{benefit.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Where this goes (no letter): the discourse market, after the charter. The copy is
 * server markup; the stage beside it holds the vision page's orb field (loaded as it
 * nears the viewport) and the five roles, one caption showing at a time.
 */
function Market() {
  return (
    <section id="market" className={`${s.section} ${s.market}`} aria-labelledby="market-title">
      <div className={`${s.wrap} ${s.marketGrid}`}>
        <div className={s.marketCopy} data-reveal="">
          <Eyebrow>{MARKET.eyebrow}</Eyebrow>
          <h2 id="market-title" className={s.marketTitle} style={{ "--i": "1" } as Vars}>
            {MARKET.title.lead} <span className={s.marketAccent}>{MARKET.title.accent}</span>
          </h2>
          <p className={s.marketBody} style={{ "--i": "2" } as Vars}>
            {MARKET.body}
          </p>
          <ol className={s.ladder} style={{ "--i": "3" } as Vars}>
            {MARKET.ladder.map((rung) => (
              <li key={rung.when} className={s.rung}>
                <span className={s.rungWhen}>{rung.when}</span>
                <span className={s.rungWhat}>{rung.what}</span>
              </li>
            ))}
          </ol>
        </div>
        <LazyMarketStage roles={MARKET.roles} fieldLabel={MARKET.fieldLabel} rolesLabel={MARKET.rolesLabel} hitHint={MARKET.hitHint}>
          <MarketStageView roles={MARKET.roles} fieldLabel={MARKET.fieldLabel} rolesLabel={MARKET.rolesLabel} />
        </LazyMarketStage>
      </div>
    </section>
  );
}

export function AboutPage() {
  return (
    // `dark` on the root: the shared BlinkerArrow and the site footer read their dark colours
    // from a `.dark` ancestor, so both are dark from the first byte.
    <div className={`dark ${s.page}`} data-about-page="">
      <PersonaNav signedIn={<Header />} />
      <Spine />
      <main>
        <Hero />
        <Name />
        <Lineage />
        <Cases />
        <Gap />
        <How />
        <Now />
        <Team />
        <Values />
        <Market />
      </main>
      <SiteFooter />
    </div>
  );
}
