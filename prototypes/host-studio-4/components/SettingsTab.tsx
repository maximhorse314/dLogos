"use client";

import React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { STUDIO_SETTING_GROUPS } from "./studioLogic";
import { TabHeader } from "./TabHeader";
import { TeamCard } from "./TeamCard";
import { Toggle } from "./Toggle";
import type { StudioState } from "./useStudio";

interface SettingsTabProps {
  studio: StudioState;
}

/**
 * The room's own settings: who is on the team, and what reaches you. The
 * questions hosts ask about running the room live on their own tab now
 * (FaqsTab) — this tab is configuration, that one is reference, and neither
 * needed the other's scroll length.
 *
 * The switches are honest stubs: they hold their state for the session, say so
 * on screen, and describe exactly what each one would do.
 */
export function SettingsTab({ studio }: SettingsTabProps) {
  return (
    <div className="space-y-8">
      <TabHeader
        title="Settings"
        sub="What reaches you, and who on the team can see it."
      />

      {/* Team. Moved here in v4 from the Overview's setup card: who can reach
          what is a setting, and it was the one setting that lived somewhere
          else. Per-person access opens from each row. */}
      <TeamCard studio={studio} />

      {/* Settings */}
      {/* No heading of its own: the tab is Settings, and each group card
          names itself. A second "Settings" under the first read as an echo. */}
      <section data-settings-groups className="space-y-4">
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
                      <Toggle
                        on={on}
                        onToggle={() => studio.toggleSetting(s.id, s.label)}
                        label={s.label}
                        className="mt-0.5"
                        data-setting-toggle={s.id}
                        data-setting-on={on ? "true" : "false"}
                      />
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
          teammate&rsquo;s row in the Team card above.
        </p>
      </section>
    </div>
  );
}
