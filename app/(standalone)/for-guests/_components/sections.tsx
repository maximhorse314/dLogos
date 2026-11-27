import { Suspense } from "react";
import { Plus } from "lucide-react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone, TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SiteFooter } from "@/app/_shared/sections/siteFooter/SiteFooter";
import { PersonaNav } from "../../_components/PersonaNav";
import { TEAM_MEMBER } from "@/lib/podcasters/data";
import { FACTS, FAQ, PAGE_POINTS } from "../_lib/content";
import { loadFans, loadHeroShows, loadLiveSpeaker, loadSpeakerTotal, loadTries } from "../_lib/loaders";
import { LazyGatherPanel, LazyHeroField, LazyLivePage, LazyPitchToggle } from "./islands/lazy";
import { spriteUrl } from "./islands/fieldKit";
import { GatherView } from "./GatherView";
import { LiveView, firstShow } from "./LiveView";
import { PitchView } from "./PitchView";
import { SpeakerFinder } from "./islands/SpeakerFinder";
import { FIND_SECTION_ID } from "./islands/ids";
import s from "./guests.module.css";

/**
 * /for-guests as server markup, frame first. Copy lives in `_lib/content.ts`; every piece built
 * from data (the hero canvas, the live speaker page and its lede, the search's "Try" names and
 * directory count, the closing fan row) reads its own deploy-tier loader inside its own
 * `<Suspense>`, whose fallback is the piece's own box. The islands are the hero canvas, the
 * scattered asks, the live page, the pitch toggle and the speaker search. Crawlers read the whole
 * page.
 */

const CAL_URL = TEAM_MEMBER.calUrl;

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** A Cal link. `data-book-call` is how GuestsPageEffects tracks the opening, by surface. */
function CallLink({ surface, className, children }: { surface: string; className: string; children: React.ReactNode }) {
  return (
    <a href={CAL_URL} target="_blank" rel="noopener noreferrer" className={className} data-book-call={surface}>
      {children}
    </a>
  );
}

/** A jump to the search. GuestsPageEffects turns it into a smooth scroll that focuses the field. */
function FindLink({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <a href={`#${FIND_SECTION_ID}`} className={className} data-find="">
      {children}
    </a>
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
          <SiteLink href="/for-hosts" className={s.navLink}>
            For shows
          </SiteLink>
          <SiteLink href="/explore" className={s.navLink}>
            Explore nominations
          </SiteLink>
          <CallLink surface="header" className={s.navLink}>
            Book a call
          </CallLink>
          <FindLink className={s.navCall}>Find your page</FindLink>
        </nav>
      </div>
    </header>
  );
}

async function HeroCanvas() {
  const [shows, fans] = await Promise.all([loadHeroShows(), loadFans()]);
  return <LazyHeroField shows={shows} fans={fans} />;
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
        <div className={s.wrap}>
          <div className={s.heroCopy} data-hero-copy="">
            <p className={s.heroEyebrow}>For guests</p>
            <h1 id="hero-title" className={s.heroTitle}>
              See where your audience wants you.
            </h1>
            <p className={s.heroLede}>
              Fans nominate you for shows. Every vote lands on your public page, ranked by show, with the questions they
              want asked.
            </p>
            <div className={s.ctaRow}>
              <FindLink className={`${s.btn} ${s.btnPrimary}`}>Find your page</FindLink>
              <CallLink surface="hero" className={`${s.btn} ${s.btnGhost}`}>
                Book a call
              </CallLink>
            </div>
            <p className={s.heroNote}>Free. No sign-in to look.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Problem() {
  return (
    <section className={s.band} aria-labelledby="problem-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.problemCopy}>
          <h2 id="problem-title" className={s.h2} style={{ maxWidth: "16ch" }}>
            You pitch shows cold. The demand sits elsewhere.
          </h2>
          <p className={s.lede}>
            Fans ask for you in replies, threads and petitions. Nobody counts those asks, so no host sees them add up.
          </p>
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

const GENERIC_LEDE = "Every nominated person has one: the shows fans want them on, the questions, and the fans behind them.";

async function LiveLede() {
  const live = await loadLiveSpeaker();
  return <p className={s.lede}>{live ? `This is ${live.name}’s page, read live from dLogos. Pick a show to see what fans want asked.` : GENERIC_LEDE}</p>;
}

async function Live() {
  const live = await loadLiveSpeaker();
  if (!live) return null;
  return (
    <div {...skeletonTarget("guests-live")}>
      <LazyLivePage live={live}>
        <LiveView live={live} selected={firstShow(live)} seen={[firstShow(live)]} />
      </LazyLivePage>
    </div>
  );
}

/** The live page's frame (the browser bar) over a block of its body's height. */
function LiveSkeleton() {
  return (
    <div className={s.livePage} aria-hidden="true" {...skeletonId("guests-live")}>
      <div className={s.liveBar}>
        <span className={s.liveDots}>
          <span />
          <span />
          <span />
        </span>
        <span className={s.liveUrl}>
          <TextBone text="dlogos.xyz/profiles/a-speaker" />
        </span>
      </div>
      <div className="space-y-5 p-6">
        <div className="flex items-center gap-4">
          <Bone className="h-16 w-16 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Bone className="h-5 w-48 rounded-full" />
            <Bone className="h-4 w-64 max-w-full rounded-full" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <Bone key={i} className="h-16 rounded-xl" />
            ))}
          </div>
          <Bone className="h-[437px] rounded-xl md:h-[359px]" />
        </div>
      </div>
    </div>
  );
}

function YourPage() {
  return (
    <section className={s.section} aria-labelledby="page-title">
      <div className={s.wrap}>
        <div className={s.pageIntro}>
          <div className={s.copy}>
            <p className={`${s.eyebrow} ${s.eyebrowGold}`}>Your speaker page</p>
            <h2 id="page-title" className={s.h2} style={{ maxWidth: "14ch" }}>
              One page. Every ask, counted.
            </h2>
          </div>
          <Suspense fallback={<p className={s.lede}>{GENERIC_LEDE}</p>}>
            <LiveLede />
          </Suspense>
        </div>
        <Suspense fallback={<LiveSkeleton />}>
          <Live />
        </Suspense>
        <div className={s.points}>
          {PAGE_POINTS.map((point) => (
            <div key={point.n} className={s.point}>
              <span className={s.pointN}>{point.n}</span>
              <h3 className={s.pointTitle}>{point.title}</h3>
              <p className={s.pointBody}>{point.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

async function Finder() {
  const [tries, speakerTotal] = await Promise.all([loadTries(), loadSpeakerTotal()]);
  return <SpeakerFinder tries={tries} speakerTotal={speakerTotal} />;
}

function Find() {
  return (
    <section id={FIND_SECTION_ID} className={s.find} aria-labelledby="find-title">
      <div className={`${s.wrap} ${s.findInner}`}>
        <div className={s.findHead}>
          <h2 id="find-title" className={s.h2}>
            Find your page.
          </h2>
          <p className={s.lede}>
            Search your name or @handle. If fans have nominated you, your page is already there.
          </p>
        </div>
        {/* Until the names and the count are in, the same search without them. */}
        <Suspense fallback={<SpeakerFinder tries={null} speakerTotal={null} />}>
          <Finder />
        </Suspense>
      </div>
    </section>
  );
}

function Pitch() {
  return (
    <section className={s.band} aria-labelledby="pitch-title">
      <div className={`${s.wrap} ${s.split}`}>
        <div className={s.pitchCopy}>
          <p className={`${s.eyebrow} ${s.eyebrowGold}`}>The pitch</p>
          <h2 id="pitch-title" className={s.h2} style={{ maxWidth: "15ch" }}>
            Stop asking. Show who’s asking.
          </h2>
          <p className={s.lede} style={{ maxWidth: "44ch" }}>
            Every pitch says I’d be a great guest. A nomination link shows how many people asked, and what they want
            asked.
          </p>
        </div>
        <LazyPitchToggle>
          <PitchView pitch="cold" />
        </LazyPitchToggle>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className={s.section} aria-labelledby="faq-title">
      <div className={`${s.wrapNarrow} ${s.faqInner}`}>
        <h2 id="faq-title" className={s.h2}>
          Questions guests ask.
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

/** The same fans as the hero canvas, at the canvas's own optimizer URLs (`spriteUrl`), so the
 *  browser already holds them: no new image-optimizer request (the firewall allows 200 per 10 s). */
async function FanRow() {
  const fans = await loadFans();
  if (fans.length === 0) return null;
  return (
    <div className={s.fanRow} {...skeletonTarget("guests-fans")}>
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
      <span className={s.fanCaption}>Fans who voted on dLogos recently.</span>
    </div>
  );
}

/** The fan row's box: fourteen hexagons over the caption. */
function FanRowSkeleton() {
  return (
    <div className={s.fanRow} aria-hidden="true" {...skeletonId("guests-fans")}>
      <span className={s.hexStack}>
        {Array.from({ length: 14 }, (_, i) => (
          <span key={i} className={s.hex}>
            <span className={s.hexInner} />
          </span>
        ))}
      </span>
      <span className={s.fanCaption}>
        <TextBone text="Fans who voted on dLogos recently." />
      </span>
    </div>
  );
}

function Close() {
  return (
    <section className={s.close} aria-labelledby="close-title">
      <div className={`${s.wrap} ${s.closeInner}`}>
        <h2 id="close-title" className={s.h2}>
          Your audience already asked.
        </h2>
        <p className={s.lede}>Find your page, then share it. Every follower who votes adds to a count the host can see.</p>
        <div className={s.ctaRow}>
          <FindLink className={`${s.btn} ${s.btnPrimary}`}>Find your page</FindLink>
          <CallLink surface="close" className={`${s.btn} ${s.btnGhost}`}>
            Book a call
          </CallLink>
        </div>
        <Suspense fallback={<FanRowSkeleton />}>
          <FanRow />
        </Suspense>
      </div>
    </section>
  );
}

export function GuestsPage() {
  return (
    // `dark` on the root: the site footer reads its dark colours from a `.dark` ancestor,
    // so it is dark from the first byte, as on /for-hosts.
    <div className={`dark ${s.page}`} data-guests-page="">
      <PersonaNav signedIn={<Header />} />
      <main>
        <Hero />
        <Problem />
        <YourPage />
        <Find />
        <Pitch />
        <Faq />
        <Close />
      </main>
      <SiteFooter />
    </div>
  );
}
