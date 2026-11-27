import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { PillarBlock } from "../primitives/PillarBlock";
import { SystemsVisual } from "../illustrations/SystemsVisual";

export function WhatWeBuildSection() {
  return (
    <section id="what-we-build" className="py-12 md:py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <Fade>
          <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
            What we build
          </GoldText>
          <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] max-w-[600px] mb-10">
            Dialogue infrastructure, end to end
          </h2>
        </Fade>
        <PillarBlock
          number="01"
          title="Demand aggregation"
          description="Fans nominate guests, vote on conversations, suggest questions and topics. Scattered interest across X, Reddit, and group chats becomes structured, visible demand — with proof attached."
          delay={0.1}
        />
        <PillarBlock
          number="02"
          title="Intelligence layer"
          description="AI-native analysis surfaces which conversations the zeitgeist actually needs right now: trending topics, emerging speaker pairings, and community-curated questions that go beyond 'who should be on the show.'"
          delay={0.15}
        />
        <PillarBlock
          number="03"
          title="Activation tools"
          description="Champions share campaigns, rally supporters, and pledge capital toward making conversations happen. Every action compounds: votes become social proof, social proof becomes momentum, momentum draws hosts in."
          delay={0.2}
        />
        <PillarBlock
          number="04"
          title="Creator and cause support"
          description="Pledges flow to speakers and beneficiaries tied to specific conversations. Sponsors back high-momentum cultural moments with clear value alignment. Hosts get verified demand data — not guesswork."
          delay={0.25}
        />
        <Fade delay={0.3}>
          <div className="mt-2">
            <SystemsVisual />
          </div>
        </Fade>
      </div>
    </section>
  );
}
