import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useReveal } from "@/prototypes/delphi-landing/components/hooks";
import s from "./vision.module.css";
import { CLOSING, CONTACT_EMAIL, FOOT, HERO, LADDER, MARKET, NAV, TEAM, TRACTION, WEDGE } from "./copy";
import { DialogueField } from "./DialogueField";

/**
 * The dLogos vision page, for investors and advisors. Dark-locked on the
 * app's ratified dark palette (vision.module.css), Author display face, the
 * five participant marks as its visual grammar. Reads top to bottom as the
 * deck's argument: the pairing, the field around it, what a fan can do and
 * what it costs, what has happened so far, the market, the wedge, the people,
 * the ask.
 *
 * Self-contained on purpose: no app nav, no engage provider, no analytics.
 * Links go to the real /explore and to Ankit's email.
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

      <Section>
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

      <Section tint>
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

      <Section>
        <div className={s.split}>
          <div>
            <h2 className={s.h2}>{MARKET.title}</h2>
            <p className={s.sub}>{MARKET.sub}</p>
            <p className={s.source}>{MARKET.source}</p>
          </div>
          <div className={s.figures}>
            {MARKET.figures.map((f) => (
              <div key={f.num} className={s.figure}>
                <span className={s.figureNum}>{f.num}</span>
                <span className={s.figureLabel}>{f.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className={s.proof}>
          <h3 className={s.h3}>{MARKET.proofTitle}</h3>
          <ul className={s.proofList}>
            {MARKET.proof.map((row) => (
              <li key={row.amount} className={s.proofRow}>
                <span className={s.proofAmount}>{row.amount}</span>
                <span className={s.proofText}>{row.text}</span>
              </li>
            ))}
          </ul>
          <p className={s.source}>{MARKET.proofSource}</p>
        </div>
      </Section>

      <Section tint>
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

      <section className={s.band}>
        <div className={s.container}>
          <h2 className={s.bandTitle}>{CLOSING.title}</h2>
          <p className={s.bandSub}>{CLOSING.sub}</p>
          <div className={s.ctaRow}>
            <a href={MAILTO} className={s.btnPrimary}>
              {NAV.contact}
            </a>
            <Link href="/explore" className={s.btnGhost}>
              {NAV.explore}
            </Link>
          </div>
        </div>
      </section>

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
