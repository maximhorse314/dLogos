"use client";

import React, { useState } from "react";
import { Code2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { formatCount, widgetDomainRows, widgetTraffic } from "./studioLogic";
import { Toggle } from "./Toggle";
import type { StudioState } from "./useStudio";

interface VoteWidgetSectionProps {
  studio: StudioState;
}

/** Deep-link + scroll target, so the setup step can land on this section. */
export const VOTE_WIDGET_ANCHOR = "integration-vote-widget";

/** How many pages the connected panel names before it stops listing. */
const TRAFFIC_ROWS = 5;

/**
 * The vote widget, in full.
 *
 * It lived folded inside the Overview's journey rail, which is the right
 * place for the PROMPT and the wrong place for the instructions: a rail
 * column is too narrow to read a code snippet in, and the step is done once
 * and never again. The rail keeps the nudge; this carries the work.
 *
 * TWO STATES, one switch. Before it is live the section is entirely setup:
 * three steps and a snippet. Once it is live the snippet has done its job and
 * stops being the subject, so the code block is replaced by what the widget
 * actually drove. It stays one click away behind "Show the snippet", because
 * a host who redesigns their site needs it back.
 *
 * The traffic is NOT a second set of numbers invented for the connected view.
 * Every guest request already carries a "Vote widget on your site" row in its
 * vote sources, and those rows sum to that request's vote total, so this panel
 * is a slice of the votes the board is ranked by (see widgetTraffic).
 *
 * The bars are the show's own PAGES, not the guests those votes were for. The
 * question this panel answers is where the snippet is running; the guests are
 * already the board, so naming them here was the same list twice.
 */
export function VoteWidgetSection({ studio }: VoteWidgetSectionProps) {
  const { slug, name } = studio.data.podcast;
  const snippet = studio.data.widgetSnippet;
  const connected = studio.widgetConnected;

  // Setup shows the snippet outright; the live view keeps it behind a toggle.
  const [snippetOpen, setSnippetOpen] = useState(false);
  const showSnippet = !connected || snippetOpen;

  const traffic = widgetTraffic(studio.guests);
  const domains = widgetDomainRows(studio.data.widgetDomains);
  const topRows = domains.slice(0, TRAFFIC_ROWS);
  const leader = topRows[0]?.votes ?? 0;

  const assistantPrompt = [
    `Add the dLogos vote widget to my website for the podcast "${name}".`,
    `Insert this snippet immediately before the closing </body> tag, on every page:`,
    snippet,
    `The data-podcast value (${slug}) identifies my show. Don't change it.`,
  ].join("\n");

  const steps: Array<{ n: string; title: string; body: React.ReactNode }> = [
    {
      n: "01",
      title: "Copy the snippet",
      body: <>One line. It loads asynchronously, so it cannot slow your page down.</>,
    },
    {
      n: "02",
      title: "Paste it before the closing </body> tag",
      body: (
        <>
          On every page, or just the ones where you want the widget. Most site builders call this{" "}
          <span className="text-gray-700 dark:text-gray-200">custom code</span>,{" "}
          <span className="text-gray-700 dark:text-gray-200">footer scripts</span> or{" "}
          <span className="text-gray-700 dark:text-gray-200">code injection</span>.
        </>
      ),
    },
    {
      n: "03",
      title: "Publish, then load your site",
      body: (
        <>
          A vote button appears wherever the widget finds a mount point. Votes land on your dLogos page
          the moment they are cast, so the counts here and the counts there are the same number.
        </>
      ),
    },
  ];

  return (
    <section id={VOTE_WIDGET_ANCHOR} data-vote-widget className="hs4-glass scroll-mt-24 p-6">
      <div className="flex flex-wrap items-start gap-4">
        <span
          aria-hidden
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[14px] bg-dld-violet/10 text-dld-violet"
        >
          <Code2 className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 basis-[min(100%,320px)]">
          <h3 className="font-author hs4-h-card text-gray-900 dark:text-white">Vote widget</h3>
          <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            {connected
              ? "Live on your site. Votes cast there are the same votes your board is ranked by."
              : "Fans vote from your own site without leaving it. One line of code, about two minutes."}
          </p>
        </div>

        {/* The switch, not a button: this reports a state of the world (is the
            snippet on your site) rather than performing an action. */}
        <Toggle
          on={connected}
          onToggle={() => studio.setWidgetConnected(!connected)}
          label="Vote widget connected"
          caption={connected ? "Connected" : "Not connected"}
          data-widget-toggle=""
          data-widget-connected={connected ? "true" : "false"}
        />
      </div>

      {connected ? (
        <div data-widget-traffic className="mt-6">
          <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
            <div>
              <div className="font-author hs4-big text-[34px] leading-none tabular-nums text-gray-900 dark:text-white">
                {formatCount(traffic.votes)}
              </div>
              <div className="font-mono hs4-k mt-2">Votes through the widget</div>
            </div>
            <div>
              <div className="font-author hs4-big text-[34px] leading-none tabular-nums text-gray-900 dark:text-white">
                {traffic.sharePct}%
              </div>
              <div className="font-mono hs4-k mt-2">Of all {formatCount(traffic.totalVotes)} votes</div>
            </div>
            <div>
              <div className="font-author hs4-big text-[34px] leading-none tabular-nums text-gray-900 dark:text-white">
                {formatCount(traffic.byGuest.length)}
              </div>
              <div className="font-mono hs4-k mt-2">Requests it reached</div>
            </div>
          </div>

          <div className="font-mono hs4-k mt-6">Where it is live</div>

          {/* Bars scale to the leader, not to the widget total: at these
              proportions a share-of-total bar would render every row as a
              sliver and say nothing. */}
          <ul className="mt-3 space-y-2.5">
            {topRows.map((r) => (
              <li key={r.id} data-widget-domain={r.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-sm text-gray-700 dark:text-gray-200">{r.host}</span>
                <span aria-hidden className="hidden h-1.5 w-[42%] overflow-hidden rounded-full bg-gray-100 sm:block dark:bg-white/10">
                  <span
                    className="block h-full rounded-full bg-dld-violet"
                    style={{ width: `${leader > 0 ? Math.round((r.votes / leader) * 100) : 0}%` }}
                  />
                </span>
                <span className="w-12 flex-shrink-0 text-right text-sm tabular-nums text-gray-500 dark:text-gray-400">
                  {formatCount(r.votes)}
                </span>
              </li>
            ))}
          </ul>

          {domains.length > TRAFFIC_ROWS && (
            <p className="mt-3 text-[11.5px] text-gray-400 dark:text-gray-500">
              {formatCount(domains.length - TRAFFIC_ROWS)} more pages took fewer votes through it.
            </p>
          )}

          <button
            type="button"
            data-widget-snippet-toggle
            aria-expanded={snippetOpen}
            onClick={() => setSnippetOpen((v) => !v)}
            className="mt-5 text-sm font-medium text-dld-violet hover:underline dark:text-violet-300"
          >
            {snippetOpen ? "Hide the snippet" : "Show the snippet"}
          </button>
        </div>
      ) : (
        <ol className="mt-6 space-y-4">
          {steps.map((s) => (
            <li key={s.n} data-widget-step={s.n} className="flex gap-3.5">
              <span className="font-mono flex-shrink-0 pt-0.5 text-[11px] font-bold tracking-[0.14em] text-dld-violet dark:text-violet-300">
                {s.n}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-gray-900 dark:text-white">{s.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-relaxed text-gray-500 dark:text-gray-400">
                  {s.body}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {showSnippet && (
        <>
          <pre className="font-mono mt-5 overflow-x-auto rounded-xl bg-gray-950 p-4 text-[12px] leading-relaxed text-gray-100">
            <code>{snippet}</code>
          </pre>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" data-copy-snippet onClick={() => void copyText(snippet, "Snippet copied")}>
              Copy snippet
            </Button>
            <Button
              variant="secondary"
              size="sm"
              data-copy-prompt
              onClick={() =>
                void copyText(assistantPrompt, "Prompt copied", "Paste it into your assistant and it does the rest.")
              }
            >
              Copy AI prompt
            </Button>
          </div>
        </>
      )}

      <p className="mt-3 text-[11.5px] leading-relaxed text-gray-400 dark:text-gray-500">
        {connected
          ? "Votes are counted. Impressions and sessions on your own site are not: the widget reports what people did, not what they saw."
          : "Not a developer? The AI prompt tells your assistant exactly where the snippet goes, including the identifier that ties votes to this show."}
      </p>
    </section>
  );
}
