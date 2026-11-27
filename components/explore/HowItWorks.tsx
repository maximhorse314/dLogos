"use client";

import { ArrowUp, Pencil, DollarSign, Users } from "lucide-react";
import { GlassCard } from "@/components/v3/V3Primitives";
import { Text } from "@/components/ui/atoms/typography/Text";

const STEPS = [
  { key: "vote", title: "Vote", desc: "Nominate guests you want to hear on your favorite podcasts.", Icon: ArrowUp, iconBg: "bg-dld-violet/[0.08]", iconColor: "text-dld-violet" },
  { key: "shape", title: "Shape", desc: "Add questions, suggest topics, and provide context for why the conversation matters.", Icon: Pencil, iconBg: "bg-dld-violet/[0.08]", iconColor: "text-dld-violet" },
  { key: "pledge", title: "Pledge", desc: "Put capital behind nominations to strengthen the demand signal hosts see.", Icon: DollarSign, iconBg: "bg-dld-gold2/[0.08]", iconColor: "text-dld-goldInk" },
  { key: "rally", title: "Rally", desc: "Share with friends and communities. The more fans rally, the higher it climbs.", Icon: Users, iconBg: "bg-dld-violet/[0.08]", iconColor: "text-dld-violet" },
];

export function HowItWorks() {
  return (
    <div className="mb-12">
      <div className="text-center mb-7">
        <div className="font-mono text-[10px] font-bold text-dld-violet uppercase tracking-[1.5px] mb-2">
          How it works
        </div>
        <Text variant="h4" className="font-bold text-gray-900 dark:text-white">
          From campaign to conversation
        </Text>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {STEPS.map((step, i) => (
          <GlassCard key={step.key} hover={false} className="text-center p-6 relative">
            {i < STEPS.length - 1 && (
              <div className="absolute top-1/2 -right-3 -translate-y-1/2 text-gray-200 dark:text-dld-white/10 text-lg hidden lg:block">
                →
              </div>
            )}
            <div className={`w-12 h-12 rounded-xl ${step.iconBg} flex items-center justify-center mx-auto mb-3.5`}>
              <step.Icon className={`w-6 h-6 ${step.iconColor}`} strokeWidth={2} />
            </div>
            <Text variant="bodyM" className="font-bold text-gray-900 dark:text-white mb-1.5">
              {step.title}
            </Text>
            <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 leading-relaxed">
              {step.desc}
            </Text>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
