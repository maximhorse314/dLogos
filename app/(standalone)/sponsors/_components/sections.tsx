import { Suspense } from "react";
import { Check, Crown, Plus, X } from "lucide-react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SiteFooter } from "@/app/_shared/sections/siteFooter/SiteFooter";
import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import { PersonaNav } from "../../_components/PersonaNav";
import {
  AD_ROWS,
  BRIEF,
  CONTACT_EMAIL,
  FAQ,
  METRICS,
  NEXT_STEPS,
  PLACEMENTS,
  PROOF,
  PROOF_SOURCE,
  REACH,
  REPORT_EXAMPLE,
  SPONSOR_ROWS,
  STEPS,
  TIER_COPY,
  TIERS_LEDE,
  TIERS_NOTE,
} from "../_lib/content";
import { TIER_LABEL, TIER_PRICES, estimatePool } from "../_lib/estimate";
import { formatWhole, plural } from "../../_audience/format";
import type { FeaturedNomination } from "../_lib/types";
import { loadFeatured, loadNominations, loadTotals, topicsOf } from "../_lib/loaders";
import { FanHexes, Plate, Ring } from "./marks";
import { LazyHeroField, LazyPlacementViewer } from "./islands/lazy";
import { PlacementView } from "./PlacementView";
import { EstimatorHost } from "./islands/EstimatorHost";
import { BriefForm } from "./islands/BriefForm";
import { BRIEF_SECTION_ID, FIND_SECTION_ID } from "./islands/ids";
import s from "./sponsors.module.css";

/**
 * /sponsors as server markup. Copy lives in `_lib/content.ts`, live data
 * arrives as `SponsorsPageData`; the islands are the hero canvas, the
 * placement viewer (whose four mockups are drawn here, on the server), the
 * estimator and the brief form. Everything else is static HTML, so crawlers
 * read the whole page.
 *
 * The mockups use one real nomination (its guest, show, votes and fans) and
 * show sponsors only as "Your brand" and open slots: no company appears as a
 * sponsor it isn't.
 */

/** A link to the brief form. SponsorsPageEffects scrolls to it and focuses the first field; `tier` preselects one. */
function BriefLink({ className, tier, surface, children }: {
  className: string;
  tier?: SponsorTier;
  surface: string;
  children: React.ReactNode;
}) {
  return (
    <a href={`#${BRIEF_SECTION_ID}`} className={className} data-brief={surface} data-brief-tier={tier}>
      {children}
    </a>
  );
}

/** Opens the estimator. Without JS it is a jump to the section that explains it. */
function EstimateLink({ className, surface, children }: { className: string; surface: string; children: React.ReactNode }) {
  return (
    <a href={`#${FIND_SECTION_ID}`} className={className} data-estimate={surface}>
      {children}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Header (signed in; signed out, PersonaNav shows the site nav).
// ---------------------------------------------------------------------------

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
          <BriefLink className={s.navCta} surface="header">
            Request a brief
          </BriefLink>
        </nav>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Sections.
// ---------------------------------------------------------------------------

async function HeroTotals() {
  const totals = await loadTotals();
  if (!totals) return null;
  return (
    <p className={s.heroNote} {...skeletonTarget("sponsors-totals")}>
      <span className={s.liveDot} aria-hidden="true" />
      {formatWhole(totals.nominations)} nominations live on dLogos, {formatWhole(totals.votes)} votes cast.
    </p>
  );
}

function Hero() {
  return (
    <section className={s.hero} aria-labelledby="hero-title">
      <LazyHeroField />
      <div className={s.heroVignette} aria-hidden="true" />
      <div className={s.heroShade} aria-hidden="true" />
      <div className={s.heroInner}>
        <div className={s.wrap}>
          <div className={s.heroCopy}>
            <p className={s.heroEyebrow}>For sponsors</p>
            <h1 id="hero-title" className={s.heroTitle}>
              Put your name on the conversations people are asking for.
            </h1>
            <p className={s.heroLede}>
              A new channel for your brand: one podcast episode your customers already want, with your name beside the
              guest, the show and the fans who asked. Not an ad break. A credit.
            </p>
            <div className={s.ctaRow}>
              <BriefLink className={`${s.btn} ${s.btnPrimary}`} surface="hero">
                Request a sponsor brief
              </BriefLink>
              <EstimateLink className={`${s.btn} ${s.btnGhost}`} surface="hero">
                Find a conversation that fits
              </EstimateLink>
            </div>
            <Suspense
              fallback={
                <p className={s.heroNote} aria-hidden="true" {...skeletonId("sponsors-totals")}>
                  <span className={s.liveDot} />
                  <TextBone text="0,000 nominations live on dLogos, 00,000 votes cast." />
                </p>
              }
            >
              <HeroTotals />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}

function Compare() {
  return (
    <section className={s.band} aria-labelledby="compare-title">
      <div className={s.wrap}>
        <div className={s.copy}>
          <h2 id="compare-title" className={s.h2}>
            Episode ads interrupt.
            <br />
            Nomination sponsorships add value.
          </h2>
          <p className={s.lede}>
            A podcast ad is bought after the episode is booked and forgotten when the read ends. A dLogos sponsorship is
            a credit on the conversation itself.
          </p>
        </div>
        <div className={s.compare}>
          <div className={s.compareCol}>
            <span className={s.compareKicker}>Today · a podcast ad</span>
            <p className={s.compareClaim}>Sold last. Skipped first. Gone when the read ends.</p>
            <ul className={s.compareList}>
              {AD_ROWS.map((row) => (
                <li key={row.k} className={s.compareRow}>
                  <span className={`${s.compareMark} ${s.compareMarkNo}`} aria-hidden="true">
                    <X size={12} strokeWidth={2.2} />
                  </span>
                  <span className={s.compareText}>
                    <strong>{row.k}</strong> {row.v}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className={`${s.compareCol} ${s.compareColOurs}`}>
            <span className={`${s.compareKicker} ${s.compareKickerOurs}`}>On dLogos · a sponsored conversation</span>
            <p className={`${s.compareClaim} ${s.compareClaimOurs}`}>Asked for. Credited. Still there months later.</p>
            <ul className={s.compareList}>
              {SPONSOR_ROWS.map((row) => (
                <li key={row.k} className={s.compareRow}>
                  <span className={`${s.compareMark} ${s.compareMarkYes}`} aria-hidden="true">
                    <Check size={12} strokeWidth={2.4} />
                  </span>
                  <span className={`${s.compareText} ${s.compareTextOurs}`}>
                    <strong>{row.k}</strong> {row.v}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className={s.reach}>
          <p className={s.reachTitle}>Who sees your name</p>
          <div className={s.reachGrid}>
            {REACH.map((point) => (
              <div key={point.who} className={s.reachPoint}>
                <span className={s.reachWho}>{point.who}</span>
                <span className={s.reachBody}>{point.body}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Proof() {
  return (
    <section className={s.proof} aria-label="What fan campaigns reached">
      <div className={s.wrap}>
        <div className={s.proofGrid}>
          {PROOF.map((stat) => (
            <div key={stat.figure} className={s.proofStat}>
              <span className={s.proofFigure}>{stat.figure}</span>
              <span className={s.proofLabel}>{stat.label}</span>
            </div>
          ))}
        </div>
        <p className={s.note}>{PROOF_SOURCE}</p>
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section className={s.band} aria-labelledby="steps-title">
      <div className={s.wrap}>
        <div className={s.copy}>
          <h2 id="steps-title" className={s.h2} style={{ maxWidth: "20ch" }}>
            How a sponsorship works.
          </h2>
          <p className={s.lede}>Four steps. You come in at the second, once the demand is already public.</p>
        </div>
        <ol className={s.steps}>
          {STEPS.map((step) => (
            <li key={step.n} className={s.step} data-tone={step.tone}>
              <div className={s.stepHead}>
                <span className={s.stepN}>{step.n}</span>
                <span className={s.stepDot} aria-hidden="true" />
                <span className={s.stepWho}>{step.who}</span>
              </div>
              <h3 className={s.stepTitle}>{step.title}</h3>
              <p className={s.stepBody}>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The four placement mockups, drawn with one real nomination.
// ---------------------------------------------------------------------------

/** The nomination the mockups wear: the live one, or a neutral stand-in when it could not be read. */
function mockNomination(featured: FeaturedNomination | null): FeaturedNomination {
  return (
    featured ?? {
      guest: "The guest",
      guestInitials: "G",
      guestImage: null,
      show: "The show",
      showInitials: "S",
      showImage: null,
      votes: 0,
      votes7d: 0,
      href: "/explore",
      fans: [],
    }
  );
}

function BrandPlate({ size = "md", tone = "gold" }: { size?: "sm" | "md" | "lg"; tone?: "gold" | "ink" }) {
  return (
    <span className={s.brandPlate} data-size={size} data-tone={tone}>
      Your brand
    </span>
  );
}

function OpenPlate({ size = "md", tone = "gold" }: { size?: "sm" | "md" | "lg"; tone?: "gold" | "ink" }) {
  return (
    <span className={s.openPlate} data-size={size} data-tone={tone}>
      Open slot
    </span>
  );
}

function ViewAboveFold({ nom }: { nom: FeaturedNomination }) {
  const others = Math.max(0, nom.votes - nom.fans.length);
  return (
    <div className={s.mockPad}>
      <div className={s.stripBlock}>
        <span className={s.stripKicker}>Presenting sponsor · 3 slots</span>
        <div className={s.strip}>
          <div className={s.stripInner}>
            <span className={s.stripLabel}>
              <Crown size={16} strokeWidth={2} aria-hidden="true" />
              <span className={s.goldText}>Nomination presented by</span>
            </span>
            <span className={s.plates}>
              <BrandPlate />
              <OpenPlate />
              <OpenPlate />
            </span>
          </div>
        </div>
      </div>
      <div className={s.mockHero}>
        <div className={s.pair}>
          <Ring initials={nom.guestInitials} image={nom.guestImage} size={72} />
          <span className={s.pairArrow} aria-hidden="true">
            »
          </span>
          <Plate initials={nom.showInitials} image={nom.showImage} size={72} />
        </div>
        <div className={s.mockTitleBlock}>
          <span className={s.mockTitle}>
            Get {nom.guest} on {nom.show}
          </span>
          {nom === PLACEHOLDER ? (
            <span className={s.mockVotes}>
              <TextBone text="0,000 fans want this conversation" />
            </span>
          ) : (
            nom.votes > 0 && <span className={s.mockVotes}>{plural(nom.votes, "fan wants", "fans want")} this conversation</span>
          )}
        </div>
        <div className={s.mockActions}>
          <span className={s.mockVote}>Vote now</span>
          {nom.fans.length > 0 && (
            <span className={s.mockFans}>
              <FanHexes fans={nom.fans} />
              {others > 0 && <span className={s.mockFansMore}>+{formatWhole(others)}</span>}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function ViewSponsorsSection() {
  return (
    <div className={s.mockPad}>
      <div className={s.mockSectionHead}>
        <span className={s.mockSectionTitle}>Campaign made possible by</span>
        <span className={s.mockSectionSub}>Brands standing behind this conversation.</span>
      </div>
      <div className={s.tierBlock}>
        <span className={`${s.tierKicker} ${s.tierKickerGold}`}>
          <Crown size={14} strokeWidth={2} aria-hidden="true" />
          Gold sponsors
        </span>
        <div className={s.goldCards}>
          <div className={s.goldCard}>
            <div className={s.goldCardInner}>
              <BrandPlate size="lg" tone="ink" />
              <span className={s.cardName}>Presenting sponsor</span>
              <span className={s.cardTagline}>Your tagline, one line.</span>
              <span className={s.cardNote}>Why you back this conversation, in your words.</span>
              <span className={s.cardLink}>Visit site →</span>
            </div>
          </div>
          <div className={`${s.goldCard} ${s.goldCardOpen}`}>
            <div className={s.goldCardInner}>
              <OpenPlate size="lg" tone="ink" />
              <span className={s.cardName}>2 more presenting slots</span>
              <span className={s.cardTagline}>Logo, tagline and your note on why.</span>
            </div>
          </div>
        </div>
      </div>
      <div className={s.tierBlock}>
        <span className={`${s.tierKicker} ${s.tierKickerSilver}`}>
          <span className={s.tierRingIcon} aria-hidden="true" />
          Silver sponsors
        </span>
        <div className={s.silverCards}>
          <div className={s.smallCard}>
            <BrandPlate size="md" tone="ink" />
            <span className={s.cardNameSm}>Your brand</span>
            <span className={s.cardTaglineSm}>Your tagline, one line.</span>
          </div>
          <div className={`${s.smallCard} ${s.smallCardOpen}`}>
            <OpenPlate size="md" tone="ink" />
          </div>
          <div className={`${s.smallCard} ${s.smallCardOpen}`}>
            <OpenPlate size="md" tone="ink" />
          </div>
        </div>
      </div>
      <div className={s.tierBlock}>
        <span className={`${s.tierKicker} ${s.tierKickerBronze}`}>
          <span className={s.tierRingIcon} aria-hidden="true" />
          Bronze sponsors
        </span>
        <div className={s.bronzeCards}>
          <div className={s.miniCard}>
            <BrandPlate size="sm" tone="ink" />
          </div>
          <div className={`${s.miniCard} ${s.smallCardOpen}`}>
            <OpenPlate size="sm" tone="ink" />
          </div>
          <div className={`${s.miniCard} ${s.smallCardOpen}`}>
            <OpenPlate size="sm" tone="ink" />
          </div>
        </div>
      </div>
    </div>
  );
}

function ViewShareCard({ nom }: { nom: FeaturedNomination }) {
  return (
    <div className={s.mockPad}>
      <div className={s.shareCard}>
        <div className={s.shareStrip}>
          <div className={s.shareStripInner}>
            <span className={s.shareStripLabel}>
              <Crown size={12} strokeWidth={2.2} aria-hidden="true" />
              <span className={s.goldText}>Presented by</span>
            </span>
            <span className={s.plates}>
              <BrandPlate size="sm" />
              <OpenPlate size="sm" />
            </span>
          </div>
        </div>
        <span className={s.shareTitle}>
          Get {nom.guest} on {nom.show}
        </span>
        <div className={s.sharePair}>
          <Ring initials={nom.guestInitials} image={nom.guestImage} size={84} fluid />
          <span className={`${s.pairArrow} ${s.pairArrowLg}`} aria-hidden="true">
            »
          </span>
          <Plate initials={nom.showInitials} image={nom.showImage} size={84} fluid />
        </div>
        <span className={s.shareMark} aria-hidden="true">
          dLogos
        </span>
      </div>
      <div className={s.mockCaption}>
        <span className={s.mockCaptionMain}>The card fans post to X from the nomination page. {"1200\u00a0×\u00a0630"}.</span>
        <span className={s.mockCaptionSub}>Presenting plates only, up to four.</span>
      </div>
    </div>
  );
}

function ViewHostPitch({ nom }: { nom: FeaturedNomination }) {
  const hasVotes = nom.votes > 0;
  return (
    <div className={s.mockPad}>
      <div className={s.mail}>
        <div className={s.mailHead}>
          <span>
            <span className={s.mailKey}>To</span> Producers, {nom.show}
          </span>
          <span>
            <span className={s.mailKey}>From</span> dLogos
          </span>
          <span>
            <span className={s.mailKey}>Subject</span>{" "}
            {hasVotes ? `${formatWhole(nom.votes)} fans want ${nom.guest} on your show` : `Fans want ${nom.guest} on your show`}
          </span>
        </div>
        <span className={s.mailRule} aria-hidden="true" />
        <span className={s.mailHeadline}>
          {hasVotes ? `${formatWhole(nom.votes)} named fans` : "Named fans"} and a funded ask for one episode.
        </span>
        <div className={s.mailStats}>
          <span className={s.mailStat}>
            <span className={s.mailFigure}>{hasVotes ? formatWhole(nom.votes) : "Live"}</span>
            <span className={s.mailLabel}>votes, by name</span>
          </span>
          {(nom.votes7d > 0 || nom === PLACEHOLDER) && (
            <span className={s.mailStat}>
              <span className={s.mailFigure}>{nom === PLACEHOLDER ? <TextBone text="+00" /> : `+${formatWhole(nom.votes7d)}`}</span>
              <span className={s.mailLabel}>votes this week</span>
            </span>
          )}
          <span className={s.mailStat}>
            <span className={s.mailFigure}>{TIER_PRICES.map((t) => t.slots).join(" · ")}</span>
            <span className={s.mailLabel}>presenting, silver and bronze slots</span>
          </span>
        </div>
        <div className={s.mailSponsors}>
          <span className={s.mailSponsorsLabel}>Presented by</span>
          <span className={s.plates}>
            <BrandPlate size="md" tone="ink" />
          </span>
        </div>
      </div>
      <div className={s.mockCaption}>
        <span className={s.mockCaptionMain}>The pitch we send the host or producer, with the page’s live numbers and its sponsors.</span>
        <span className={s.mockCaptionSub}>Every tier is named. Presenting sponsors get the plates.</span>
      </div>
    </div>
  );
}

async function LivePlacements() {
  return <Placements featured={await loadFeatured()} />;
}

/** While the nomination is read: the mockups around placeholder names of the reference's length. */
const PLACEHOLDER: FeaturedNomination = {
  guest: "The guest name",
  guestInitials: "",
  guestImage: null,
  show: "The show with its long name",
  showInitials: "",
  showImage: null,
  votes: 0,
  votes7d: 0,
  href: "/explore",
  fans: Array.from({ length: 5 }, () => ({ name: "", initials: "", image: "" })),
};

/** The mockups drawn around a real nomination, or around placeholders until it is read (`loading`). */
function Placements({ featured, loading = false }: { featured: FeaturedNomination | null; loading?: boolean }) {
  const nom = loading ? PLACEHOLDER : mockNomination(featured);
  const note = loading ? (
    <TextBone text="Drawn from the live nomination page for A Guest Name on The Joe Rogan Experience, with its live vote count. Your brand goes where the dashed plates are." />
  ) : featured ? (
    `Drawn from the live nomination page for ${nom.guest} on ${nom.show}, with its live vote count. Your brand goes where the dashed plates are.`
  ) : (
    "Drawn from the live nomination page layout. Your brand goes where the dashed plates are."
  );
  const viewer = {
    intro: (
      <div className={s.copy}>
        <h2 id="placements-title" className={s.h2} style={{ maxWidth: "16ch" }}>
          Where your name goes.
        </h2>
        <p className={s.lede} style={{ maxWidth: "48ch" }}>
          Every nomination is a public page: one guest, one show, the fans asking for them. Your brand shows up in four
          places, on the page and off it.
        </p>
      </div>
    ),
    note: (
      <p className={s.note}>
        {note}{" "}
        {featured && (
          <SiteLink href={nom.href} className={s.noteLink}>
            See the page ↗
          </SiteLink>
        )}
      </p>
    ),
    placements: PLACEMENTS,
    cropViews: [1],
    views: [
      <ViewAboveFold key="fold" nom={nom} />,
      <ViewSponsorsSection key="section" />,
      <ViewShareCard key="card" nom={nom} />,
      <ViewHostPitch key="pitch" nom={nom} />,
    ],
  };
  return (
    <section className={s.section} aria-labelledby={loading ? undefined : "placements-title"} {...(loading ? skeletonId("sponsors-placements") : skeletonTarget("sponsors-placements"))}>
      <div className={s.wrap}>
        {/* Until the code arrives (and in the skeleton), the first placement as plain markup. */}
        {loading ? (
          <PlacementView {...viewer} />
        ) : (
          <LazyPlacementViewer {...viewer}>
            <PlacementView {...viewer} />
          </LazyPlacementViewer>
        )}
      </div>
    </section>
  );
}

function Tiers() {
  return (
    <section className={s.band} aria-labelledby="tiers-title">
      <div className={s.wrap}>
        <div className={s.copy}>
          <h2 id="tiers-title" className={s.h2} style={{ maxWidth: "20ch" }}>
            Three tiers per nomination.
          </h2>
          <p className={s.lede}>{TIERS_LEDE}</p>
        </div>
        <div className={s.tiers}>
          {TIER_PRICES.map((price) => {
            const copy = TIER_COPY[price.tier];
            return (
              <div key={price.tier} className={s.tier} data-tier={price.tier}>
                <div className={s.tierTop}>
                  <span className={s.tierLabel}>{TIER_LABEL[price.tier]}</span>
                  <span className={s.tierSlots}>{plural(price.slots, "slot", "slots")}</span>
                </div>
                <div className={s.tierPriceBlock}>
                  <span className={s.tierName}>{copy.name}</span>
                </div>
                <ul className={s.tierItems}>
                  {copy.items.map((item) => (
                    <li key={item} className={s.tierItem}>
                      <span className={s.tierBullet} aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <BriefLink className={`${s.btn} ${s.btnGhost} ${s.btnSmall} ${s.tierCta}`} tier={price.tier} surface={`tier_${price.tier}`}>
                  {copy.cta}
                </BriefLink>
              </div>
            );
          })}
        </div>
        <p className={s.note}>{TIERS_NOTE}</p>
      </div>
    </section>
  );
}

function Report() {
  return (
    <section className={s.section} aria-labelledby="report-title">
      <div className={s.wrap}>
        <div className={s.reportGrid}>
          <div className={s.copy}>
            <h2 id="report-title" className={s.h2} style={{ maxWidth: "16ch" }}>
              Numbers a media buyer would ask for.
            </h2>
            <p className={s.lede} style={{ maxWidth: "48ch" }}>
              You are buying a page, so we report it like one: impressions, effective CPM, clicks, days live. Weekly,
              from the public nomination page and post analytics on X.
            </p>
            <div className={s.example}>
              <span className={s.exampleLabel}>Worked example</span>
              <span className={s.exampleBody}>{REPORT_EXAMPLE}</span>
            </div>
          </div>
          <div className={s.metrics}>
            {METRICS.map((metric) => (
              <div key={metric.name} className={s.metric}>
                <span className={s.metricName}>{metric.name}</span>
                <span className={s.metricBody}>{metric.body}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Find() {
  return (
    <section id={FIND_SECTION_ID} className={s.band} aria-labelledby="find-title">
      <div className={`${s.wrap} ${s.findInner}`}>
        <div className={s.copy}>
          <h2 id="find-title" className={s.h2} style={{ maxWidth: "20ch" }}>
            Find the conversation that fits your brand.
          </h2>
          <p className={s.lede}>
            Pick the topics your customers care about, see which live nominations fit and what a sponsorship would
            reach. Or send a brief and we do the matching.
          </p>
        </div>
        <ol className={s.nextSteps}>
          {NEXT_STEPS.map((step) => (
            <li key={step.n} className={s.nextStep}>
              <span className={s.nextN}>{step.n}</span>
              <span className={s.nextTitle}>{step.title}</span>
              <span className={s.nextBody}>{step.body}</span>
            </li>
          ))}
        </ol>
        <div className={s.ctaRow} style={{ alignItems: "center" }}>
          <EstimateLink className={`${s.btn} ${s.btnPrimary}`} surface="find">
            Find a conversation that fits
          </EstimateLink>
          <BriefLink className={`${s.btn} ${s.btnGhost}`} surface="find">
            Request a sponsor brief
          </BriefLink>
          <a className={s.mailLink} href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Sponsor brief")}`}>
            {CONTACT_EMAIL}
          </a>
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
          Questions sponsors ask.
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

async function LiveBriefForm() {
  const nominations = await loadNominations();
  return <BriefForm nominations={nominations.slice(0, 24).map((n) => ({ guest: n.guest, show: n.show, href: n.href }))} />;
}

async function LiveEstimator() {
  const nominations = await loadNominations();
  return <EstimatorHost nominations={estimatePool(nominations)} topics={topicsOf(nominations)} />;
}

function Brief() {
  return (
    <section id={BRIEF_SECTION_ID} className={s.brief} aria-labelledby="brief-title">
      <div className={`${s.wrap} ${s.briefGrid}`}>
        <div className={s.briefCopy}>
          <p className={`${s.eyebrow} ${s.eyebrowCoral}`}>Sponsor brief</p>
          <h2 id="brief-title" className={s.h2}>
            {BRIEF.title}
          </h2>
          <p className={s.lede}>{BRIEF.lede}</p>
          <ul className={s.briefPoints}>
            <li>
              <span className={s.briefPointMark} aria-hidden="true" />
              Three to five live nominations that fit, with their votes and open slots.
            </li>
            <li>
              <span className={s.briefPointMark} aria-hidden="true" />
              Expected reach and effective CPM for each, at each tier.
            </li>
            <li>
              <span className={s.briefPointMark} aria-hidden="true" />
              Draft terms, written per nomination.
            </li>
          </ul>
          <p className={s.briefMail}>
            Prefer email?{" "}
            <a className={s.mailLink} href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Sponsor brief")}`}>
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
        {/* Until the live nominations are in, the same form without its suggestions. */}
        <Suspense fallback={<BriefForm nominations={[]} />}>
          <LiveBriefForm />
        </Suspense>
      </div>
    </section>
  );
}

export function SponsorsPage() {
  return (
    // `dark` on the root: the site footer reads its dark colours from a `.dark` ancestor,
    // so it is dark from the first byte, as on /for-hosts and /for-guests.
    <div className={`dark ${s.page}`} data-sponsors-page="">
      <PersonaNav signedIn={<Header />} />
      <main>
        <Hero />
        <Compare />
        <Proof />
        <Steps />
        <Suspense fallback={<Placements featured={null} loading />}>
          <LivePlacements />
        </Suspense>
        <Tiers />
        <Report />
        <Find />
        <Faq />
        <Brief />
      </main>
      <SiteFooter />
      {/* The estimator is a dialog over the page, opened from its links: nothing to hold. */}
      <Suspense>
        <LiveEstimator />
      </Suspense>
    </div>
  );
}
