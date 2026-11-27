import { Suspense } from "react";
import Image from "next/image";
import { ArrowUpRight, Plus } from "lucide-react";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SiteFooter } from "@/app/_shared/sections/siteFooter/SiteFooter";
import { PersonaNav } from "../../_components/PersonaNav";
import { TEAM_MEMBER } from "@/lib/podcasters/data";
import { FACTS, FAQ, GUEST_EXAMPLE, PILLARS, SPONSOR_EXAMPLE, STAGES, START_STEPS, type StartStep } from "../_lib/content";
import { barsToday, barsWithDlogos, formatWhole, wallTiles, type AttentionBar } from "../_lib/visuals";
import type { FanRequest } from "../_lib/types";
import { TRIES, WALL, loadAsks, loadDirectoryTotal, loadFans, loadGuests, loadRequests } from "../_lib/loaders";
import { LazyCloseField, LazyHeroField } from "./islands/lazy";
import { ShowFinder } from "./islands/ShowFinder";
import { FIND_SECTION_ID } from "./islands/ids";
import s from "./shows.module.css";

/**
 * /for-hosts as server markup, frame first. Copy lives in `_lib/content.ts`; every piece built
 * from data (the two canvases, the directory count under the search, "Top requests", the first
 * step's live link) reads its own deploy-tier loader inside its own `<Suspense>`, whose fallback
 * is the piece's own box. The islands are the two canvases and the show search. Crawlers read the
 * whole page.
 */

const CAL_URL = TEAM_MEMBER.calUrl;

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** A Cal link. `data-book-call` is how ShowsPageEffects tracks the opening, by surface. */
function CallLink({ surface, className, children }: { surface: string; className: string; children: React.ReactNode }) {
  return (
    <a href={CAL_URL} target="_blank" rel="noopener noreferrer" className={className} data-book-call={surface}>
      {children}
    </a>
  );
}

/** A jump to the search. ShowsPageEffects turns it into a smooth scroll that focuses the field. */
function FindLink({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <a href={`#${FIND_SECTION_ID}`} className={className} data-find="">
      {children}
    </a>
  );
}

function Ring({ initials, size = 56 }: { initials: string; size?: number }) {
  return (
    <span className={s.ring} style={{ "--size": `${size}px` } as Vars}>
      <span className={s.markInner}>{initials}</span>
    </span>
  );
}

function Plate({ label, size = 56 }: { label: string; size?: number }) {
  return (
    <span className={s.plate} style={{ "--size": `${size}px` } as Vars}>
      <span className={s.markInner}>{label}</span>
    </span>
  );
}

function Header() {
  return (
    <header className={s.header}>
      <div className={`${s.wrap} ${s.headerInner}`}>
        <SiteLink href="/" className={s.wordmark}>
          dLogos
        </SiteLink>
        <nav className={s.nav} aria-label="Main">
          <SiteLink href="/vision" className={s.navLink}>
            The vision
          </SiteLink>
          <SiteLink href="/explore" className={s.navLink}>
            Explore nominations
          </SiteLink>
          <CallLink surface="header" className={s.navLink}>
            Book a call
          </CallLink>
          <CallLink surface="header_mobile" className={s.navCall}>
            Book a call
          </CallLink>
        </nav>
      </div>
    </header>
  );
}

async function HeroCanvas() {
  const [guests, fans] = await Promise.all([loadGuests(), loadFans()]);
  return <LazyHeroField guests={guests} fans={fans} />;
}

async function Finder() {
  return <ShowFinder tries={TRIES} directoryTotal={await loadDirectoryTotal()} calUrl={CAL_URL} />;
}

function Hero() {
  return (
    <section className={s.hero} aria-labelledby="hero-title">
      {/* The canvas before its first frame: the same box, over the hero and out of the flow. */}
      <Suspense fallback={<canvas className={s.heroCanvas} aria-hidden="true" />}>
        <HeroCanvas />
      </Suspense>
      <div className={s.heroVignette} aria-hidden="true" />
      <div className={s.heroShade} aria-hidden="true" />
      <div className={s.heroInner}>
        <div className={`${s.wrap} ${s.heroStack}`}>
          <div className={s.heroCopy} data-hero-copy="">
            <p className={s.heroEyebrow}>For Shows &amp; Hosts</p>
            {/* Always two lines: on one line (a short, wide screen) the headline fills the row and
                leaves the orbit no room beside the copy. The space before the break keeps the
                text "Grow your show before you record." for crawlers and readers. */}
            <h1 id="hero-title" className={s.heroTitle}>
              Grow your show <br />
              before you record.
            </h1>
            <p className={s.heroLede}>
              Drive reach, engagement and revenue by engaging your network and audience to shape your show. Your show
              keeps growing between episodes, not just on release day.
            </p>
          </div>
          {/* The show search, centred under the copy and above the fold. Every "Find your show"
              link on the page (#find) scrolls back here and focuses the field. It sits outside
              [data-hero-copy], so the orbit is placed beside the copy only. */}
          <div id={FIND_SECTION_ID} className={s.heroFind}>
            {/* Until the count is in, the same search with the count-free note. */}
            <Suspense fallback={<ShowFinder tries={TRIES} directoryTotal={null} calUrl={CAL_URL} />}>
              <Finder />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}

function Problem() {
  const tiles = wallTiles(WALL);
  return (
    <section className={s.band} aria-labelledby="problem-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.copy} style={{ gap: 20 }}>
          <h2 id="problem-title" className={s.h2} style={{ maxWidth: "18ch" }}>
            Podcasting is exploding. Standing out is harder every month.
          </h2>
          <div className={s.facts}>
            {FACTS.map((fact) => (
              <div key={fact.figure} className={s.fact}>
                <span className={s.factFigure}>{fact.figure}</span>
                <span className={s.factLabel}>
                  {fact.label}
                  {fact.source && (
                    <>
                      {" "}
                      <a className={s.factSource} href={fact.source.url} target="_blank" rel="noopener noreferrer">
                        {fact.source.name} ↗
                      </a>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>

        <figure className={`${s.panel} ${s.wallPanel}`} style={{ margin: 0 }}>
          <figcaption className={s.panelHead}>
            <span>Every tile is a show.</span>
            <span className={s.yoursKey}>One is yours.</span>
          </figcaption>
          <div className={s.wall} aria-hidden="true">
            {tiles.map((tile, i) => {
              if (tile.kind === "you") {
                return (
                  <span key="you" className={`${s.tile} ${s.tileYou}`}>
                    You
                  </span>
                );
              }
              const style = { "--dur": tile.duration, "--delay": tile.delay, "--rest": tile.rest, "--hue": String(tile.hue) } as Vars;
              if (tile.kind === "blank") {
                return <span key={`blank-${i}`} className={`${s.tile} ${s.tileBlank} ${tile.hot ? s.tileHot : ""}`} style={style} />;
              }
              return (
                <span key={tile.show.id} className={`${s.tile} ${tile.hot ? s.tileHot : ""}`} style={style} title={tile.show.name}>
                  {/* Committed covers at two sizes, straight from the CDN: through the image
                      optimizer, 119 tiles blew the firewall's then 50 requests per 10 s per visitor. */}
                  {/* eslint-disable-next-line @next/next/no-img-element -- static, pre-sized files */}
                  <img
                    className={s.tileImg}
                    src={tile.show.image}
                    srcSet={`${tile.show.imageSmall} 96w, ${tile.show.image} 192w`}
                    sizes="(max-width: 640px) 32px, (max-width: 1024px) 64px, 96px"
                    alt=""
                    width={96}
                    height={96}
                    loading="lazy"
                    decoding="async"
                  />
                </span>
              );
            })}
          </div>
        </figure>
      </div>
    </section>
  );
}

const BAR_TONE: Record<AttentionBar["tone"], string> = {
  release: s.barRelease,
  quiet: s.barQuiet,
  dlogos: s.barDlogos,
  dlogosLate: s.barDlogosLate,
};

/** `data-grow`: the bars rise, left to right, when the chart scrolls into view (ShowsPageEffects). */
function Bars({ bars }: { bars: AttentionBar[] }) {
  return (
    <div className={s.bars} aria-hidden="true" data-grow="">
      {bars.map((bar, i) => (
        <span
          key={i}
          className={`${s.bar} ${BAR_TONE[bar.tone]}`}
          style={{ "--h": `${bar.h}%`, "--i": String(i) } as Vars}
        />
      ))}
    </div>
  );
}

function BetweenEpisodes() {
  return (
    <section className={s.section} aria-labelledby="between-title">
      <div className={s.wrap}>
        <div className={s.betweenHead}>
          <h2 id="between-title" className={s.h2}>
            The days between episodes are your biggest wasted asset.
          </h2>
          <p className={s.lede}>
            A show gets attention on release day and goes quiet until the next one. A dLogos nomination, on the other
            hand, keeps your show in the conversation the whole way: fans vote, ask, share, and bring people who have
            not heard you yet.
          </p>
        </div>
        <div className={`${s.hairGrid} ${s.charts}`}>
          <figure className={s.chart} style={{ margin: 0 }}>
            <figcaption className={s.chartHead}>
              <span className={s.chartLabel}>Today</span>
              <span className={s.chartUnit}>attention per day, four weeks</span>
            </figcaption>
            <Bars bars={barsToday()} />
            <p className={s.chartNote}>
              Two spikes. Twenty-six quiet days. Anyone who found you in between has nothing to do but wait.
            </p>
          </figure>
          <figure className={`${s.chart} ${s.chartDlogos}`} style={{ margin: 0 }}>
            <figcaption className={s.chartHead}>
              <span className={s.chartLabel}>With dLogos</span>
              <span className={s.chartUnit}>same four weeks</span>
            </figcaption>
            <Bars bars={barsWithDlogos()} />
            <p className={s.chartNote}>
              Votes, questions and share cards fill the gap. Demand for the next episode builds while you are still
              making this one.
            </p>
          </figure>
        </div>
      </div>
    </section>
  );
}

function Gains() {
  return (
    <section className={s.band} aria-labelledby="gains-title">
      <div className={s.wrap}>
        <h2 id="gains-title" className={s.h2} style={{ maxWidth: "20ch" }}>
          What your show gains.
        </h2>
        <div className={`${s.hairGrid} ${s.pillars}`}>
          {PILLARS.map((pillar) => (
            <div key={pillar.n} className={s.pillar}>
              {pillar.soon && <span className={s.ribbon}>Coming soon</span>}
              <span className={s.pillarN}>{pillar.n}</span>
              <h3 className={s.pillarTitle}>{pillar.title}</h3>
              <p className={s.pillarBody}>{pillar.body}</p>
            </div>
          ))}
        </div>
        <p className={s.footnote}>
          You keep editorial control. dLogos gives you one place for your audience intelligence; you decide which
          episodes get made.
        </p>
      </div>
    </section>
  );
}

function FanHex({ fan }: { fan: FanRequest["fan"] }) {
  return (
    <span className={s.hex}>
      <span className={s.hexInner}>
        {fan.initials}
        <Image className={s.hexImg} src={fan.image} alt="" width={44} height={48} sizes="44px" quality={75} />
      </span>
    </span>
  );
}

/** Real fans and what they asked for: the fan leads each row, the nomination they voted for follows. */
async function Requests() {
  const requests = await loadRequests();
  if (requests.length === 0) return null;
  const top = Math.max(1, ...requests.map((r) => r.votes));
  return (
    <div className={s.panel} data-grow="" {...skeletonTarget("podcasters-requests")}>
      <div className={s.requestsHead}>
        <span>Top requests</span>
        <span className={s.requestsSub}>ranked by fan votes</span>
      </div>
      <div>
        {requests.map((request, i) => (
          <SiteLink
            key={request.key}
            href={request.href}
            className={s.requestRow}
            aria-label={`${request.fan.name} wants ${request.guest} on ${request.show}. ${formatWhole(request.votes)} fan votes.`}
          >
            <span className={s.requestRank}>{i + 1}</span>
            <FanHex fan={request.fan} />
            <span className={s.requestText}>
              <span className={s.requestFan}>{request.fan.name}</span>
              <span className={s.requestAsk}>
                wants <span className={s.requestGuest}>{request.guest}</span> on {request.show}
              </span>
            </span>
            <span className={s.requestVotes}>
              <span className={s.requestCount}>{formatWhole(request.votes)}</span>
              <span className={s.requestBar}>
                <span
                  className={s.requestBarFill}
                  style={{ "--pct": `${Math.max(4, Math.round((request.votes / top) * 100))}%` } as Vars}
                />
              </span>
            </span>
          </SiteLink>
        ))}
      </div>
      <div className={s.requestsFoot}>
        <span className={s.liveChip}>Live from dLogos</span>
        <SiteLink href="/explore" className={s.requestsFootLink}>
          See every nomination
        </SiteLink>
      </div>
    </div>
  );
}

/** Ask lines as long as the reference rows' (staging, 2026-10-10), so the rows wrap as theirs do. */
const REQUEST_BONES = [
  "wants Alice Johnson on The Joe Rogan Experience",
  "wants Adam Marblestone on Dwarkesh Podcast",
  "wants Elon Musk on The Joe Rogan Experience",
  "wants Michael Levin on Dwarkesh Podcast",
];

/** "Top requests" as bones: the head, four rows (rank, hexagon, two lines, the count) and the foot. */
function RequestsSkeleton() {
  return (
    <div className={s.panel} aria-hidden="true" {...skeletonId("podcasters-requests")}>
      <div className={s.requestsHead}>
        <span>Top requests</span>
        <span className={s.requestsSub}>ranked by fan votes</span>
      </div>
      <div>
        {REQUEST_BONES.map((ask, i) => (
          <div key={ask} className={s.requestRow}>
            <span className={s.requestRank}>{i + 1}</span>
            <span className={s.hex}>
              <span className={s.hexInner} />
            </span>
            <span className={s.requestText}>
              <span className={s.requestFan}>
                <TextBone text="A fan name" />
              </span>
              <span className={s.requestAsk}>
                <TextBone text={ask} />
              </span>
            </span>
            <span className={s.requestVotes}>
              <span className={s.requestCount}>
                <TextBone text="000" />
              </span>
              <span className={s.requestBar} />
            </span>
          </div>
        ))}
      </div>
      <div className={s.requestsFoot}>
        <span className={s.liveChip}>Live from dLogos</span>
        <span className={s.requestsFootLink}>See every nomination</span>
      </div>
    </div>
  );
}

function Fans() {
  return (
    <section className={s.section} aria-labelledby="fans-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.copy}>
          <span className={`${s.eyebrow} ${s.eyebrowTeal}`}>The fans</span>
          <h2 id="fans-title" className={s.h2} style={{ maxWidth: "16ch" }}>
            Fans vote and ask before you record.
          </h2>
          <p className={s.lede} style={{ maxWidth: "48ch" }}>
            Listeners nominate guests and rank the questions they want asked. Casual listeners become invested ones,
            and every vote and share carries your show to new people between episodes.
          </p>
        </div>
        <Suspense fallback={<RequestsSkeleton />}>
          <Requests />
        </Suspense>
      </div>
    </section>
  );
}

function VotesSplit() {
  const { votes, followers, listeners } = GUEST_EXAMPLE;
  return (
    <div className={s.split3}>
      <div className={s.splitHead}>
        <span>Where the votes come from</span>
        <strong>{formatWhole(votes)} votes</strong>
      </div>
      <div className={s.splitBar}>
        <span className={s.splitGold} style={{ "--share": `${Math.round((followers / votes) * 100)}%` } as Vars} />
        <span className={s.splitViolet} />
      </div>
      <div className={s.splitLegend}>
        <span className={s.legendGold}>Her followers · {formatWhole(followers)}</span>
        <span className={s.legendViolet}>Your listeners · {formatWhole(listeners)}</span>
      </div>
    </div>
  );
}

function Guests() {
  return (
    <section className={s.section} style={{ paddingTop: 0 }} aria-labelledby="guests-title">
      <div className={`${s.wrap} ${s.split} ${s.guestsGrid}`}>
        <div
          className={`${s.panel} ${s.card}`}
          role="img"
          aria-label={`Example: a nomination to get ${GUEST_EXAMPLE.name} on your show, with ${formatWhole(GUEST_EXAMPLE.votes)} votes from her followers and your listeners.`}
        >
          <div className={s.cardTop}>
            <div className={s.pair}>
              <Ring initials={GUEST_EXAMPLE.initials} />
              <BlinkerArrow size="md" />
              <Plate label="YOU" />
            </div>
            <span className={s.exampleChip}>Example</span>
          </div>
          <span className={s.cardTitle}>Get {GUEST_EXAMPLE.name} on your show</span>
          <VotesSplit />
        </div>
        <div className={s.copy}>
          <span className={`${s.eyebrow} ${s.eyebrowGold}`}>The guests</span>
          <h2 id="guests-title" className={s.h2} style={{ maxWidth: "16ch" }}>
            Guests bring their own audience.
          </h2>
          <p className={s.lede} style={{ maxWidth: "48ch" }}>
            “Who should be next?” becomes a campaign. A nomination names a person and appears on their page too, so
            their followers can vote, ask and share. A guest who wants the seat activates their audience with you.
          </p>
          <p className={s.lede} style={{ maxWidth: "48ch" }}>
            Two audiences pushing one pairing is reach, discoverability and energy your show did not have to buy.
          </p>
        </div>
      </div>
    </section>
  );
}

function Sponsors() {
  return (
    <section className={s.section} style={{ paddingTop: 0 }} aria-labelledby="sponsors-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.copy}>
          <span className={`${s.eyebrow} ${s.eyebrowCoral}`}>
            The sponsors<span className={s.soonPill}>Coming soon</span>
          </span>
          <h2 id="sponsors-title" className={s.h2} style={{ maxWidth: "16ch" }}>
            Sponsors back the conversations fans want.
          </h2>
          <p className={s.lede} style={{ maxWidth: "48ch" }}>
            A brand can sponsor a nomination your fans are already pushing. Its name rides on the page and every share
            card, in front of listeners who chose this conversation instead of an ad break they skip.
          </p>
          <p className={s.lede} style={{ maxWidth: "48ch" }}>
            Sponsorships are being built now and will be available first to our partner pods.
          </p>
          <CallLink surface="sponsors" className={`${s.btn} ${s.btnGhost}`}>
            Book a call
          </CallLink>
        </div>
        <div
          className={`${s.panel} ${s.card} ${s.sponsorPanel}`}
          role="img"
          aria-label={`Example: a sponsored nomination, presented by ${SPONSOR_EXAMPLE.brands.map((b) => b.name).join(" and ")}, with an open slot for your brand.`}
        >
          <div className={s.presented}>
            <div className={s.presentedInner}>
              <span className={s.presentedLabel}>Nomination presented by</span>
              <div className={s.brands}>
                {SPONSOR_EXAMPLE.brands.map((brand) => (
                  <span key={brand.name} className={s.brand}>
                    <Image className={s.brandLogo} src={brand.logo} alt="" width={18} height={18} />
                    {brand.name}
                  </span>
                ))}
                <span className={s.brandOpen}>{SPONSOR_EXAMPLE.openSlot}</span>
              </div>
            </div>
          </div>
          <div className={s.cardTop}>
            <div className={s.pair}>
              <Ring initials={GUEST_EXAMPLE.initials} />
              <BlinkerArrow size="md" />
              <Plate label="YOU" />
            </div>
            <span className={s.exampleChip}>Example</span>
          </div>
          <div className={s.copy} style={{ gap: 6 }}>
            <span className={s.cardTitle}>Get {GUEST_EXAMPLE.name} on your show</span>
            <span className={s.fansWant}>{formatWhole(GUEST_EXAMPLE.votes)} fans want this conversation</span>
          </div>
          <div className={s.mockButtons}>
            <span className={s.mockVote}>Vote now</span>
            <span className={s.mockShare}>Share</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Stages() {
  return (
    <section className={s.band} aria-labelledby="stages-title">
      <div className={s.wrap}>
        <h2 id="stages-title" className={s.h2} style={{ maxWidth: "20ch", marginBottom: 16 }}>
          Built for the stage your show is at.
        </h2>
        <p className={s.lede}>Whatever your size, your audience can grow your show. Here is what that looks like at each stage.</p>
        <div className={`${s.hairGrid} ${s.stages}`}>
          {STAGES.map((stage) => (
            <div key={stage.label} className={s.stage}>
              <div className={s.stageHead}>
                <span className={s.stageLabel}>{stage.label}</span>
                <span className={s.stageSize}>{stage.size}</span>
              </div>
              <p className={s.stageLine}>{stage.line}</p>
              <ul className={s.stageList}>
                {stage.items.map((item) => (
                  <li key={item} className={s.stageItem}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function StepCta({ step, liveHref }: { step: StartStep; liveHref: string }) {
  const className = `${s.btn} ${s.btnGhost} ${s.btnSmall} ${s.stepCta}`;
  if (step.action === "find") return <FindLink className={className}>{step.cta}</FindLink>;
  if (step.action === "call") {
    return (
      <CallLink surface="get_started" className={className}>
        {step.cta}
      </CallLink>
    );
  }
  return (
    <SiteLink href={liveHref} className={className}>
      {step.cta}
      <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
    </SiteLink>
  );
}

/** A step's call to action; the "see a live page" step links the top request once it is read. */
async function LiveStepCta({ step }: { step: StartStep }) {
  const requests = await loadRequests();
  return <StepCta step={step} liveHref={requests[0]?.href ?? "/explore"} />;
}

function GetStarted() {
  return (
    <section className={s.band} aria-labelledby="start-title">
      <div className={`${s.wrap} ${s.startInner}`}>
        <div className={s.copy}>
          <h2 id="start-title" className={s.h2} style={{ maxWidth: "20ch" }}>
            How to get started.
          </h2>
          <p className={s.lede}>Three steps. The same checklist lives on your page once you claim it.</p>
        </div>
        <div className={s.steps}>
          {START_STEPS.map((step) => (
            <div key={step.num} className={s.step}>
              <span className={s.stepNum}>{step.num}</span>
              <h3 className={s.stepTitle} style={{ fontWeight: 400 }}>
                {step.title}
              </h3>
              <p className={s.stepBody}>{step.body}</p>
              <Suspense fallback={<StepCta step={step} liveHref="/explore" />}>
                <LiveStepCta step={step} />
              </Suspense>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className={s.section} aria-labelledby="faq-title">
      <div className={`${s.wrapNarrow} ${s.faqInner}`}>
        <h2 id="faq-title" className={s.h2}>
          Questions hosts ask.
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

async function CloseCanvas() {
  const [fans, guests, asks] = await Promise.all([loadFans(), loadGuests(), loadAsks()]);
  return <LazyCloseField fans={fans} guests={guests} asks={asks} />;
}

function Close() {
  return (
    <section className={s.band} aria-labelledby="close-title">
      <div className={`${s.wrap} ${s.split} ${s.closeGrid}`}>
        <div className={s.closeCopy}>
          <h2 id="close-title" className={s.h2} style={{ maxWidth: "16ch" }}>
            Start growing between episodes.
          </h2>
          <p className={s.lede}>
            Audience-driven podcasting is where the medium is heading. Shows that let fans shape the next episode get
            more reach, deeper engagement, more loyal listeners and a path to new revenue. Be one of the first to run
            your show this way.
          </p>
          <div className={s.ctaRow}>
            <CallLink surface="close" className={`${s.btn} ${s.btnPrimary}`}>
              Book a call to claim your page
            </CallLink>
            <FindLink className={`${s.btn} ${s.btnGhost}`}>Find your show first</FindLink>
          </div>
        </div>
        <div className={s.fieldPanel}>
          {/* The canvas before its first frame: the same box, absolute in the panel. */}
          <Suspense fallback={<canvas className={s.fieldCanvas} aria-hidden="true" />}>
            <CloseCanvas />
          </Suspense>
          <div className={s.fieldLegend} aria-hidden="true">
            <span className={s.legendItem}>
              <span className={s.legendFan} />
              Fans
            </span>
            <span className={s.legendItem}>
              <span className={s.legendGuest} />
              Guests
            </span>
            <span className={s.legendItem}>
              <span className={s.legendShow} />
              Your show
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ShowsPage() {
  return (
    // `dark` on the root: the shared BlinkerArrow and the site footer read their dark colours
    // from a `.dark` ancestor, so both are dark from the first byte.
    <div className={`dark ${s.page}`} data-shows-page="">
      <PersonaNav signedIn={<Header />} />
      <main>
        <Hero />
        <Problem />
        <BetweenEpisodes />
        <Gains />
        <Fans />
        <Guests />
        <Sponsors />
        <Stages />
        <GetStarted />
        <Faq />
        <Close />
      </main>
      <SiteFooter />
    </div>
  );
}
