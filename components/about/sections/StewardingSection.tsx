import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { StewardingVisual } from "../illustrations/StewardingVisual";

export function StewardingSection() {
  return (
    <section id="stewarding" className="py-12 md:py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-12 items-center">
          <div>
            <Fade>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
                Our craft
              </GoldText>
              <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] max-w-[500px] mb-6">
                Stewarding the art of <em>dialogos</em>
              </h2>
            </Fade>
            <Fade delay={0.1}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                The ancient Greeks had a word for conversation conducted in good faith, with the aim
                of mutual understanding: <em>dialogos</em>. It meant &ldquo;meaning flowing
                through&rdquo; — not debate as combat, but discourse as a shared pursuit of clarity.
              </p>
            </Fade>
            <Fade delay={0.15}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                That art is under pressure. Algorithms reward provocation over nuance.
                AI-generated content floods every channel with volume, drowning signal in noise.
                Attention spans compress. The conversations with the highest stakes often never
                happen because no one builds the stage.
              </p>
            </Fade>
            <Fade delay={0.2}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                dLogos exists to steward <em>dialogos</em> into the digital age. We aggregate the
                scattered energy of audiences — the tweets, the Reddit threads, the group chat
                takes — and forge it into clear demand that hosts can act on. We give fans the
                infrastructure to collectively say: <em>this conversation needs to happen, and
                here&apos;s proof.</em>
              </p>
            </Fade>
            <Fade delay={0.25}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73]">
                Because the answer to bad speech was always more speech. And the answer to a
                fragmented attention economy is better coordination around the conversations that
                matter.
              </p>
            </Fade>
          </div>
          <Fade delay={0.15}>
            <div className="hidden md:block max-w-[280px]">
              <StewardingVisual />
            </div>
          </Fade>
        </div>
      </div>
    </section>
  );
}
