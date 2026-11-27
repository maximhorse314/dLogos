"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Copy, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { formatCount, formatUsd, topQuestionsByVotes } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface MicroCampaignProps {
  studio: StudioState;
}

const WINDOWS = [7, 14, 30] as const;
const SHORTLIST = 3;

/**
 * Turning a question into a campaign, in one screen.
 *
 * The templates are built FROM the board rather than written next to it: the
 * quoted question, its upvote count and the gap to second place are read off
 * the same rows the host is looking at, so a template can never advertise a
 * question that has since been answered or hidden.
 */
export function MicroCampaign({ studio }: MicroCampaignProps) {
  const [openTemplate, setOpenTemplate] = useState<string | null>(null);
  const [days, setDays] = useState<number>(14);
  const [amount, setAmount] = useState("");
  const [launched, setLaunched] = useState<string | null>(null);

  const { podcast } = studio.data;
  const shortlist = topQuestionsByVotes(studio.topics, SHORTLIST);
  const top = shortlist[0];
  const second = shortlist[1];
  const gap = top && second ? top.upvotes - second.upvotes : 0;
  const url = `dlogos.xyz/podcasts/${podcast.slug}`;

  const templates = top
    ? [
        {
          id: "tmpl-top",
          label: "Push the top question",
          body: `The most upvoted question on our board: "${top.text}" ${formatCount(top.upvotes)} of you want it asked. Add your vote or file a better one: ${url}`,
          detail: [
            "Posts to X and to the show's newsletter block.",
            `Sends everyone who clicks to the ${top.target.name ?? "show"} page, where voting takes one tap.`,
            "Use it when a question is close to the top and you want it settled.",
          ],
        },
        {
          id: "tmpl-gap",
          label: "Make it a race",
          body: second
            ? `Two questions are ${formatCount(gap)} votes apart on our board. Whichever wins gets asked on air. "${top.text}" or "${second.text}". Decide: ${url}`
            : `One question leads our board. Whichever wins gets asked on air. Decide: ${url}`,
          detail: [
            "Names the gap, so voting feels consequential rather than decorative.",
            "Best posted with 48 hours left, not at the start.",
            "The count updates live, so the post stays true after you publish it.",
          ],
        },
        {
          id: "tmpl-ask",
          label: "Ask for new questions",
          body: `Every open guest request on this show takes questions from you, and I read them before I record. ${formatCount(studio.topics.filter((t) => t.state !== "hidden").length)} questions and topics are live right now: ${url}`,
          detail: [
            "Use it in the week after an episode, when people are still thinking about it.",
            "Brings in first-time question filers rather than the same regulars.",
            "Pairs with the video ask on the Fans tab.",
          ],
        },
      ]
    : [];

  const amountCents = Math.round(Number(amount) * 100);
  const hasAmount = Number.isFinite(amountCents) && amountCents > 0;

  const launch = () => {
    if (!top) return;
    const preview = [
      `Pick the question I ask next. Top ${shortlist.length} by votes, open for ${days} days.`,
      ...shortlist.map((t, i) => `${i + 1}. "${t.text}" (${formatCount(t.upvotes)} votes)`),
      hasAmount
        ? `I'm putting ${formatUsd(amountCents)} behind the winner to get it in front of the guest.`
        : "The winner goes to the top of my prep doc.",
      url,
    ].join("\n");
    setLaunched(preview);
    toast.success(`Campaign live for ${days} days`, {
      description: "Prototype: nothing is posted. The real studio schedules it and closes voting on time.",
    });
  };

  return (
    <section className="space-y-4">
      <div>
        <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Micro campaign</span>
        <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
          Turn a question into a campaign
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Questions sitting on a page do nothing. These are the two ways to make people vote on one.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {templates.map((t) => {
          const isOpen = openTemplate === t.id;
          return (
            <div
              key={t.id}
              data-share-template={t.id}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                {t.label}
              </div>
              <p className="mt-2 flex-1 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{t.body}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  data-share-template-copy={t.id}
                  onClick={() => void copyText(t.body, "Template copied", "Post it as it is, or edit the first line.")}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
                </Button>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  data-share-template-caret={t.id}
                  onClick={() => setOpenTemplate(isOpen ? null : t.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-dld-violet hover:underline"
                >
                  What this does
                  {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              </div>

              {isOpen && (
                <ul
                  data-share-template-detail={t.id}
                  className="mt-3 space-y-1.5 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  {t.detail.map((d) => (
                    <li key={d} className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                      {d}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Composer */}
      <div
        data-campaign-composer
        className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
      >
        <div className="flex items-center gap-2">
          <Megaphone aria-hidden className="h-4 w-4 text-dld-violet" />
          <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
            Which question do you most want asked
          </h4>
        </div>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Puts the top {SHORTLIST} questions by votes in front of your fans for a fixed window. They pick one, you
          ask it.
        </p>

        <ol data-campaign-shortlist className="mt-4 space-y-2">
          {shortlist.map((t, i) => (
            <li
              key={t.id}
              data-campaign-question={t.id}
              className="flex items-start gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10"
            >
              <span className="font-mono mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded bg-gray-100 text-[11px] tabular-nums text-gray-600 dark:bg-white/10 dark:text-gray-300">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                {t.text}
              </span>
              <span className="font-mono flex-shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                ▲ {formatCount(t.upvotes)}
              </span>
            </li>
          ))}
        </ol>

        <div className="relative mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-gray-500 dark:text-gray-400" htmlFor="campaign-window">
              Voting window
            </label>
            <div className="mt-1 flex gap-1">
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={days === w}
                  data-campaign-window={w}
                  onClick={() => setDays(w)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    days === w
                      ? "bg-dld-violet text-white"
                      : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  {w} days
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-500 dark:text-gray-400" htmlFor="campaign-amount">
              Your own money behind it (optional)
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
                $
              </span>
              <input
                id="campaign-amount"
                data-campaign-amount
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-32 rounded-lg border border-gray-200 bg-white py-2 pl-6 pr-3 text-sm tabular-nums text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
              />
            </div>
          </div>

          <Button size="sm" data-campaign-launch onClick={launch}>
            Launch the vote
          </Button>
        </div>

        {launched && (
          <div
            data-campaign-preview
            className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
              What your fans get
            </div>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
              {launched}
            </pre>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              data-campaign-copy
              onClick={() => void copyText(launched, "Campaign post copied")}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
