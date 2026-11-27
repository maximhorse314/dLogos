"use client";

import React, { useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";

interface FAQItem {
  q: string;
  a: string;
}

const FAQ_ITEMS: FAQItem[] = [
  {
    q: "What happens if the debate never actually airs?",
    a: "If no podcast host accepts and the debate doesn't happen, every stake is refunded in full to the original backer's payment method, minus any non-refundable Stripe processing fees. You don't lose your principal because a host didn't show up.",
  },
  {
    q: "Who decides who wins?",
    a: "The podcast host who accepts the debate is the sole judge. Once the debate finishes taping, the host publishes their verdict, and that triggers the pot's automatic distribution to winning backers, the beneficiary, the host, and the platform.",
  },
  {
    q: "Do backers get anything besides a potential payout?",
    a: "Yes. Backers get first access — early-window playback of the debate episode before it goes public, plus a backer-only post-debate thread with the speakers and host. Your stake also signals to hosts which debates are worth saying yes to.",
  },
];

function FAQItemRow({ item, index }: { item: FAQItem; index: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden border-b border-neutral-200 last:border-b-0 dark:border-neutral-900">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition hover:bg-neutral-100 dark:hover:bg-neutral-900/40"
        aria-expanded={open}
      >
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-xs text-neutral-500 tabular-nums">
            0{index + 1}
          </span>
          <span className="text-base font-semibold text-neutral-900 dark:text-white">
            {item.q}
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 text-neutral-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open && (
        <div className="px-4 pb-5 pl-12 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
          {item.a}
        </div>
      )}
    </div>
  );
}

export function FAQSection() {
  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        <HelpCircle className="h-3.5 w-3.5" />
        FAQ
      </div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        How this works.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Three quick answers before you put money on a side.
      </p>

      <div className="mt-5 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/40">
        {FAQ_ITEMS.map((item, i) => (
          <FAQItemRow key={item.q} item={item} index={i} />
        ))}
      </div>
    </section>
  );
}
