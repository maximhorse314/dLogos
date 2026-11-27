"use client";

import React from "react";
import { Activity, Target, Users } from "lucide-react";
import { formatUsd } from "./deckLogic";
import { friendActivity } from "./data";
import type { MatchDecision, MatchItem, MatchTally } from "./types";

interface MatchSidePanelsProps {
  tally: MatchTally;
  decisions: MatchDecision[];
  deck: MatchItem[];
  done: number;
  size: number;
  onUndo: () => void;
}

const ACTION_DOT: Record<MatchDecision["action"], string> = {
  vote: "bg-dld-violet",
  allIn: "bg-dld-gold2",
  save: "bg-teal-400",
  skip: "bg-gray-300 dark:bg-dld-white/20",
};

function Panel({ title, icon: Icon, meta, children }: {
  title: string;
  icon: typeof Target;
  meta?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-gray-200 p-4 dark:border-dld-white/10">
      <h2 className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400 dark:text-gray-600">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {title}
        {meta && <span className="ml-auto normal-case tracking-normal">{meta}</span>}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function MatchSidePanels({
  tally,
  decisions,
  deck,
  done,
  size,
  onUndo,
}: MatchSidePanelsProps) {
  const lastIndex = decisions.length - 1;
  const itemFor = (id: string) => deck.find((d) => d.id === id);

  return (
    // Above the deck stage so a card flung right can never paint over it.
    <aside className="relative z-10 hidden flex-col gap-4 xl:flex">
      <Panel title="Today's run" icon={Target} meta={`${done} of ${size}`}>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">
              {tally.voted}
            </div>
            <div className="text-[10px] text-gray-500 dark:text-gray-500">Voted</div>
          </div>
          <div>
            <div className="text-lg font-bold tabular-nums text-dld-gold2">
              {formatUsd(tally.pledgedUsd)}
            </div>
            <div className="text-[10px] text-gray-500 dark:text-gray-500">Pledged</div>
          </div>
          <div>
            <div className="text-lg font-bold tabular-nums text-teal-500">{tally.saved}</div>
            <div className="text-[10px] text-gray-500 dark:text-gray-500">Saved</div>
          </div>
        </div>
      </Panel>

      <Panel title="Your calls" icon={Activity}>
        {decisions.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-500">
            Nothing yet. Swipe right on the ones you&rsquo;d actually listen to — the deck learns fast.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {decisions
              .map((decision, i) => ({ decision, i }))
              .reverse()
              .map(({ decision, i }) => {
                const item = itemFor(decision.itemId);
                if (!item) return null;
                return (
                  <li key={`${decision.itemId}-${i}`} className="flex items-center gap-2 text-[11px]">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${ACTION_DOT[decision.action]}`}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-gray-400">
                      {item.speaker.name}
                      <span className="text-gray-400 dark:text-gray-600"> × {item.show.host}</span>
                      {decision.pledgedUsd > 0 && (
                        <span className="text-dld-gold2"> · ${decision.pledgedUsd}</span>
                      )}
                    </span>
                    {i === lastIndex && (
                      <button
                        type="button"
                        onClick={onUndo}
                        className="shrink-0 text-[11px] font-medium text-dld-violet hover:underline dark:text-violet-300"
                      >
                        Undo
                      </button>
                    )}
                  </li>
                );
              })}
          </ul>
        )}
      </Panel>

      <Panel title="Friends are swiping" icon={Users}>
        <ul className="flex flex-col gap-2">
          {friendActivity.map((a) => (
            <li key={a.id} className="flex items-center gap-2 text-[11px]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-gray-400">
                <strong className="font-semibold text-gray-800 dark:text-gray-200">{a.name}</strong>{" "}
                {a.action}
              </span>
              <span className="shrink-0 text-gray-400 dark:text-gray-600">{a.when}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </aside>
  );
}
