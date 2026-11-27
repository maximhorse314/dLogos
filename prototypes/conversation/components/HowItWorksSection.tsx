import React from "react";
import { CalendarCheck, ListChecks, Vote } from "lucide-react";
import { SectionShell } from "./SectionShell";

const STEPS = [
  {
    icon: Vote,
    title: "Vote",
    body: "Signatures make the demand undeniable — hosts and both guests see exactly how many people want this conversation.",
  },
  {
    icon: ListChecks,
    title: "Shape",
    body: "The top-voted topics, questions, and venue calls travel with the nomination to whichever host books it.",
  },
  {
    icon: CalendarCheck,
    title: "It happens",
    body: "A host accepts, the episode gets scheduled, and everyone who voted hears about it first.",
  },
];

export function HowItWorksSection() {
  return (
    <SectionShell
      kicker="The mechanics"
      title="How conversation nominations work"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, i) => (
          <div
            key={step.title}
            className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20">
                <step.icon className="h-4 w-4" aria-hidden />
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400 dark:text-gray-600">
                Step {i + 1}
              </div>
            </div>
            <div className="font-author mt-3 text-lg font-bold text-gray-900 dark:text-white">{step.title}</div>
            <p className="font-dm-sans mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              {step.body}
            </p>
          </div>
        ))}
      </div>
    </SectionShell>
  );
}
