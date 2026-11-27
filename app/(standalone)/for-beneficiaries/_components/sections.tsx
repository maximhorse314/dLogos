import { Suspense } from "react";
import { Plus } from "lucide-react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { SiteFooter } from "@/app/_shared/sections/siteFooter/SiteFooter";
import { PersonaNav } from "../../_components/PersonaNav";
import { TEAM_MEMBER } from "@/lib/podcasters/data";
import { CONTACT_EMAIL, COPY, FACTS, FAQ, LIFECYCLE, PILLARS, STEPS, VOICE_WAYS, type Status } from "../_lib/content";
import { loadConversations, loadFans, loadTotals } from "../_lib/loaders";
import { formatWhole } from "../../_audience/format";
import { TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { spriteUrl } from "../../_audience/fieldKit";
import { LazyCampaignSim, LazyGatherPanel, LazyHeroField } from "./islands/lazy";
import { GatherView } from "./GatherView";
import { CampaignView, FIRST_CAMPAIGN } from "./CampaignView";
import s from "./beneficiaries.module.css";

/**
 * /for-beneficiaries as server markup, frame first. Every string lives in `_lib/content.ts`; the
 * frame is static and the three pieces built from data (the hero's orbit, the "live" chip, the
 * closing fan row) each read their own deploy-tier loader inside their own `<Suspense>`, whose
 * fallback is the piece's own box. The islands are the hero canvas, the scattered asks and the
 * campaign panel. Crawlers read the whole page.
 */

const CAL_URL = TEAM_MEMBER.calUrl;
const CAMPAIGN_SECTION_ID = "campaign";

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** A Cal link. `data-book-call` is how BeneficiariesPageEffects tracks the opening, by surface. */
function CallLink({ surface, className, children }: { surface: string; className: string; children: React.ReactNode }) {
  return (
    <a href={CAL_URL} target="_blank" rel="noopener noreferrer" className={className} data-book-call={surface}>
      {children}
    </a>
  );
}

function StatusTag({ status }: { status: Status }) {
  return (
    <span className={s.status} data-status={status}>
      {status}
    </span>
  );
}

function Header() {
  const copy = COPY.header;
  return (
    <header className={s.header}>
      <div className={`${s.wrap} ${s.headerInner}`}>
        <SiteLink href="/" className={s.wordmark}>
          dLogos
        </SiteLink>
        <nav className={s.nav} aria-label="Main">
          <SiteLink href="/vision" className={s.navLink}>
            {copy.vision}
          </SiteLink>
          <SiteLink href="/for-hosts" className={s.navLink}>
            {copy.shows}
          </SiteLink>
          <SiteLink href="/explore" className={s.navLink}>
            {copy.explore}
          </SiteLink>
          <CallLink surface="header" className={s.navLink}>
            {copy.call}
          </CallLink>
          <CallLink surface="header_mobile" className={s.navCall}>
            {copy.call}
          </CallLink>
        </nav>
      </div>
    </header>
  );
}

async function HeroCanvas() {
  const [conversations, fans] = await Promise.all([loadConversations(), loadFans()]);
  return <LazyHeroField conversations={conversations} fans={fans} />;
}

function Hero() {
  const copy = COPY.hero;
  return (
    <section className={s.hero} aria-labelledby="hero-title">
      {/* The canvas before its first frame: the same box, over the hero and out of the flow. */}
      <Suspense fallback={<canvas className={s.heroCanvas} aria-hidden="true" />}>
        <HeroCanvas />
      </Suspense>
      <div className={s.heroVignette} aria-hidden="true" />
      <div className={s.heroShade} aria-hidden="true" />
      <div className={s.heroInner}>
        <div className={s.wrap}>
          <div className={s.heroCopy} data-hero-copy="">
            <p className={s.heroEyebrow}>{COPY.eyebrow}</p>
            {/* Always two lines, so the orbit keeps its room beside the copy. The space before
                the break keeps the sentence whole for crawlers and readers. */}
            <h1 id="hero-title" className={s.heroTitle}>
              {copy.titleLead} <br />
              {copy.titleTail}
            </h1>
            <p className={s.heroLede}>{copy.lede}</p>
            <div className={s.ctaRow}>
              <CallLink surface="hero" className={`${s.btn} ${s.btnPrimary}`}>
                {copy.primary}
              </CallLink>
              <a href={`#${CAMPAIGN_SECTION_ID}`} className={`${s.btn} ${s.btnGhost}`} data-jump="">
                {copy.secondary}
              </a>
            </div>
            <p className={s.heroNote}>{copy.note}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Problem() {
  const copy = COPY.problem;
  return (
    <section className={s.band} aria-labelledby="problem-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.problemCopy}>
          <h2 id="problem-title" className={s.h2} style={{ maxWidth: "14ch" }}>
            {copy.title}
          </h2>
          <p className={s.lede}>{copy.lede}</p>
          <div className={s.facts}>
            {FACTS.map((fact) => (
              <div key={fact.figure} className={s.fact}>
                <span className={s.factFigure}>{fact.figure}</span>
                <span className={s.factLabel}>
                  {fact.label}{" "}
                  <a className={s.factSource} href={fact.source.url} target="_blank" rel="noopener noreferrer">
                    {fact.source.name} ↗
                  </a>
                </span>
              </div>
            ))}
          </div>
        </div>
        <LazyGatherPanel>
          <GatherView gathered={false} />
        </LazyGatherPanel>
      </div>
    </section>
  );
}

function Gains() {
  const copy = COPY.gains;
  return (
    <section className={s.section} aria-labelledby="gains-title">
      <div className={s.wrap}>
        <div className={s.sectionHead}>
          <h2 id="gains-title" className={s.h2} style={{ maxWidth: "15ch" }}>
            {copy.title}
          </h2>
          <p className={s.lede}>{copy.lede}</p>
        </div>
        <div className={`${s.hairGrid} ${s.pillars}`}>
          {PILLARS.map((pillar) => (
            <div key={pillar.n} className={s.pillar}>
              {pillar.pilot && <span className={s.ribbon}>{copy.pilot}</span>}
              <span className={s.pillarN}>{pillar.n}</span>
              <h3 className={s.pillarTitle}>{pillar.title}</h3>
              <p className={s.pillarBody}>{pillar.body}</p>
              <div className={s.pillarGain}>
                <span className={s.pillarGainLabel}>{copy.gainLabel}</span>
                <span className={s.pillarGainText}>{pillar.gain}</span>
              </div>
            </div>
          ))}
        </div>
        <p className={s.footnote}>{copy.footnote}</p>
      </div>
    </section>
  );
}

async function LiveChip() {
  const totals = await loadTotals();
  if (!totals) return null;
  return (
    <span className={s.liveChip} {...skeletonTarget("beneficiaries-live")}>
      {COPY.how.live(formatWhole(totals.nominations), formatWhole(totals.votes))}
    </span>
  );
}

function HowItWorks() {
  const copy = COPY.how;
  return (
    <section className={s.band} aria-labelledby="how-title">
      <div className={s.wrap}>
        <div className={s.howHead}>
          <h2 id="how-title" className={s.h2}>
            {copy.title}
          </h2>
          <p className={s.lede}>{copy.lede}</p>
          <Suspense
            fallback={
              <span className={s.liveChip} aria-hidden="true" {...skeletonId("beneficiaries-live")}>
                <TextBone text={copy.live("0,000", "00,000")} />
              </span>
            }
          >
            <LiveChip />
          </Suspense>
        </div>
        <ol className={`${s.hairGrid} ${s.steps}`}>
          {STEPS.map((step) => (
            <li key={step.n} className={s.step} data-tone={step.tone}>
              <div className={s.stepTop}>
                <span className={s.stepLegend}>{step.legend}</span>
                <StatusTag status={step.status} />
              </div>
              <span className={s.stepN} aria-hidden="true">
                {step.n}
              </span>
              <h3 className={s.stepTitle}>{step.title}</h3>
              <p className={s.stepBody}>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Campaign() {
  const copy = COPY.campaign;
  const cta = (
    <CallLink surface="campaign" className={`${s.btn} ${s.btnPrimary} ${s.simCta}`}>
      {copy.cta}
    </CallLink>
  );
  return (
    <section id={CAMPAIGN_SECTION_ID} className={s.section} aria-labelledby="campaign-title">
      <div className={s.wrap}>
        <div className={s.sectionHead}>
          <div className={s.copy}>
            <p className={`${s.eyebrow} ${s.eyebrowBlue}`}>{copy.eyebrow}</p>
            <h2 id="campaign-title" className={s.h2} style={{ maxWidth: "14ch" }}>
              {copy.title}
            </h2>
          </div>
          <p className={s.lede}>{copy.lede}</p>
        </div>
        <LazyCampaignSim cta={cta}>
          <CampaignView state={FIRST_CAMPAIGN} cta={cta} />
        </LazyCampaignSim>
      </div>
    </section>
  );
}

function Voices() {
  const copy = COPY.voices;
  return (
    <section className={s.band} aria-labelledby="voices-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.copy}>
          <p className={`${s.eyebrow} ${s.eyebrowGold}`}>{copy.eyebrow}</p>
          <h2 id="voices-title" className={s.h2} style={{ maxWidth: "13ch" }}>
            {copy.title}
          </h2>
          <p className={s.lede} style={{ maxWidth: "46ch" }}>
            {copy.lede}
          </p>
        </div>
        <ol className={`${s.panel} ${s.ways}`}>
          {VOICE_WAYS.map((way) => (
            <li key={way.n} className={s.way}>
              <span className={s.wayN}>{way.n}</span>
              <span className={s.wayText}>
                <span className={s.wayTitle}>{way.title}</span>
                <span className={s.wayBody}>{way.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Pledge() {
  const copy = COPY.pledge;
  return (
    <section className={s.section} aria-labelledby="pledge-title">
      <div className={s.wrap}>
        <div className={s.sectionHead}>
          <h2 id="pledge-title" className={s.h2} style={{ maxWidth: "18ch" }}>
            {copy.title}
          </h2>
          <p className={s.lede}>{copy.lede}</p>
        </div>

        <div className={s.lifecycle}>
          <span className={s.window} aria-hidden="true">
            <span className={s.windowLabel}>{copy.window}</span>
          </span>
          <ol className={`${s.hairGrid} ${s.stages}`}>
            {LIFECYCLE.map((stage) => (
              <li key={stage.n} className={s.stage} data-status={stage.status}>
                <div className={s.stageTop}>
                  <span className={s.stageN} aria-hidden="true">
                    {stage.n}
                  </span>
                  <StatusTag status={stage.status} />
                </div>
                <h3 className={s.stageTitle}>{stage.title}</h3>
                <p className={s.stageBody}>{stage.body}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className={s.outcome}>
          <span className={s.outcomeLead}>{copy.eitherWay}</span>
          <span className={s.outcomeCase}>
            <span className={s.outcomeLabel} data-tone="blue">
              {copy.ifPublished}
            </span>
            <span className={s.outcomeBody}>{copy.ifPublishedBody}</span>
          </span>
          <span className={s.outcomeCase}>
            <span className={s.outcomeLabel}>{copy.ifNot}</span>
            <span className={s.outcomeBody}>{copy.ifNotBody}</span>
          </span>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className={s.band} aria-labelledby="faq-title">
      <div className={`${s.wrapNarrow} ${s.faqInner}`}>
        <h2 id="faq-title" className={s.h2}>
          {COPY.faq.title}
        </h2>
        <div className={s.faqList}>
          {FAQ.map((item) => (
            <details key={item.q} className={s.faqItem}>
              <summary className={s.faqQ}>
                <span>{item.q}</span>
                <span className={s.faqIcon} aria-hidden="true">
                  <Plus size={16} strokeWidth={1.75} />
                </span>
              </summary>
              <p className={s.faqA}>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The hero canvas's fans, at the canvas's own optimizer URLs (`spriteUrl`), so the browser
 *  already holds them: no new image-optimizer request. */
async function FanRow() {
  const fans = await loadFans();
  if (fans.length === 0) return null;
  return (
    <div className={s.fanRow} {...skeletonTarget("beneficiaries-fans")}>
      <span className={s.hexStack} aria-hidden="true">
        {fans.map((fan, i) => (
          <span key={fan.image} className={s.hex} style={{ "--delay": `${i * 45}ms` } as Vars}>
            <span className={s.hexInner}>
              {/* eslint-disable-next-line @next/next/no-img-element -- reuses the hero canvas's optimizer URLs */}
              <img className={s.hexImg} src={spriteUrl(fan.image)} alt="" width={40} height={44} loading="lazy" decoding="async" />
            </span>
          </span>
        ))}
      </span>
      <span className={s.fanCaption}>{COPY.close.fans}</span>
    </div>
  );
}

/** The fan row's box: ten hexagons over the caption. */
function FanRowSkeleton() {
  return (
    <div className={s.fanRow} aria-hidden="true" {...skeletonId("beneficiaries-fans")}>
      <span className={s.hexStack}>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={s.hex}>
            <span className={s.hexInner} />
          </span>
        ))}
      </span>
      <span className={s.fanCaption}>
        <TextBone text={COPY.close.fans} />
      </span>
    </div>
  );
}

function Close() {
  const copy = COPY.close;
  return (
    <section className={s.close} aria-labelledby="close-title">
      <div className={`${s.wrap} ${s.closeInner}`}>
        <h2 id="close-title" className={s.h2}>
          {copy.title}
        </h2>
        <p className={s.lede}>{copy.lede}</p>
        <div className={s.ctaRow}>
          <CallLink surface="close" className={`${s.btn} ${s.btnPrimary}`}>
            {copy.primary}
          </CallLink>
          <SiteLink href="/explore" className={`${s.btn} ${s.btnGhost}`}>
            {copy.secondary}
          </SiteLink>
        </div>
        <p className={s.closeEmail}>
          {copy.emailLead}{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={s.closeEmailLink} data-email="close">
            {CONTACT_EMAIL}
          </a>
        </p>
        <Suspense fallback={<FanRowSkeleton />}>
          <FanRow />
        </Suspense>
      </div>
    </section>
  );
}

export function BeneficiariesPage() {
  return (
    // `dark` on the root: the shared BlinkerArrow and the site footer read their dark colours
    // from a `.dark` ancestor, so both are dark from the first byte.
    <div className={`dark ${s.page}`} data-beneficiaries-page="">
      <PersonaNav signedIn={<Header />} />
      <main>
        <Hero />
        <Problem />
        <Gains />
        <HowItWorks />
        <Campaign />
        <Voices />
        <Pledge />
        <Faq />
        <Close />
      </main>
      <SiteFooter />
    </div>
  );
}
