import { Check, ChevronRight, Copy } from "lucide-react";
import Button from "@/components/ui/atoms/button/Button";
import { buildChampionActions, countableChampionActions, doneChampionActions } from "@/lib/nomination/championHubLogic";
import type { ChampionHubData } from "../../_lib/championHub";
import { dialog, share } from "../primitives/delegated";
import { championShareSpec } from "./championCopy";
import { ChampionHubSection } from "./ChampionHubSection";

/**
 * The Champion Hub's rail card (it replaced the Rally Toolkit) — the server copy of
 * `ChampionHubCard` in `components/nomination/ChampionHub.tsx` — and `ChampionHubPart`,
 * the one-fan render of either Hub piece (the page, and `recoverVotedPart` for a vote
 * only the browser holds).
 */

export type ChampionHubPartName = "hub" | "hub-card";

/** Rail card → the Hub dialog, with its data and the entry point for `champion_hub_open`. */
export function openHubAttrs(data: ChampionHubData, surface: "rail_card" | "progress_banner") {
  return dialog("champion-hub", { hub: JSON.stringify(data), surface });
}

// ── The rail card ──────────────────────────────────────────────────────────

export function ChampionHubCard({ data }: { data: ChampionHubData }) {
  const actions = countableChampionActions(buildChampionActions(data.actionInput));
  const done = doneChampionActions(actions);

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
      <div className="space-y-4 p-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-dld-violet">Champion Hub</p>
          <p className="font-author text-lg font-semibold leading-snug text-gray-900 dark:text-white">
            {done.length} of {actions.length} ways to help done
          </p>
          <div className="flex gap-1 pt-0.5" aria-hidden="true">
            {actions.map((a) => (
              <span key={a.id} className={`h-1.5 flex-1 rounded-full ${a.done ? "bg-dld-violet" : "bg-gray-200 dark:bg-dld-white/10"}`} />
            ))}
          </div>
          <p className="pt-1 text-xs leading-snug text-gray-600 dark:text-gray-400">Every way to move this nomination, in one place.</p>
        </div>

        <div className="space-y-2.5">
          <Button variant="primary" size="sm" {...openHubAttrs(data, "rail_card")} className="h-10 w-full text-sm font-semibold shadow-none">
            Open Champion Hub
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="sm" {...share("copy_link", championShareSpec(data))} className="group/copy h-10 w-full text-sm">
            <Copy className="h-4 w-4 group-data-[copied=true]/copy:hidden" />
            <Check className="hidden h-4 w-4 group-data-[copied=true]/copy:block" />
            <span className="group-data-[copied=true]/copy:hidden">Copy your link</span>
            <span className="hidden group-data-[copied=true]/copy:inline">Link copied</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

/** One part for one fan — also what `recoverVotedPart` renders for a recovered vote. */
export function ChampionHubPart({ part, data }: { part: ChampionHubPartName; data: ChampionHubData }) {
  return part === "hub" ? <ChampionHubSection data={data} /> : <ChampionHubCard data={data} />;
}
