"use client";

import React, { useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import type { TopicData, TopicFAQItem } from "./types";

function FAQRow({ item, index }: { item: TopicFAQItem; index: number }) {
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
          <span className="font-mono text-xs tabular-nums text-neutral-500">0{index + 1}</span>
          <span className="text-base font-semibold text-neutral-900 dark:text-white">{item.q}</span>
        </div>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 text-neutral-500 transition-transform ${open ? "rotate-180" : ""}`}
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

interface TopicFAQSectionProps {
  data: TopicData;
}

export function TopicFAQSection({ data }: TopicFAQSectionProps) {
  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        <HelpCircle className="h-3.5 w-3.5" />
        FAQ
      </div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        How this works.
      </h2>
      <div className="mt-5 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/40">
        {data.faq.map((item, i) => (
          <FAQRow key={item.q} item={item} index={i} />
        ))}
      </div>
    </section>
  );
}
