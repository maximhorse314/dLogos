"use client";

import React from "react";
import { Image as ImageIcon, MessageSquare, Star } from "lucide-react";
import { toast } from "sonner";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { formatCount, topicTargetLabel } from "./studioLogic";
import type { TopicRow } from "./types";
import type { StudioState } from "./useStudio";

interface TopicDetailModalProps {
  studio: StudioState;
  topic: TopicRow | null;
  onClose(): void;
  onFeature(t: TopicRow): void;
}

/**
 * The click-in. A question on its own is an item in a list; a question plus the
 * three people arguing under it is a segment of a show.
 *
 * The recommended actions NAME a person, because "engage your audience" is not
 * an action and "reply to Theo, who filed this and has filed twelve others" is.
 * Both are derived from the rows on screen, so they can never suggest replying
 * to someone who is not in the thread.
 */
export function TopicDetailModal({ studio, topic, onClose, onFeature }: TopicDetailModalProps) {
  const loudest = topic
    ? [...topic.discussion].sort((a, b) => b.upvotes - a.upvotes)[0] ?? null
    : null;
  const advocate = topic?.voters[0] ?? null;

  const visualText = topic
    ? `"${topic.text}" ${formatCount(topic.upvotes)} people want this asked on ${studio.data.podcast.name}.`
    : "";

  return (
    <V3ResponsiveModal
      isOpen={!!topic}
      onClose={onClose}
      title={topic ? topicTargetLabel(topic) : ""}
      maxWidth="max-w-2xl"
    >
      {topic && (
        <div data-topic-modal={topic.id} className="space-y-7 px-6 pb-8">
          <div>
            <p className="text-[17px] leading-relaxed text-gray-900 dark:text-white">{topic.text}</p>
            <div className="font-mono mt-2 text-xs tabular-nums text-gray-500 dark:text-gray-400">
              ▲ {formatCount(topic.upvotes)} upvotes · {formatCount(topic.comments)} comments ·{" "}
              {topicTargetLabel(topic)}
            </div>
          </div>

          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              Who is talking about it
            </h4>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {formatCount(topic.discussion.length)} of {formatCount(topic.comments)} comments, by upvotes.
            </p>
            <ul className="mt-3 space-y-3">
              {topic.discussion.map((c) => (
                <li key={c.id} data-topic-comment={c.id} className="flex gap-3">
                  <HexagonVoterAvatar src={null} alt={c.author} initials={initialsOf(c.author)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-medium text-gray-900 dark:text-white">{c.author}</span>
                      {c.handle && (
                        <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">{c.handle}</span>
                      )}
                      <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">{c.dateLabel}</span>
                      <span className="font-mono text-[11px] tabular-nums text-gray-400 dark:text-gray-500">
                        ▲ {formatCount(c.upvotes)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{c.text}</p>
                  </div>
                </li>
              ))}
              {topic.discussion.length === 0 && (
                <li className="text-sm text-gray-500 dark:text-gray-400">Voted for, but nobody has written yet.</li>
              )}
            </ul>
          </section>

          <section className="border-t border-gray-100 pt-5 dark:border-white/5">
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">What to do next</h4>
            <ul className="mt-3 space-y-2">
              {loudest && (
                <li
                  data-topic-action="reply"
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10"
                >
                  <MessageSquare aria-hidden className="h-4 w-4 flex-shrink-0 text-dld-violet" />
                  <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">
                    Reply to {loudest.author}. Their comment is the most upvoted in the thread, so your answer is
                    read by everyone who agreed with it.
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    data-topic-action-reply
                    onClick={() =>
                      toast.success(`Replying to ${loudest.author}`, {
                        description: "Prototype: the reply composer opens here, signed as the show.",
                      })
                    }
                  >
                    Reply
                  </Button>
                </li>
              )}
              {advocate && (
                <li
                  data-topic-action="visual"
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10"
                >
                  <ImageIcon aria-hidden className="h-4 w-4 flex-shrink-0 text-dld-violet" />
                  <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">
                    Send {advocate} a card with this question on it. They upvoted it first, and they share more
                    than anyone else in the thread.
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    data-topic-action-visual
                    onClick={() =>
                      void copyText(visualText, `Card copied for ${advocate}`, "Attach the image and send it.")
                    }
                  >
                    Share a visual
                  </Button>
                </li>
              )}
              <li
                data-topic-action="feature"
                className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10"
              >
                <Star aria-hidden className="h-4 w-4 flex-shrink-0 text-[#947845] dark:text-[#FFCC5F]" />
                <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">
                  Feature it on a page, so people arriving cold see the argument first.
                </span>
                <Button variant="secondary" size="sm" data-topic-action-feature onClick={() => onFeature(topic)}>
                  Feature on page
                </Button>
              </li>
            </ul>
          </section>
        </div>
      )}
    </V3ResponsiveModal>
  );
}
