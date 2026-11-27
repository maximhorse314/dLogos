import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { ValueCard } from "../primitives/ValueCard";
import { ValuesVisual } from "../illustrations/ValuesVisual";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";

export function MissionVisionValues() {
  return (
    <section id="mission-vision" className="py-12 md:py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
          <Fade>
            <div className="h-full" style={{ borderLeft: `3px solid ${VIOLET}`, paddingLeft: 24 }}>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-3 block">
                Mission
              </GoldText>
              <p className="font-author text-[22px] font-medium leading-[1.4] text-dld-white m-0">
                To catalyze valuable conversations.
              </p>
            </div>
          </Fade>
          <Fade delay={0.1}>
            <div className="h-full" style={{ borderLeft: `3px solid ${BRIGHT_PURPLE}`, paddingLeft: 24 }}>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-3 block">
                Vision
              </GoldText>
              <p className="font-author text-[22px] font-medium leading-[1.4] text-dld-white m-0">
                The infrastructure layer that transforms zeitgeist energy into timely dialogues and
                funding for causes.
              </p>
            </div>
          </Fade>
        </div>
        <Fade delay={0.15}>
          <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-5 block">
            Values
          </GoldText>
        </Fade>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <ValueCard
            icon="🍲"
            title="Potlucking"
            description="Every voice contributes to the feast of ideas. No one person holds the menu — the community shapes what gets served."
            delay={0.2}
          />
          <ValueCard
            icon="🧭"
            title="Intellectual humility"
            description="Curiosity over certainty. We champion those who admit 'I might be wrong' and build tools that reward genuine questions."
            delay={0.25}
          />
          <ValueCard
            icon="🗣️"
            title="Compassionate free speech"
            description="Open dialogue, grounded in respect. Freedom to speak authentically, paired with the responsibility to listen with genuine empathy."
            delay={0.3}
          />
        </div>
        <Fade delay={0.35}>
          <div className="mt-12">
            <ValuesVisual />
          </div>
        </Fade>
      </div>
    </section>
  );
}
