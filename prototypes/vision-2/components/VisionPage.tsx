import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useReveal } from "@/prototypes/delphi-landing/components/hooks";
import s from "./vision.module.css";
import {
  BACKDROP,
  CHAOS,
  CONTACT_EMAIL,
  DEMAND,
  FOOT,
  FUNDS,
  HERO,
  LADDER,
  MANIFESTO_URL,
  MARKET,
  NAV,
  TEAM,
  TRACTION,
  VENN,
  WEDGE,
} from "./copy";
import { ChaosToOrder } from "./ChaosToOrder";
import { DialogueField } from "./DialogueField";
import { GrowthChart } from "./GrowthChart";
import { HeroTeaser } from "./HeroTeaser";
import { RippleSection } from "./RippleSection";
import { SafeTweet } from "./Tweets";
import { VennSection } from "./VennSection";

/**
 * The dLogos vision page, for investors and advisors. Dark-locked on the
 * app's ratified dark palette (vision.module.css), Author display face, the
 * five participant marks as its visual grammar. Reads as the argument:
 * the field (a story of who takes part) -> why now (the eras of media) ->
 * the demand that is already out there -> the discourse market as a
 * category -> how it works -> what has happened -> the market -> the wedge
 * -> the ask -> the people -> the demo -> the ripple.
 *
 * Self-contained on purpose: no app nav, no engage provider, no analytics.
 * Links go to the real /explore, the manifesto, and Ankit's email.
 */

const MAILTO = `mailto:${CONTACT_EMAIL}`;

export function VisionPage() {
  // Two body overrides for the life of the page, both restored on unmount.
  // 1. The page is dark; without this the body's own background shows through
  //    on overscroll as a white flash.
  // 2. global.css gives <body> `overflow-x: hidden`, which makes body a scroll
  //    container that never scrolls, so a `position: sticky` frame inside it
  //    sticks to body's box (which moves with the page) instead of the
  //    viewport, and the pinned field scrolls straight past. The root clips
  //    its own horizontal overflow, so body can be released here.
  useEffect(() => {
    const { backgroundColor, overflowX, overflowY } = document.body.style;
    document.body.style.backgroundColor = "#0e0b16";
    document.body.style.overflowX = "visible";
    document.body.style.overflowY = "visible";
    return () => {
      document.body.style.backgroundColor = backgroundColor;
      document.body.style.overflowX = overflowX;
      document.body.style.overflowY = overflowY;
    };
  }, []);

  return (
    <div className={`dark ${s.root}`}>
      <header className={s.bar}>
        <div className={s.barInner}>
          <Link href="/" className={s.wordmark}>
            dLogos
          </Link>
          <nav className={s.barLinks} aria-label="Primary">
            <Link href="/explore">{NAV.explore}</Link>
            <a href={MAILTO}>{NAV.contact}</a>
          </nav>
        </div>
      </header>

      <DialogueField
        hero={
          <div className={`${s.fieldCard} ${s.fieldCardIn} ${s.fieldCardHero}`}>
            <HeroTeaser />
            <h1 className={s.h1}>{HERO.title}</h1>
            <p className={s.lede}>{HERO.lede}</p>
            <div className={s.ctaRow}>
              <Link href="/explore" className={s.btnPrimary}>
                {NAV.explore}
              </Link>
              <a href={MAILTO} className={s.btnGhost}>
                {NAV.contact}
              </a>
            </div>
            <p className={s.srOnly}>{HERO.fieldLabel}</p>
          </div>
        }
      />

      {/* Why now: the eras of media, from the manifesto. */}
      <Section>
        <h2 className={s.h2}>{BACKDROP.title}</h2>
        <div className={s.eras}>
          {BACKDROP.eras.map((era, i) => (
            <div key={era.name} className={`${s.era} ${i === BACKDROP.eras.length - 1 ? s.eraNow : ""}`}>
              <span className={s.eraOrb} aria-hidden="true" />
              <span className={s.eraName}>{era.name}</span>
              <span className={s.eraYears}>{era.years}</span>
              <p className={s.eraLine}>{era.line}</p>
            </div>
          ))}
        </div>
        <div className={s.prose}>
          {BACKDROP.body.map((p) => (
            <p key={p.slice(0, 24)}>{p}</p>
          ))}
          <a href={MANIFESTO_URL} className={s.textLink} target="_blank" rel="noreferrer">
            {BACKDROP.link}
          </a>
        </div>
      </Section>

      {/* The problem: the demand exists and scatters. */}
      <Section tint>
        <div className={s.split}>
          <div>
            <h2 className={s.h2}>{DEMAND.title}</h2>
            <p className={s.sub}>{DEMAND.sub}</p>
            <ul className={s.proofList}>
              {DEMAND.proof.map((row) => (
                <li key={row.amount} className={s.proofRow}>
                  <span className={s.proofAmount}>{row.amount}</span>
                  <span className={s.proofText}>{row.text}</span>
                </li>
              ))}
            </ul>
            <p className={s.source}>{DEMAND.source}</p>
          </div>
          <div className={s.tweets}>
            {DEMAND.tweets.map((t) => (
              <div key={t.id} className={s.tweet}>
                <SafeTweet id={t.id} />
                <span className={s.tweetNote}>{t.note}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* The solution as a category. */}
      <Section>
        <h2 className={s.h2}>{VENN.title}</h2>
        <p className={s.sub}>{VENN.sub}</p>
        <VennSection />
      </Section>

      <Section tint>
        <h2 className={s.h2}>{LADDER.title}</h2>
        <p className={s.sub}>{LADDER.sub}</p>
        <div className={s.ladder}>
          {LADDER.rungs.map((rung, i) => (
            <div key={rung.name} className={s.rungGroup}>
              {i > 0 && (
                <div className={s.rungArrow} aria-hidden="true">
                  <BlinkerArrow size="md" tone="gold" delay={i * 240} />
                </div>
              )}
              <div className={s.rung}>
                <span className={s.rungName}>{rung.name}</span>
                <p className={s.rungBody}>{rung.body}</p>
                <span className={s.rungTag}>{rung.tag}</span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <h2 className={s.h2}>{TRACTION.title}</h2>
        <div className={s.stats}>
          {TRACTION.stats.map((st) => (
            <div key={st.label} className={s.stat}>
              <span className={s.statNum}>{st.num}</span>
              <span className={s.statLabel}>{st.label}</span>
            </div>
          ))}
        </div>
        <p className={s.source}>{TRACTION.source}</p>
        <div className={s.totals}>
          <span className={s.totalsLabel}>{TRACTION.totals.label}</span>
          <div className={s.totalsRow}>
            {TRACTION.totals.items.map((it) => (
              <div key={it.label} className={s.total}>
                <span className={s.totalNum}>{it.num}</span>
                <span className={s.totalLabel}>{it.label}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section tint>
        <div className={s.split}>
          <div>
            <h2 className={s.h2}>{MARKET.title}</h2>
            <p className={s.sub}>{MARKET.sub}</p>
            <div className={s.figures}>
              {MARKET.figures.map((f) => (
                <div key={f.num} className={s.figure}>
                  <span className={s.figureNum}>{f.num}</span>
                  <span className={s.figureLabel}>{f.label}</span>
                </div>
              ))}
            </div>
            <p className={s.source}>{MARKET.source}</p>
          </div>
          <GrowthChart />
        </div>
      </Section>

      <Section>
        <h2 className={s.h2}>{WEDGE.title}</h2>
        <p className={s.sub}>{WEDGE.sub}</p>
        <div className={s.moats}>
          {WEDGE.moats.map((m) => (
            <div key={m.title} className={s.moat}>
              <h3 className={s.moatTitle}>{m.title}</h3>
              <p className={s.moatBody}>{m.body}</p>
            </div>
          ))}
        </div>
        <p className={s.source}>{WEDGE.source}</p>
      </Section>

      {/* The ask. */}
      <Section tint>
        <h2 className={s.h2}>{FUNDS.title}</h2>
        <p className={s.sub}>{FUNDS.sub}</p>
        <div className={s.funds}>
          <div className={s.allocation}>
            {FUNDS.allocation.map((a) => (
              <div key={a.label} className={s.alloc} style={{ "--pct": a.pct } as React.CSSProperties}>
                <div className={s.allocHead}>
                  <span className={s.allocPct}>{a.pct}%</span>
                  <span className={s.allocLabel}>{a.label}</span>
                  <span className={s.allocAmount}>{a.amount}</span>
                </div>
                <div className={s.allocTrack}>
                  <span className={s.allocFill} />
                </div>
              </div>
            ))}
          </div>
          <div className={s.milestones}>
            <span className={s.milestonesLabel}>{FUNDS.milestonesLabel}</span>
            <ul className={s.milestoneList}>
              {FUNDS.milestones.map((m) => (
                <li key={m.label} className={s.milestone}>
                  <span className={s.milestoneNum}>{m.num}</span>
                  <span className={s.milestoneLabel}>{m.label}</span>
                </li>
              ))}
            </ul>
            <p className={s.milestoneAfter}>{FUNDS.after}</p>
          </div>
        </div>
        <div className={s.beliefs}>
          <span className={s.beliefsLabel}>{FUNDS.beliefsLabel}</span>
          <ol className={s.beliefList}>
            {FUNDS.beliefs.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ol>
        </div>
        <p className={s.source}>{FUNDS.source}</p>
      </Section>

      <Section>
        <h2 className={s.h2}>{TEAM.title}</h2>
        <div className={s.founders}>
          {TEAM.founders.map((f) => (
            <div key={f.name} className={s.founder}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={s.founderPhoto} src={f.photo} alt={f.name} width={96} height={96} loading="lazy" />
              <div>
                <div className={s.founderName}>{f.name}</div>
                <div className={s.founderRole}>{f.role}</div>
                <ul className={s.founderLines}>
                  {f.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
        <div className={s.crew}>
          <span className={s.crewLabel}>{TEAM.crewLabel}</span>
          {TEAM.crew.map(([name, role]) => (
            <span key={name}>
              <b>{name}</b> {role}
            </span>
          ))}
        </div>
        <div className={s.crew}>
          <span className={s.crewLabel}>{TEAM.advisorsLabel}</span>
          {TEAM.advisors.map(([name, org]) => (
            <span key={name}>
              <b>{name}</b> {org}
            </span>
          ))}
        </div>
      </Section>

      {/* The demo: chaos into order. */}
      <Section tint>
        <div className={s.chaosHead}>
          <h2 className={s.h2}>{CHAOS.title}</h2>
          <p className={s.sub}>{CHAOS.sub}</p>
        </div>
        <ChaosToOrder />
      </Section>

      <RippleSection />

      <footer className={`${s.container} ${s.foot}`}>
        <span>
          {FOOT.brand} <span className={s.footSep} aria-hidden="true" /> {FOOT.site}{" "}
          <span className={s.footSep} aria-hidden="true" /> <a href={MAILTO}>{CONTACT_EMAIL}</a>
        </span>
        <span>{FOOT.note}</span>
      </footer>
    </div>
  );
}

function Section({ children, tint }: { children: ReactNode; tint?: boolean }) {
  const [ref, inView] = useReveal<HTMLDivElement>(0.08);
  return (
    <section className={`${s.section} ${tint ? s.sectionTint : ""}`}>
      <div ref={ref} className={`${s.container} ${s.reveal} ${inView ? s.revealIn : ""}`}>
        {children}
      </div>
    </section>
  );
}
