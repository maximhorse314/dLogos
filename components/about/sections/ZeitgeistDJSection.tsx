import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { ZeitgeistDJVisual } from "../illustrations/ZeitgeistDJVisual";

export function ZeitgeistDJSection() {
  return (
    <section id="zeitgeist-dj" className="py-12 md:py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-12 items-center">
          <Fade delay={0.05}>
            <div className="max-w-[200px] mx-auto md:max-w-[280px] md:mx-0">
              <ZeitgeistDJVisual />
            </div>
          </Fade>
          <div>
            <Fade>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
                Our ethos
              </GoldText>
              <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] mb-6">
                Zeitgeist DJs
              </h2>
            </Fade>
            <Fade delay={0.1}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                A DJ reads the room, senses what&apos;s rising, and puts the right track on at the
                right moment. We do the same with conversations.
              </p>
            </Fade>
            <Fade delay={0.15}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                Our AI tools monitor where cultural attention is concentrating. Our community
                curates which conversations deserve that attention. And our platform gives anyone —
                fans, speakers, organizations — the infrastructure to make those conversations real
                before the window closes.
              </p>
            </Fade>
            <Fade delay={0.2}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73]">
                We don&apos;t tell people what to care about. We make visible what they already care
                about, then give them a way to act together. The DJ doesn&apos;t write the music.
                The DJ makes sure the right song reaches the right room at the right time.
              </p>
            </Fade>
          </div>
        </div>
      </div>
    </section>
  );
}
