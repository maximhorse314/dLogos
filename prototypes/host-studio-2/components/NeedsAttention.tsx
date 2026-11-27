"use client";

import React, { useState } from "react";
import { Check, CheckCircle2, Star } from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar, V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { formatCount } from "./studioLogic";
import type { GuestStatus, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface NeedsAttentionProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/** Hot enough that leaving it unanswered is a missed episode. */
const HOT_TOPIC_UPVOTES = 500;

type ReviewId = "guests" | "questions" | "setup";

const STATUS_LABEL: Record<GuestStatus, string> = {
  new: "New",
  contacted: "Contacted",
  scheduled: "Scheduled",
  appeared: "Appeared",
};
const STATUS_ORDER: GuestStatus[] = ["new", "contacted", "scheduled", "appeared"];

/**
 * Namespaced so an id can never collide across the three lists: a guest and a
 * checklist step could both be "c1", and one marking the other done would be
 * invisible until someone counted the rows.
 */
const doneKey = (kind: ReviewId, id: string) => `${kind}:${id}`;

/**
 * The daily surface. In v1 each row jumped to a tab, which dumped the host on
 * a full list with no memory of why they clicked. Here each row opens a review
 * modal holding only the items in question, with the action inline, so the
 * work is finished where it was raised.
 *
 * "Done" is a separate fact from the item's own state, which is why it lives in
 * studio.completedAttentionIds rather than mutating the row: reading a guest
 * request is not the same as having contacted them, and a team that has dealt
 * with something outside the tool still needs a way to clear it.
 */
export function NeedsAttention({ studio, onNavigate }: NeedsAttentionProps) {
  const [open, setOpen] = useState<ReviewId | null>(null);

  const isDone = (kind: ReviewId, id: string) => studio.completedAttentionIds.includes(doneKey(kind, id));
  const markDone = (kind: ReviewId, id: string, label: string) =>
    studio.completeAttentionItem(doneKey(kind, id), label);

  const newGuests = studio.guests.filter((g) => g.status === "new" && !isDone("guests", g.id));
  const hotTopics = studio.topics.filter(
    (t) => t.state === "normal" && t.upvotes >= HOT_TOPIC_UPVOTES && !isDone("questions", t.id)
  );
  const remainingSetup = studio.checklist.filter((c) => !c.done && !isDone("setup", c.id));

  const rows: Array<{ id: ReviewId; label: string; count: number; cta: string }> = [
    { id: "guests", label: "New guest requests to review", count: newGuests.length, cta: "Review" },
    { id: "questions", label: "Hot questions still unanswered", count: hotTopics.length, cta: "Review" },
    { id: "setup", label: "Setup steps left", count: remainingSetup.length, cta: "Review" },
  ];
  const live = rows.filter((r) => r.count > 0);

  const close = () => setOpen(null);
  const modalRow = "flex flex-wrap items-center gap-3 border-b border-gray-100 py-3 last:border-0 dark:border-white/5";

  /** One shape for "you have cleared this list", in all three modals. */
  const cleared = (id: ReviewId, line: string) => (
    <div data-review-empty={id} className="flex flex-col items-center gap-2 py-10 text-center">
      <CheckCircle2 className="h-7 w-7 text-emerald-500" aria-hidden />
      <p className="text-sm font-medium text-gray-900 dark:text-white">{line}</p>
      <p className="max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        It has left the Needs attention card too. New items land here as your fans do things.
      </p>
    </div>
  );

  const doneButton = (kind: ReviewId, id: string, label: string) => (
    <Button
      variant="secondary"
      size="sm"
      data-review-done={`${kind}:${id}`}
      onClick={() => markDone(kind, id, label)}
    >
      <Check className="mr-1.5 h-3.5 w-3.5" /> Done
    </Button>
  );

  return (
    <>
      <section className="self-start rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900">
        <div className="flex items-baseline justify-between gap-2 border-b border-gray-100 px-5 py-4 dark:border-white/5">
          <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">Needs attention</h3>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
            Today
          </span>
        </div>
        {live.length === 0 ? (
          <p className="px-5 py-4 text-sm text-gray-500 dark:text-gray-400">
            Nothing waiting on you. Rare, so enjoy it.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {live.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-5 py-3.5">
                <span className="font-mono flex h-6 min-w-6 items-center justify-center rounded-full border border-[#947845]/30 px-1.5 text-xs font-semibold tabular-nums text-[#947845] dark:border-[#FFCC5F]/30 dark:text-[#FFCC5F]">
                  {row.count}
                </span>
                <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">{row.label}</span>
                <button
                  type="button"
                  data-attention-cta={row.id}
                  onClick={() => setOpen(row.id)}
                  className="flex-shrink-0 text-sm font-medium text-dld-violet hover:underline"
                >
                  {row.cta} →
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Guest requests review */}
      <V3ResponsiveModal
        isOpen={open === "guests"}
        onClose={close}
        title="New guest requests"
        maxWidth="max-w-2xl"
      >
        <div data-review-modal="guests" className="px-6 pb-8">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {newGuests.length} requests your fans opened that you have not staged yet. Move one, or mark it done,
            and it leaves this list.
          </p>
          <div className="mt-4">
            {newGuests.map((g) => (
              <div key={g.id} data-review-guest={g.id} className={modalRow}>
                <GoldRingAvatar name={g.name} imageUrl={null} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="font-author font-semibold text-gray-900 dark:text-white">{g.name}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    <span className="tabular-nums">{formatCount(g.votes)}</span> votes. {g.bio}
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  <select
                    data-review-guest-status={g.id}
                    aria-label={`Stage for ${g.name}`}
                    value={g.status}
                    onChange={(e) => {
                      const next = e.target.value as GuestStatus;
                      studio.setGuestStatus(g.id, next);
                      toast.success(`Moved ${g.name} to ${STATUS_LABEL[next]}`);
                    }}
                    className="rounded-lg border border-gray-200 bg-transparent px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:text-gray-200"
                  >
                    {STATUS_ORDER.map((sv) => (
                      <option key={sv} value={sv}>
                        {STATUS_LABEL[sv]}
                      </option>
                    ))}
                  </select>
                  {doneButton("guests", g.id, g.name)}
                </div>
              </div>
            ))}
            {newGuests.length === 0 && cleared("guests", "Every new request is dealt with.")}
          </div>
          <Button variant="secondary" size="sm" className="mt-5" onClick={() => { close(); onNavigate("guests"); }}>
            Open the full pipeline
          </Button>
        </div>
      </V3ResponsiveModal>

      {/* Hot questions review */}
      <V3ResponsiveModal
        isOpen={open === "questions"}
        onClose={close}
        title="Hot questions"
        maxWidth="max-w-2xl"
      >
        <div data-review-modal="questions" className="px-6 pb-8">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Questions past {formatCount(HOT_TOPIC_UPVOTES)} upvotes that you have not marked answered. Feature one
            to put it on your page, or mark it answered once it is covered.
          </p>
          <div className="mt-4">
            {hotTopics.map((t) => (
              <div key={t.id} data-review-topic={t.id} className={modalRow}>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] leading-relaxed text-gray-800 dark:text-gray-100">{t.text}</div>
                  <div className="font-mono mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    ▲ {formatCount(t.upvotes)} · {t.comments} comments
                    {t.guestName ? ` · ${t.guestName}` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    data-review-topic-feature={t.id}
                    onClick={() => {
                      studio.setTopicState(t.id, "featured");
                      toast.success("Featured on your page");
                    }}
                  >
                    <Star className="mr-1.5 h-3.5 w-3.5" /> Feature
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    data-review-topic-answer={t.id}
                    onClick={() => {
                      studio.setTopicState(t.id, "answered");
                      toast.success("Marked answered");
                    }}
                  >
                    <Check className="mr-1.5 h-3.5 w-3.5" /> Answered
                  </Button>
                  {doneButton("questions", t.id, "Question reviewed")}
                </div>
              </div>
            ))}
            {hotTopics.length === 0 && cleared("questions", "Nothing hot is going unanswered.")}
          </div>
          <Button variant="secondary" size="sm" className="mt-5" onClick={() => { close(); onNavigate("topics"); }}>
            Open Topics &amp; Questions
          </Button>
        </div>
      </V3ResponsiveModal>

      {/* Setup review */}
      <V3ResponsiveModal isOpen={open === "setup"} onClose={close} title="Finish setup" maxWidth="max-w-xl">
        <div data-review-modal="setup" className="px-6 pb-8">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {remainingSetup.length} steps left. Tick one to mark the step itself done, or Done to clear the
            reminder without ticking it.
          </p>
          <div className="mt-4">
            {remainingSetup.map((c) => (
              <div key={c.id} data-review-setup={c.id} className={modalRow}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={c.done}
                  data-review-setup-toggle={c.id}
                  onClick={() => {
                    studio.toggleChecklist(c.id);
                    toast.success(`Done: ${c.label}`);
                  }}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-gray-300 dark:border-gray-600" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 dark:text-white">{c.label}</span>
                    <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{c.detail}</span>
                  </span>
                </button>
                {doneButton("setup", c.id, c.label)}
              </div>
            ))}
            {remainingSetup.length === 0 && cleared("setup", "Setup is done.")}
          </div>
        </div>
      </V3ResponsiveModal>
    </>
  );
}
