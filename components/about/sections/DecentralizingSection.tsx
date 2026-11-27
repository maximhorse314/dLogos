import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { DecentralizingVisual } from "../illustrations/DecentralizingVisual";

export function DecentralizingSection() {
  return (
    <section id="decentralizing" className="pt-10 md:pt-[60px] pb-12 md:pb-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="max-w-[720px]">
          <Fade>
            <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
              The name
            </GoldText>
            <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] mb-6">
              <span className="text-dld-violet">d</span>ecentralizing the{" "}
              <span className="text-dld-violet">Logos</span>
            </h2>
          </Fade>
          <Fade delay={0.1}>
            <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
              <em>Logos</em> — the Greek root for reason, discourse, meaning itself. For millennia,
              the power to frame public conversation belonged to whoever controlled the podium:
              monarchs, editors, algorithms.
            </p>
          </Fade>
          <Fade delay={0.15}>
            <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
              d<em>Logos</em> distributes that power. When thousands of fans can nominate, vote, and
              rally around the conversations they need to hear, the logos stops being dictated from
              above. It emerges from the collective.
            </p>
          </Fade>
          <Fade delay={0.2}>
            <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-8">
              We let anyone champion a call for dialogue — while supporting the creators, speakers,
              and causes who also believe that more conversation, not less, is the path forward.
              Your voice alone is a comment. Your voices together are a signal no host can ignore.
            </p>
          </Fade>
          <Fade delay={0.25}>
            <DecentralizingVisual />
          </Fade>
        </div>
      </div>
    </section>
  );
}
