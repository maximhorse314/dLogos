/**
 * "Why dLogos" feature-card grid, cloned from delphi.ai's Why section: five
 * cards, one wide, each carrying an in-card product demo from ./FeatureDemos.
 */
import type { ReactNode } from "react";
// BookersDemo and PledgeInsightDemo are still exported by ./FeatureDemos; they
// are absent here only because their two cards are commented out below.
import { OmniDemandDemo, OrbitDemo } from "./FeatureDemos";
import { useReveal } from "./hooks";
import { ActionsDemo } from "./ActionsDemo";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";

interface RevealCardProps {
  title: string;
  body: string;
  wide?: boolean;
  children: ReactNode;
}

function RevealCard({ title, body, wide, children }: RevealCardProps) {
  const [ref, inView] = useReveal<HTMLDivElement>();
  const classes = [s.featureCard, wide ? s.featureCardWide : "", s.reveal, inView ? s.revealIn : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div ref={ref} className={classes}>
      <h3 className={s.cardTitle}>{title}</h3>
      <p className={s.featureBody}>{body}</p>
      <div className={s.featureDemo}>{children}</div>
    </div>
  );
}

export function WhySection() {
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  return (
    <section className={s.section} id="why">
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          <span className={s.eyebrow}>Why dLogos</span>
          <h2 className={s.sectionHead}>
            You are not the only person
            <br />
            <span className={s.mutedLine}>who wants this conversation.</span>
          </h2>
        </div>
        <div className={s.featureGrid}>
          <RevealCard
            title="Millions of people want to shape dialogue now"
            body="The same ask is scattered across social media, where nobody can count it. dLogos gives it one address and one public number."
          >
            <OmniDemandDemo />
          </RevealCard>
          <RevealCard
            title="Make the ask impossible to ignore."
            body="Vote, shape the questions, rally your people, boost the reach, pledge the money. All of it in public, on one page."
          >
            <ActionsDemo />
          </RevealCard>
          <RevealCard
            wide
            title="Every signal lands on one page"
            body="Audience demand stops being scattered across the Internet and becomes actionable for podcast hosts"
          >
            <OrbitDemo />
          </RevealCard>
          {/* <RevealCard
            title="Money, towards more discourse"
            body="Fans can boost a nomination today or pledge to the episode itself. Pledges are charged only if the episode airs. Nothing airs, nothing is charged."
          >
            <PledgeInsightDemo />
          </RevealCard>
          <RevealCard
            title="Demand, mapped before you book"
            body="Podcasters see who their audience is asking for, ranked by vote count. The next booking stops being a guess."
          >
            <BookersDemo />
          </RevealCard> */}
        </div>
      </div>
    </section>
  );
}
