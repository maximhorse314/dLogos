import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { GlassCard, GoldRingAvatar } from "@/components/v3/V3Primitives";

const founders = [
  {
    name: "Ankit",
    role: "Co-founder & CEO",
    bio: "Leads product, engineering, design, operations, and fundraising.",
  },
  {
    name: "Brian Lowenstein",
    role: "Co-founder & COO",
    bio: "Leads go-to-market, podcaster relationships, partnerships, and brand.",
  },
];

export function TeamSection() {
  return (
    <section className="py-12 md:py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <Fade>
          <div className="text-center mb-10">
            <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
              The team
            </GoldText>
          </div>
        </Fade>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-[640px] mx-auto">
          {founders.map((founder, i) => (
            <Fade key={founder.name} delay={0.1 + i * 0.1}>
              <GlassCard className="p-6 !bg-dld-white/[0.03] !border-dld-white/10">
                <div className="flex items-center gap-4 mb-3">
                  <GoldRingAvatar name={founder.name} size="lg" />
                  <div>
                    <h4 className="font-author text-lg font-bold text-dld-white leading-tight">
                      {founder.name}
                    </h4>
                    <p className="font-mono text-[11px] text-dld-violet/70 tracking-wide">
                      {founder.role}
                    </p>
                  </div>
                </div>
                <p className="font-dm-sans text-sm leading-relaxed text-dld-white/60 m-0">
                  {founder.bio}
                </p>
              </GlassCard>
            </Fade>
          ))}
        </div>
      </div>
    </section>
  );
}
