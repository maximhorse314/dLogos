import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { TimelineCard } from "../primitives/TimelineCard";
import { TimelineMural } from "../illustrations/TimelineMural";

const VIOLET = "#826BFF";

export function WhyDialogueSection() {
  return (
    <section id="why-dialogue" className="py-12 md:py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <Fade>
          <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
            Why dialogue
          </GoldText>
          <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] max-w-[600px] mb-3">
            Free civilizations were built on it
          </h2>
          <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] max-w-[560px] mb-10">
            Every era that expanded human freedom did so through better conversation — richer
            debate, wider access, more honest confrontation with complexity. The medium changes.
            The principle doesn&apos;t.
          </p>
          <p className="font-mono text-[11px] text-dld-violet/[0.53] mb-6 tracking-[0.5px]">
            Tap any era to expand &darr;
          </p>
        </Fade>
        <div className="max-w-[600px]">
          <TimelineCard
            era="Ancient Athens"
            insight="The agora turned dialogue into civic architecture. Citizens didn't just speak — they shaped law and philosophy face-to-face. Democracy was, literally, government by discussion."
            delay={0.1}
          />
          <TimelineCard
            era="The printing press"
            insight="Gutenberg decentralized knowledge. Within decades, the Reformation, the Scientific Revolution, and the Enlightenment followed. When more people could publish, more ideas could compete."
            delay={0.15}
          />
          <TimelineCard
            era="Coffee houses & salons"
            insight="17th-century London coffee houses were called 'penny universities.' For the price of a cup, anyone could join conversations that reshaped finance, science, and politics."
            delay={0.2}
          />
          <TimelineCard
            era="The long-form podcast era"
            insight="Three-hour conversations between thoughtful people became the dominant medium for ideas. Audiences proved they hunger for depth — they just lacked infrastructure to shape what gets discussed."
            delay={0.25}
          />
          <TimelineCard
            era="Now — Dialogue activism"
            insight="For the first time, fans and listeners can directly shape which conversations happen — not by shouting into algorithms, but by organizing real demand. Nominate the guests who need to be heard. Vote to build visible proof. Rally others to push a conversation past the tipping point. dLogos gives you the infrastructure to turn your conviction into a signal that hosts, speakers, and the culture at large can't ignore. The question isn't whether you have opinions about what conversations matter. You do. The question is whether those opinions ever reach the people who book the guests and set the agenda. Now they can."
            delay={0.3}
            isLast
            accentColor={VIOLET}
          />
        </div>
        <Fade delay={0.35}>
          <div className="mt-10">
            <TimelineMural />
          </div>
        </Fade>
      </div>
    </section>
  );
}
