"use client";

import React, { useState } from "react";
import { Flag, HandCoins, Inbox, MessageSquare, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { formatCount, pushAudiences, renderTemplate } from "./studioLogic";
import type { InboundKind, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface NotificationsTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

type View = "inbound" | "outbound";

const KIND_ICON: Record<InboundKind, React.ComponentType<{ className?: string }>> = {
  guest_request: Users,
  milestone: HandCoins,
  sponsor: Flag,
  topic: MessageSquare,
};

const KIND_LABEL: Record<InboundKind, string> = {
  guest_request: "Guest request",
  milestone: "Milestone",
  sponsor: "Sponsor",
  topic: "Question",
};

const SCHEDULES = ["Now", "Tonight, 18:00", "Tomorrow, 09:00"] as const;

const CARD = "rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900";

/**
 * Two directions, one tab.
 *
 * Inbound is what the team has to see today, and every row ends somewhere: the
 * action navigates to the surface that can act on it, rather than marking a
 * notification read and leaving the work undone.
 *
 * Outbound resolves its tokens against the studio's own data, so the host
 * previews the message their fans will actually receive, and the audience
 * counts are derived rather than typed.
 */
export function NotificationsTab({ studio, onNavigate }: NotificationsTabProps) {
  const [view, setView] = useState<View>("inbound");
  const [templateId, setTemplateId] = useState(studio.data.pushTemplates[0]?.id ?? "");
  const [audienceId, setAudienceId] = useState("all");
  const [schedule, setSchedule] = useState<string>(SCHEDULES[0]);

  const { inbound, pushTemplates, podcast } = studio.data;
  const audiences = pushAudiences(studio.data.totalFans, studio.data.pledges.backers, studio.guests);
  const audience = audiences.find((a) => a.id === audienceId) ?? audiences[0];
  const template = pushTemplates.find((t) => t.id === templateId) ?? pushTemplates[0];

  const topGuest = [...studio.guests].sort((a, b) => b.votes - a.votes)[0];
  const body = template
    ? renderTemplate(template.body, {
        podcast: podcast.name,
        guest: topGuest?.name ?? "your next guest",
        votes: formatCount(topGuest?.votes ?? 0),
        url: `dlogos.xyz/podcasts/${podcast.slug}`,
      })
    : "";

  const pill = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
      active ? "bg-dld-violet text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
    }`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Notifications
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          What your team needs to see, and what you send your fans.
        </p>
      </div>

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Notification direction">
        <button
          type="button"
          role="tab"
          aria-selected={view === "inbound"}
          data-notif-view="inbound"
          onClick={() => setView("inbound")}
          className={pill(view === "inbound")}
        >
          For you <span className="tabular-nums opacity-60">{inbound.length - studio.handledNoticeIds.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "outbound"}
          data-notif-view="outbound"
          onClick={() => setView("outbound")}
          className={pill(view === "outbound")}
        >
          Push to fans
        </button>
      </div>

      {view === "inbound" ? (
        <section data-notif-inbound className={CARD}>
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {inbound.map((n) => {
              const Icon = KIND_ICON[n.kind];
              const done = studio.handledNoticeIds.includes(n.id);
              return (
                <li
                  key={n.id}
                  data-inbound={n.id}
                  data-inbound-handled={done ? "true" : "false"}
                  className={`flex flex-wrap items-start gap-3 px-5 py-4 ${done ? "opacity-50" : ""}`}
                >
                  <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                        {KIND_LABEL[n.kind]}
                      </span>
                      <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                        {n.dateLabel}
                      </span>
                    </div>
                    <div className="font-author mt-0.5 font-semibold text-gray-900 dark:text-white">
                      {n.title}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-gray-300">{n.detail}</p>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      data-inbound-action={n.id}
                      onClick={() => {
                        studio.markNoticeHandled(n.id);
                        onNavigate(n.targetTab);
                      }}
                    >
                      {n.actionLabel}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500 dark:border-white/5 dark:text-gray-400">
            Everyone on your team sees this list. Acting on a row takes you to the surface that can settle it.
          </p>
        </section>
      ) : (
        <section data-notif-outbound className={`${CARD} p-5`}>
          <div className="flex items-center gap-2">
            <Send aria-hidden className="h-4 w-4 text-dld-violet" />
            <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              Write to your fans
            </h3>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <span className="block text-xs text-gray-500 dark:text-gray-400">Message</span>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {pushTemplates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={t.id === templateId}
                    data-push-template={t.id}
                    onClick={() => setTemplateId(t.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      t.id === templateId
                        ? "bg-dld-violet text-white"
                        : "border border-gray-200 text-gray-600 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-300"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs text-gray-500 dark:text-gray-400">Who receives it</span>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {audiences.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={a.id === audienceId}
                    data-push-audience={a.id}
                    onClick={() => setAudienceId(a.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      a.id === audienceId
                        ? "bg-dld-violet text-white"
                        : "border border-gray-200 text-gray-600 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-300"
                    }`}
                  >
                    {a.label} <span className="tabular-nums opacity-70">{formatCount(a.count)}</span>
                  </button>
                ))}
              </div>
              {audience && (
                <p data-push-audience-note className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                  {audience.definition}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs text-gray-500 dark:text-gray-400">When</span>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {SCHEDULES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === schedule}
                    data-push-schedule={s}
                    onClick={() => setSchedule(s)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      s === schedule
                        ? "bg-dld-violet text-white"
                        : "border border-gray-200 text-gray-600 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-300"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div
              data-push-preview
              className="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                What they get
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{body}</p>
              <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                To {audience ? formatCount(audience.count) : "0"} people
                {audience ? ` (${audience.label.toLowerCase()})` : ""}, {schedule.toLowerCase()}.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                data-push-send
                onClick={() =>
                  toast.success(
                    `Scheduled for ${formatCount(audience?.count ?? 0)} people`,
                    { description: `${schedule}. Prototype: nothing is sent.` }
                  )
                }
              >
                <Inbox className="mr-1.5 h-3.5 w-3.5" /> Schedule it
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-push-copy
                onClick={() => void copyText(body, "Message copied")}
              >
                Copy
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
