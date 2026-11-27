"use client";

import React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { FaqAccordion } from "./FaqAccordion";
import { STUDIO_SETTING_GROUPS } from "./studioLogic";
import { ToolCostCard } from "./ToolCostCard";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface SettingsTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/**
 * The room's own settings, and the answers to the questions a host asks about
 * it: what the tools cost, what dLogos takes, who on the team sees what.
 *
 * Two FAQ documents sit here, and they are deliberately separate. "How the
 * money moves" is the FAN-facing answer sheet, reached from every summary card
 * on Pledges and surfaced here too; "Running the studio" is the host's own. Both
 * render through one accordion, so neither is retyped when the other changes.
 *
 * The switches are honest stubs: they hold their state for the session, say so
 * on screen, and describe exactly what each one would do.
 */
export function SettingsTab({ studio, onNavigate }: SettingsTabProps) {
  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Settings &amp; FAQs
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          What the tools cost, what reaches you, and the answers to the questions hosts ask us most.
        </p>
      </div>

      <ToolCostCard studio={studio} />

      {/* Settings */}
      <section data-settings-groups className="space-y-4">
        <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Settings
        </h3>

        <div className="space-y-4">
          {STUDIO_SETTING_GROUPS.map((g) => (
            <div
              key={g.id}
              data-settings-group={g.id}
              className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="font-author font-semibold text-gray-900 dark:text-white">{g.label}</div>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{g.note}</p>

              <ul className="mt-4 divide-y divide-gray-100 dark:divide-white/5">
                {g.items.map((s) => {
                  const on = studio.studioSettings[s.id] ?? false;
                  return (
                    <li key={s.id} className="flex items-start gap-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-gray-900 dark:text-white">{s.label}</div>
                        <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                          {s.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={s.label}
                        data-setting-toggle={s.id}
                        data-setting-on={on ? "true" : "false"}
                        onClick={() => studio.toggleSetting(s.id, s.label)}
                        className={`mt-0.5 flex h-6 w-11 flex-shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 ${
                          on ? "bg-dld-violet" : "bg-gray-200 dark:bg-white/15"
                        }`}
                      >
                        <span
                          className={`h-5 w-5 rounded-full bg-white transition-transform ${
                            on ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            data-settings-team
            onClick={() => onNavigate("overview")}
          >
            Set access per person
          </Button>
          <Button
            variant="secondary"
            size="sm"
            data-settings-export
            onClick={() => studio.exportFansCsv()}
          >
            Export your fan list
          </Button>
          <Button
            variant="secondary"
            size="sm"
            data-settings-support
            onClick={() =>
              toast.success("Message sent to your dLogos contact", {
                description: "Prototype: nothing leaves this page.",
              })
            }
          >
            Ask us something
          </Button>
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Settings are held for this session only and nothing here is enforced. Per-person access lives on each
          teammate&rsquo;s row in the Get set up card on your Overview.
        </p>
      </section>

      {/* FAQs */}
      <section data-studio-faq className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Running the studio
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            The questions hosts ask in the first week.
          </p>
        </div>
        <FaqAccordion entries={studio.data.studioFaq} name="studio" />
      </section>

      <section data-money-faq-section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            How the money moves
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            The same answers your fans get, so you and they are reading one document. Every summary card on
            Pledges &amp; causes lands on the matching answer.
          </p>
        </div>
        <FaqAccordion entries={studio.data.moneyFaq} name="money-settings" />
        <button
          type="button"
          data-settings-goto-pledges
          onClick={() => onNavigate("pledges")}
          className="text-sm font-medium text-dld-violet hover:underline"
        >
          See where the money stands →
        </button>
      </section>
    </div>
  );
}
