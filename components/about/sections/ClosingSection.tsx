import Link from "next/link";
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { ClosingVisual } from "../illustrations/ClosingVisual";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";

export function ClosingSection() {
  return (
    <section id="closing" className="pt-12 md:pt-20 pb-16 md:pb-[100px]">
      <div className="max-w-[700px] mx-auto px-6 text-center">
        <Fade>
          <h2 className="font-author text-[clamp(28px,4.5vw,40px)] font-bold text-dld-white leading-[1.15] mx-auto mb-6">
            Great civilizations were built on dialogue.
            <br />
            <GoldText>We&apos;re restoring that infrastructure</GoldText> for the age of AI.
          </h2>
        </Fade>
        <Fade delay={0.1}>
          <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] max-w-[560px] mx-auto mb-10">
            The conversations that need to happen won&apos;t schedule themselves. dLogos gives
            fans, hosts, and organizations the tools to coordinate around what matters — before
            the window closes.
          </p>
        </Fade>
        <Fade delay={0.15}>
          <ClosingVisual />
        </Fade>
        <Fade delay={0.2}>
          <div className="flex gap-4 justify-center flex-wrap mt-10">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-author text-[15px] font-bold text-white no-underline transition-all duration-200 hover:-translate-y-0.5"
              style={{
                background: `linear-gradient(135deg, ${VIOLET}, ${BRIGHT_PURPLE})`,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.boxShadow = `0 8px 24px ${VIOLET}44`;
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.boxShadow = "none";
              }}
            >
              Shape a conversation &rarr;
            </Link>
          </div>
        </Fade>
      </div>
    </section>
  );
}
