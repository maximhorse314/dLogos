import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Crown, Sprout, Zap } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { useAuthState } from "@/hooks/useAuthState";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { Toaster } from "@/components/ui/toaster";
import { SiteFooter } from "@/components/footer/SiteFooter";
import s from "@/components/explore-delphi/explore.module.css";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import { DelphiNavChrome } from "@/components/explore-delphi/DelphiNavChrome";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import p from "@/app/_shared/styles/podcasters.module.css";
import { PodcastSearchField } from "./PodcastSearchField";
import { ClaimModal } from "./ClaimModal";
import {
  CAMPAIGN_STATS,
  ENGAGEMENT_FIGURE,
  FEATURE_CARDS,
  FEED_ITEMS,
  FEED_SOURCES,
  GROWTH_METRICS,
  GUEST_FIGURE,
  HERO_STATS,
  SIGNAL_FIGURE,
  STAGES,
  STEPS,
  TEAM_MEMBER,
  type PodcasterStep,
  type StageCard,
} from "./data";

const HERO_SEARCH_ID = "hero-podcast-search";

/** Pointy-top hexagon, r=9 — the fan mark's silhouette, as on the landing. */
const HEX = "0,-9 7.8,-4.5 7.8,4.5 0,9 -7.8,4.5 -7.8,-4.5";

/* Fan faces are local assets; the figures are illustrative by design, so they
   never borrow a real supporter's photo (the fabricated-metric rule). */
const FAN_FACES = ["/faces/fans_1.png", "/faces/fans_2.png", "/faces/fans_3.png", "/faces/fans_4.png", "/faces/fans_5.png"];

/**
 * Each step's glyph is drawn from the marks the rest of the page already
 * speaks: gold circle = person, violet plate = show, hex = fan. The row
 * doubles as a legend for the figures further down.
 */
function StepGlyph({ kind }: { kind: PodcasterStep["glyph"] }) {
  if (kind === "share") {
    return (
      <span className={p.stepGlyph} aria-hidden="true">
        <span className={p.glyphShow} />
        <BlinkerArrow size="sm" tone="gold" />
        <svg width="58" height="26" viewBox="0 0 58 26" fill="none">
          <g transform="translate(10 13)">
            <polygon className={p.glyphHex} points={HEX} />
          </g>
          <g transform="translate(30 13)">
            <polygon className={p.glyphHex} points={HEX} />
          </g>
          <g transform="translate(50 13)">
            <polygon className={p.glyphHex} points={HEX} />
          </g>
        </svg>
      </span>
    );
  }
  if (kind === "climb") {
    return (
      <span className={p.stepGlyph} aria-hidden="true">
        <svg width="74" height="34" viewBox="0 0 74 34" fill="none">
          <g transform="translate(11 25)">
            <polygon className={p.glyphHex} points={HEX} />
          </g>
          <g transform="translate(36 17)">
            <polygon className={p.glyphHex} points={HEX} />
          </g>
          <g transform="translate(61 9)">
            <polygon className={`${p.glyphHex} ${p.glyphHexLast}`} points={HEX} />
          </g>
        </svg>
      </span>
    );
  }
  return (
    <span className={p.stepGlyph} aria-hidden="true">
      <span className={p.glyphPerson} />
      <BlinkerArrow size="sm" tone="gold" />
      <span className={p.glyphShow} />
    </span>
  );
}

function StageGlyph({ kind }: { kind: StageCard["glyph"] }) {
  const Icon = kind === "plant" ? Sprout : kind === "lightning" ? Zap : Crown;
  return (
    <span className={p.stageGlyph} aria-hidden="true">
      <Icon size={18} strokeWidth={1.8} />
    </span>
  );
}

/** The four illustrative figures. Content lives in data.ts. */
function FeatureFigure({ kind }: { kind: string }) {
  if (kind === "growth") {
    return (
      <div className={p.featureFig}>
        <div className={p.figRow}>
          <div className={p.figMetrics}>
            {GROWTH_METRICS.map((m) => (
              <div key={m.label}>
                <div className={p.figN}>{m.value}</div>
                <div className={p.figL}>{m.label}</div>
              </div>
            ))}
          </div>
          <div className={p.figFaces} aria-hidden="true">
            {FAN_FACES.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element -- local asset, fixed 30px
              <img key={src} className={p.figFace} src={src} alt="" loading="lazy" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (kind === "guest") {
    return (
      <div className={p.featureFig}>
        <div className={p.figPair}>
          <span className={p.figPairMark}>
            <PersonMark name={GUEST_FIGURE.speaker} image={GUEST_FIGURE.speakerImage} />
          </span>
          <BlinkerArrow size="sm" tone="gold" />
          <span className={p.figPairMark}>
            <ShowMark name={GUEST_FIGURE.show} image={GUEST_FIGURE.showImage} />
          </span>
        </div>
        <p className={p.figCaption}>
          <span className={p.figCaptionN}>{GUEST_FIGURE.votes}</span> votes and{" "}
          <span className={p.figCaptionN}>{GUEST_FIGURE.questions}</span> questions, before the
          episode exists
        </p>
      </div>
    );
  }

  if (kind === "feed") {
    return (
      <div className={p.featureFig}>
        <div className={p.figSources} aria-hidden="true">
          {FEED_SOURCES.map((name) => (
            <span key={name} className={p.figSource}>
              {name}
            </span>
          ))}
        </div>
        <div className={p.figFeed}>
          {FEED_ITEMS.map((item) => (
            <div key={item.id} className={p.figFeedRow}>
              <span className={p.figFeedText}>{item.text}</span>
              <span className={p.figFeedN}>{item.count}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={p.featureFig}>
      <div className={p.figOrbit}>
        <span className={p.figOrbitMark}>
          <PersonMark name={ENGAGEMENT_FIGURE.speaker} image={ENGAGEMENT_FIGURE.speakerImage} />
        </span>
        <div className={p.figStack}>
          {ENGAGEMENT_FIGURE.metrics.map((m) => (
            <div key={m.key} className={p.figStat}>
              <span className={p.figStatN}>{m.value}</span>
              {m.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * /podcasters in the delphi register (d11). Marketing surface: every figure
 * and headline number here is illustrative and deliberately not read from the
 * database (Ankit's ruling, 2026-08-10) — see data.ts. The one live thing on
 * the page is the show search, which opens the claim flow.
 */
export function PodcastersView() {
  const { userInfo, userSignedIn, isLoaded } = useAuthState();
  const [selected, setSelected] = useState<Podcast | null>(null);
  const [ctaSearchOpen, setCtaSearchOpen] = useState(false);
  const ctaSearchRef = useRef<HTMLDivElement>(null);
  const trackedRef = useRef(false);

  useEffect(() => {
    if (trackedRef.current || !isLoaded) return;
    captureEvent(ANALYTICS_EVENTS.podcasters.pageView, {
      source: "podcasters_page",
      user_signed_in: userSignedIn,
      user_id: userInfo?.id || null,
    });
    trackedRef.current = true;
  }, [isLoaded, userSignedIn, userInfo?.id]);

  const onSelect = useCallback((pod: Podcast) => {
    setSelected(pod);
    captureEvent(ANALYTICS_EVENTS.podcasters.podcastSelected, {
      podcast_name: pod.name,
      podcast_slug: pod.slug,
    });
  }, []);

  const focusHeroSearch = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(HERO_SEARCH_ID);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    // The scroll is smooth, so focusing immediately would yank it back. A
    // timer rather than a scroll listener: scrollend is not universal yet.
    window.setTimeout(() => el.querySelector("input")?.focus(), 500);
  }, []);

  const openCtaSearch = useCallback(() => {
    setCtaSearchOpen(true);
    window.setTimeout(() => ctaSearchRef.current?.querySelector("input")?.focus(), 120);
  }, []);

  return (
    <div className={s.root}>
      {/* This page is listed in `isLandingPageNoAuth` in pages/_app.tsx, so it
          renders WITHOUT AppLayout — it owns its own chrome, exactly as it did
          through LandingLayout before. Hence the nav, the footer and the
          Toaster all mount here rather than being inherited.
          (The Toaster is load-bearing, not decoration: the claim modal's
          invalid-email and failure paths call `toast()`, and outside AppLayout
          nothing was rendering them — those errors were silent.) */}
      <DelphiNavChrome />
      <Toaster />

      {/* ── Hero ── */}
      <section className={s.hero}>
        <ArcPattern className={s.heroArcs} size={430} />
        <div className={`${s.container} ${s.heroInner}`}>
          <h1 className={s.heroTitle}>
            Your fans want to make your show
            <span className={s.heroTail}>the one people talk about.</span>
          </h1>
          <p className={p.heroSub}>
            dLogos captures scattered audience demand, guest votes, topic suggestions and
            questions, and turns it into reach before you hit record.
          </p>

          <div className={p.heroSearchRow}>
            <PodcastSearchField id={HERO_SEARCH_ID} onSelect={onSelect} />
            <p className={p.heroAside}>
              or{" "}
              <Link href="/podcasts" className={p.heroAsideLink}>
                see live examples
              </Link>
            </p>
          </div>

          <div className={p.heroProof}>
            <div className={s.heroStats}>
              {HERO_STATS.map((stat) => (
                <div key={stat.label}>
                  <div className={s.statN}>{stat.value}</div>
                  <div className={s.statL}>{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className={s.container}>
        {/* ── Pull statement ── */}
        <section className={p.pull}>
          <h2 className={p.pullTitle}>You did not start a podcast to chase engagement.</h2>
          <p className={p.pullBody}>
            You started it because conversations matter. dLogos lets your fans do the growth work,
            so you can focus on content.
          </p>
        </section>

        {/* ── How it works ── */}
        <section className={p.blockGap}>
          <div className={p.centreHead}>
            <h2 className={p.centreTitle}>How it works</h2>
          </div>
          <div className={p.steps}>
            {STEPS.map((step) => (
              <article key={step.number} className={p.step}>
                <div className={p.stepNum}>{step.number}</div>
                <StepGlyph kind={step.glyph} />
                <h3 className={p.stepTitle}>{step.title}</h3>
                <p className={p.stepBody}>{step.body}</p>
              </article>
            ))}
          </div>
          <div className={p.stepsCta}>
            <a href={`#${HERO_SEARCH_ID}`} className={s.btnPrimary} onClick={focusHeroSearch}>
              Claim your podcast
            </a>
          </div>
        </section>

        {/* ── Feature cards ── */}
        <section className={p.blockGap}>
          <div className={p.centreHead}>
            <h2 className={p.centreTitle}>Everything your analytics cannot tell you</h2>
            <p className={p.centreSub}>dLogos shows you what your audience wants next.</p>
          </div>
          <div className={p.featureGrid}>
            {FEATURE_CARDS.map((card) => (
              <article key={card.id} className={p.feature}>
                <h3 className={p.featureTitle}>{card.title}</h3>
                <p className={p.featureBody}>{card.body}</p>
                <FeatureFigure kind={card.figure} />
              </article>
            ))}
          </div>
        </section>

        {/* ── From noise to signal ── */}
        <section className={p.blockGap}>
          <div className={p.centreHead}>
            <h2 className={p.centreTitle}>From noise to signal</h2>
            <p className={p.centreSub}>Fan energy, organized.</p>
          </div>
          <div className={p.signal}>
            <div className={p.signalPair}>
              <span className={p.signalMark}>
                <PersonMark name={SIGNAL_FIGURE.speaker} image={SIGNAL_FIGURE.speakerImage} />
              </span>
              <BlinkerArrow tone="gold" />
              <span className={p.signalMark}>
                <ShowMark name={SIGNAL_FIGURE.show} image={SIGNAL_FIGURE.showImage} />
              </span>
            </div>
            <div className={p.signalNames}>
              <span className={p.signalName}>{SIGNAL_FIGURE.speaker}</span>
              <span aria-hidden="true" style={{ width: 22 }} />
              <span className={p.signalName}>{SIGNAL_FIGURE.show}</span>
            </div>
            <div className={p.signalFans}>
              <span className={p.signalFanRow} aria-hidden="true">
                {FAN_FACES.slice(0, 4).map((src) => (
                  // eslint-disable-next-line @next/next/no-img-element -- local asset, fixed 30px
                  <img key={src} className={p.figFace} src={src} alt="" loading="lazy" />
                ))}
              </span>
              <span className={p.signalFanText}>
                <span className={p.signalFanN}>{SIGNAL_FIGURE.votes}</span> votes and{" "}
                <span className={p.signalFanN}>{SIGNAL_FIGURE.questions}</span> questions, in one
                place
              </span>
            </div>
          </div>
        </section>

        {/* ── Campaign stats ── */}
        <section className={p.blockGap}>
          <div className={p.statGrid}>
            {CAMPAIGN_STATS.map((stat) => (
              <div key={stat.label} className={p.statCard}>
                <div className={p.statCardN}>{stat.value}</div>
                <div className={p.statCardL}>{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Built for your stage ── */}
        <section className={p.blockGap}>
          <div className={p.centreHead}>
            <h2 className={p.centreTitle}>Built for your stage</h2>
          </div>
          <div className={p.stageGrid}>
            {STAGES.map((stage) => (
              <article key={stage.title} className={p.stage}>
                <div className={p.stageHead}>
                  <StageGlyph kind={stage.glyph} />
                  <div>
                    <h3 className={p.stageTitle}>{stage.title}</h3>
                    <div className={p.stageCaption}>{stage.caption}</div>
                  </div>
                </div>
                <p className={p.stageSub}>{stage.subtitle}</p>
                <ul className={p.stageList}>
                  {stage.items.map((item) => (
                    <li key={item} className={p.stageItem}>
                      <Check className={p.stageTick} size={15} strokeWidth={2.4} aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* ── Closing band ── */}
        <section className={p.cta}>
          <ArcPattern className={p.ctaArcs} size={520} />
          <div className={p.ctaInner}>
            <h2 className={p.ctaTitle}>
              Your fans are already telling you what they want to hear.
            </h2>
            <p className={p.ctaBody}>
              A 15-minute call and we will show you the guests, topics and questions your audience
              is already organizing around. Or claim your page and see the demand for yourself.
            </p>
            <div className={p.ctaBtns}>
              <a
                href={TEAM_MEMBER.calUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={s.btnPrimary}
                onClick={() => captureEvent(ANALYTICS_EVENTS.podcasters.bookDemo, { surface: "closing_band" })}
              >
                Book a demo
              </a>
              <button type="button" className={p.ctaGhost} onClick={openCtaSearch}>
                Claim your page
                <span className={p.ctaGhostSub}>
                  See who fans want and what they are asking for
                </span>
              </button>
            </div>
            <div
              ref={ctaSearchRef}
              className={`${p.ctaSearchSlot} ${ctaSearchOpen ? p.ctaSearchShown : p.ctaSearchHidden}`}
              aria-hidden={!ctaSearchOpen}
            >
              <PodcastSearchField onSelect={onSelect} />
            </div>
            {!ctaSearchOpen && <p className={p.ctaFoot}>Free to start. No commitment.</p>}
          </div>
        </section>
      </div>

      <div className={s.footerWrap}>
        <SiteFooter />
      </div>

      {selected && <ClaimModal podcast={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

export default PodcastersView;
