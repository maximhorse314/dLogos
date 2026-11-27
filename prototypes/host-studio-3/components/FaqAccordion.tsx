"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { FaqEntry } from "./types";

interface FaqAccordionProps {
  entries: FaqEntry[];
  /** Which entry to open on arrival. Set by whichever control was clicked. */
  initialOpenId?: string | null;
  /** Distinguishes two accordions on one screen in the DOM. */
  name: string;
}

/**
 * One accordion, two documents. The money FAQ is the fan-facing answer sheet
 * and the studio FAQ is how this room works; they are different prose, and
 * rendering them through one component is what keeps either from being retyped
 * when the other changes.
 */
export function FaqAccordion({ entries, initialOpenId = null, name }: FaqAccordionProps) {
  const [open, setOpen] = useState<string | null>(initialOpenId);

  return (
    <div
      data-faq-accordion={name}
      className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
    >
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {entries.map((f) => {
          const isOpen = open === f.id;
          return (
            <li key={f.id} data-faq-entry={f.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                data-faq-toggle={f.id}
                onClick={() => setOpen(isOpen ? null : f.id)}
                className="flex w-full items-start gap-3 px-5 py-4 text-left"
              >
                <span className="font-author min-w-0 flex-1 font-semibold text-gray-900 dark:text-white">
                  {f.question}
                </span>
                {isOpen ? (
                  <ChevronUp className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
                ) : (
                  <ChevronDown className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
                )}
              </button>
              {isOpen && (
                <div data-faq-answer={f.id} className="space-y-2 px-5 pb-5">
                  {f.answer.map((p) => (
                    <p key={p} className="text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                      {p}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
