import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { HeroVisual } from "../illustrations/HeroVisual";

export function AboutHero() {
  return (
    <section id="hero" className="pt-24 md:pt-[120px] pb-12 md:pb-20 px-6 text-center">
      <Fade>
        <h1 className="font-author text-[clamp(36px,6vw,66px)] font-bold text-dld-white leading-[1.08] mx-auto mb-6 max-w-[800px]">
          Infrastructure for <GoldText>dialogue activism</GoldText>
        </h1>
      </Fade>
      <Fade delay={0.1}>
        <p className="font-dm-sans text-[clamp(17px,2.2vw,20px)] leading-relaxed text-dld-white/[0.73] max-w-[640px] mx-auto mb-12">
          We&apos;re building the coordination layer that turns scattered audience demand into
          conversations that move culture forward. Fans shape which dialogues happen. Hosts act on
          real signal. Society gets the conversations it actually needs.
        </p>
      </Fade>
      <Fade delay={0.2}>
        <HeroVisual />
      </Fade>
    </section>
  );
}
