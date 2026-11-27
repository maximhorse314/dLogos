"use client";

import React, { useState } from "react";
import { Check, Plug } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import { integrationsByCategory } from "./studioLogic";
import type { IntegrationCategory } from "./types";
import type { StudioState } from "./useStudio";

interface IntegrationsTabProps {
  studio: StudioState;
}

/**
 * What each category is FOR, in the host's terms rather than ours. A heading
 * with no explanation makes the reader guess why Spotify appears twice.
 */
const CATEGORY_NOTE: Record<IntegrationCategory, string> = {
  Hosting: "Where the feed lives. Connecting it is what keeps the episode list here current.",
  Listening: "Where people press play. Plays and reviews sit next to the votes rather than in another tab.",
  Social: "Where the show already posts. We schedule into it and count what comes back.",
  Outreach: "How messages leave. Guest outreach and fan messages go out from your address, not ours.",
  Records: "Where your team plans. The pipeline mirrors into the doc a producer already has open.",
};

/**
 * Monogram tile. We host no third-party logo, so a tool is a mark made of its
 * own initials — the same rule the sponsor cards follow. initialsOf() takes
 * first+last word initials, which leaves a one-word name like "Notion" with a
 * single thin letter, so single-word names take their first two characters.
 */
function ToolMark({ name }: { name: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const mark =
    words.length > 1 ? initialsOf(name) : Array.from(words[0] ?? name).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
      <span className="font-author text-sm font-semibold tracking-[-0.02em] text-gray-500 dark:text-gray-400">
        {mark}
      </span>
    </div>
  );
}

/**
 * The tools the show already runs, and the ones it could.
 *
 * Connected state is real session state (studio.integrations), so a tool
 * connected here is still connected after a tab switch. Nothing authorises an
 * account and nothing is read: the label says so rather than implying a live
 * link the prototype cannot make.
 */
export function IntegrationsTab({ studio }: IntegrationsTabProps) {
  const [wanted, setWanted] = useState("");

  const groups = integrationsByCategory(studio.integrations);
  const connected = studio.integrations.filter((i) => i.connected).length;

  const submitRequest = () => {
    if (studio.requestIntegration(wanted)) setWanted("");
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Integrations
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            The tools you already run, wired to the studio so nothing is retyped.
          </p>
        </div>
        <span
          data-integrations-connected
          className="font-mono rounded-full border border-gray-200 px-2.5 py-1 text-[11px] tabular-nums text-gray-500 dark:border-white/10 dark:text-gray-400"
        >
          {connected} of {studio.integrations.length} connected
        </span>
      </div>

      {groups.map((group) => (
        <section key={group.category} data-integration-group={group.category} className="space-y-3">
          <div>
            <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
              {group.category}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{CATEGORY_NOTE[group.category]}</p>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {group.items.map((i) => (
              <div
                key={i.id}
                data-integration={i.id}
                data-integration-connected={i.connected ? "true" : "false"}
                className={`flex items-start gap-3 rounded-xl border bg-white p-4 dark:bg-gray-900 ${
                  i.connected ? "border-transparent ring-2 ring-dld-violet" : "border-gray-200 dark:border-white/10"
                }`}
              >
                <ToolMark name={i.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{i.name}</span>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{i.detail}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  data-integration-toggle={i.id}
                  onClick={() => studio.toggleIntegration(i.id)}
                  className="flex-shrink-0"
                >
                  {i.connected ? (
                    <>
                      <Check className="mr-1.5 h-3.5 w-3.5" /> Connected
                    </>
                  ) : (
                    "Connect"
                  )}
                </Button>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* `relative` contains the .sr-only label below, which is
          position:absolute with no offsets and would otherwise stretch the
          document's scroll height (see PageTab.tsx). */}
      <section className="relative rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20">
            <Plug className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              Something missing?
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Name the tool your show runs on. We build the ones that get asked for most.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="integration-request">
                Tool you want connected
              </label>
              <input
                id="integration-request"
                data-integration-request
                type="text"
                value={wanted}
                onChange={(e) => setWanted(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitRequest();
                  }
                }}
                placeholder="Descript, Riverside, Buzzsprout…"
                className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
              />
              <Button size="sm" data-integration-request-submit onClick={submitRequest}>
                Request it
              </Button>
            </div>
          </div>
        </div>
      </section>

      <p className="text-[11px] text-gray-400 dark:text-gray-500">
        Illustrative. Connecting here authorises no account and reads no data.
      </p>
    </div>
  );
}
