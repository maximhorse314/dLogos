"use client";

import React, { useState } from "react";
import {
  AudioLines, Check, Mail, Megaphone, Mic, NotebookPen, Plug, Podcast, Rss, Send, Table2,
} from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { LinkedIn } from "@/components/ui/atoms/icons/components/LinkedIn";
import { TikTok } from "@/components/ui/atoms/icons/components/TikTok";
import { X as XMark } from "@/components/ui/atoms/icons/components/X";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { initialsOf } from "./initials";
import { formatCount, integrationsByCategory } from "./studioLogic";
import { TabHeader } from "./TabHeader";
import { TabStats } from "./TabStats";
import { VoteWidgetSection } from "./VoteWidgetSection";
import type { IntegrationCategory } from "./types";
import type { StudioState } from "./useStudio";

interface IntegrationsTabProps {
  studio: StudioState;
}

/**
 * A mark per tool, keyed by INTEGRATION ID rather than by name — a display
 * rename must not silently orphan an icon back to initials.
 *
 * Where the platform is one the app already ships a brand atom for, that atom
 * is used. Everything else takes a lucide icon for what the tool DOES (a feed,
 * a mic, a mailer, a table), which is the same call StudioShell already makes
 * for Apple Podcasts: we host no third-party logo, so a semantic mark is
 * honest where a hand-drawn lookalike would not be.
 */
export const TOOL_MARKS: Record<string, React.ComponentType<{ className?: string }>> = {
  "int-simplecast": Rss,
  "int-spotify-creators": Mic,
  "int-spotify": AudioLines,
  "int-apple": Podcast,
  "int-x": XMark,
  "int-instagram": Instagram,
  "int-youtube": YouTube,
  "int-linkedin": LinkedIn,
  "int-tiktok": TikTok,
  "int-gmail": Mail,
  "int-resend": Send,
  "int-mailchimp": Megaphone,
  "int-notion": NotebookPen,
  "int-airtable": Table2,
};

/**
 * Which of the above are house brand ATOMS rather than lucide icons. The two
 * families are inked in opposite ways and the class for one BREAKS the other:
 * the atoms paint a hardcoded gold gradient as a `fill` presentation attribute
 * on their path, so they need `fill-current` to re-tint, while every lucide
 * icon is `fill="none"` with a stroked path — filling those paints each one as
 * a solid blob.
 */
export const BRAND_ATOM_IDS = new Set([
  "int-x", "int-instagram", "int-youtube", "int-linkedin", "int-tiktok",
]);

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
 * The tool's tile: its platform mark where we have one, its initials where we
 * do not. The monogram is kept as the FALLBACK rather than deleted — a tool
 * added without a TOOL_MARKS entry has to render something, and a blank tile
 * reads as a broken image.
 *
 * Height only, never width: the atoms have different viewBoxes (TikTok's is
 * 24x27), so setting both would distort them.
 */
function ToolMark({ id, name }: { id: string; name: string }) {
  const Mark = TOOL_MARKS[id];
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    words.length > 1 ? initialsOf(name) : Array.from(words[0] ?? name).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:text-gray-400 dark:ring-white/10">
      {Mark ? (
        <Mark
          className={`h-[18px] w-auto ${BRAND_ATOM_IDS.has(id) ? "[&_path]:fill-current" : ""}`}
        />
      ) : (
        <span className="font-author text-sm font-semibold tracking-[-0.02em]">{initials}</span>
      )}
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
      <TabHeader
        title="Integrations"
        sub="The tools you already run, wired to the studio so nothing is retyped."
        right={
          <TabStats
            stats={[
              { key: "tools", label: "Tools", value: formatCount(studio.integrations.length) },
              { key: "connected", label: "Connected", value: formatCount(connected) },
            ]}
          />
        }
      />

      {/* First among the tools, because it is the one integration that is
          entirely ours and the only one a host is sent here to finish. */}
      <VoteWidgetSection studio={studio} />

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
                className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
              >
                <ToolMark id={i.id} name={i.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{i.name}</span>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{i.detail}</p>
                </div>
                {/* The actionable state is the loud one: Connect is a violet
                    primary, Connected drops to the quiet chrome recipe. The
                    card itself stays uniform — a ring-2 violet outline per
                    connected card made the grid read as a wall of errors. */}
                <Button
                  variant={i.connected ? "secondary" : "primary"}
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
