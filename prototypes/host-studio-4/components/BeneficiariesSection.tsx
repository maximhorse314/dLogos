"use client";

import React, { useEffect, useState } from "react";
import { BadgeCheck, Check, Video } from "lucide-react";
import { toast } from "sonner";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import {
  campaignsInPosts, drivenTotals, formatCount, formatUsd, releasesByCause,
} from "./studioLogic";
import { PartnerOrgs } from "./PartnerOrgs";
import { MAX_CAUSES } from "./useStudio";
import type { Cause } from "./types";
import type { StudioState } from "./useStudio";

interface BeneficiariesSectionProps {
  studio: StudioState;
}

/**
 * Beneficiaries as a relationship, not a checkbox list.
 *
 * A host picking a cause is entering into something two-directional: they send
 * money, the organisation sends their audience back. The modal shows both
 * columns, and the driven figures are summed from the rows on screen (see
 * drivenTotals), so filtering by campaign can never leave a total describing a
 * different set than the list under it.
 */
export function BeneficiariesSection({ studio }: BeneficiariesSectionProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<string | null>(null);

  // studio.causes, not data.causes: a cause adopted from the directory during
  // onboarding has to appear here, or the two screens disagree about the list.
  const causes = studio.causes;
  const open = causes.find((c) => c.id === openId) ?? null;
  const releases = releasesByCause(studio.data.impactMoments);

  // A different organisation has different campaigns; never carry a filter over.
  useEffect(() => setCampaign(null), [openId]);

  const releasedTo = (id: string) => releases.find((r) => r.causeId === id)?.cents ?? 0;
  const selected = causes.filter((c) => studio.selectedCauseIds.includes(c.id));

  const totals = open ? drivenTotals(open.posts, campaign) : null;
  const campaignOptions = open ? campaignsInPosts(open.posts) : [];
  const openMoments = open
    ? studio.data.impactMoments.filter((m) => m.releases.some((r) => r.causeId === open.id))
    : [];

  const recorded = (c: Cause) => studio.recordedCauseVideoIds.includes(c.id);

  return (
    <>
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Your beneficiaries</span>
            <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
              Where pledges land
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              When an episode happens, its pledges are distributed to the causes you choose here. Open one to see
              what has passed between you.
            </p>
          </div>
          <span className="font-mono rounded-full border border-gray-200 px-2.5 py-1 text-[11px] tabular-nums text-gray-500 dark:border-white/10 dark:text-gray-400">
            {studio.selectedCauseIds.length} of {MAX_CAUSES} selected
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {causes.map((c) => {
            const on = studio.selectedCauseIds.includes(c.id);
            return (
              <div
                key={c.id}
                data-cause-card={c.id}
                className={`flex flex-col rounded-xl border bg-white transition-colors dark:bg-gray-900 ${
                  on ? "border-dld-violet" : "border-gray-200 dark:border-white/10"
                }`}
              >
                <button
                  type="button"
                  data-cause-open={c.id}
                  onClick={() => setOpenId(c.id)}
                  className="flex-1 p-4 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{c.name}</span>
                    {c.verified && (
                      <span
                        data-cause-verified={c.id}
                        title="Certified dLogos partner"
                        className="mt-0.5 flex flex-shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                      >
                        <BadgeCheck className="h-4 w-4" /> Verified
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{c.mission}</p>
                  {/* The same marks onboarding shows, from the same rows: a
                      host who picked a cause by its logos should still see
                      them here, or the two screens describe different things. */}
                  <PartnerOrgs orgs={c.orgs} max={2} className="mt-3" />
                  <p className="font-mono mt-3 text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                    {formatUsd(releasedTo(c.id))} distributed · {c.posts.length} posts about you
                  </p>
                </button>
                <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-4 py-2.5 dark:border-white/5">
                  <button
                    type="button"
                    aria-pressed={on}
                    data-cause={c.id}
                    onClick={() => studio.toggleCause(c.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      on
                        ? "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300"
                        : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                    }`}
                  >
                    {on && <Check className="h-3.5 w-3.5" />}
                    {on ? "Selected" : "Select"}
                  </button>
                  <button
                    type="button"
                    data-cause-open-link={c.id}
                    onClick={() => setOpenId(c.id)}
                    className="text-xs font-medium text-dld-violet hover:underline"
                  >
                    Relationship
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Why we support this */}
      <section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Why we support this
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Your fans see this next to the cause when they pledge. A reason in your own voice moves more than a
            mission statement.
          </p>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {selected.map((c) => (
            <div
              key={c.id}
              data-cause-why={c.id}
              className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="font-author font-semibold text-gray-900 dark:text-white">{c.name}</div>
              {c.why ? (
                <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">{c.why}</p>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                  No reason written yet. Fans see the mission statement instead, which reads like everyone else&rsquo;s.
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {recorded(c) ? (
                  <span
                    data-cause-video-done={c.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                  >
                    <Check className="h-3.5 w-3.5" /> Video recorded
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    data-cause-video={c.id}
                    onClick={() => studio.recordCauseVideo(c.id, c.name)}
                  >
                    <Video className="mr-1.5 h-3.5 w-3.5" /> Record a video reason
                  </Button>
                )}
                <span className="text-[11px] text-gray-400 dark:text-gray-500">30 seconds is enough.</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Suggested by dLogos */}
      <section className="space-y-3">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Causes dLogos would suggest
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Based on what your audience already argues about. Illustrative.
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {studio.data.suggestedCauses.map((s) => (
            <div
              key={s.id}
              data-suggested-cause={s.id}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-author font-semibold text-gray-900 dark:text-white">{s.name}</span>
                <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
              </div>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{s.mission}</p>
              <p className="mt-2 flex-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{s.reason}</p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                data-suggested-cause-add={s.id}
                onClick={() =>
                  toast.success(`${s.name} sent for verification`, {
                    description: "Prototype: dLogos confirms the destination account before it can be selected.",
                  })
                }
              >
                Add this cause
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* Relationship */}
      <V3ResponsiveModal
        isOpen={!!open}
        onClose={() => setOpenId(null)}
        title={open?.name ?? ""}
        maxWidth="max-w-2xl"
      >
        {open && totals && (
          <div data-cause-modal={open.id} className="px-6 pb-8">
            {/* Display scale: this is a relationship with an organisation, not
                a row in a list, and the modal should open like a page about
                them rather than like a tooltip. */}
            <div>
              <h3
                data-cause-modal-title
                className="font-author text-[32px] font-semibold leading-[1.05] tracking-[-0.025em] text-gray-900 dark:text-white sm:text-[38px]"
              >
                {open.name}
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {open.verified && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                    <BadgeCheck className="h-3.5 w-3.5" /> Certified dLogos partner
                  </span>
                )}
                <p className="text-sm text-gray-500 dark:text-gray-400">{open.mission}</p>
              </div>
            </div>

            {/* The two directions are separated by a rule rather than by
                whitespace: what you sent and what they sent back are different
                ledgers, and a reader should see where one ends. */}
            <div aria-hidden className="my-7 h-px w-full bg-gray-200 dark:bg-white/10" />

            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                What you have sent them
              </h4>
              {openMoments.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  Nothing yet. Pledges reach a cause the first time one of its episodes happens.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/5">
                  {openMoments.map((m) => (
                    <li key={m.id} className="flex items-baseline gap-3 py-2">
                      <span className="font-mono w-16 flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
                        {m.dateLabel}
                      </span>
                      <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">{m.title}</span>
                      <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                        {formatUsd(m.releases.find((r) => r.causeId === open.id)?.cents ?? 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div aria-hidden className="my-7 h-px w-full bg-gray-200 dark:bg-white/10" />

            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                What they have sent you
              </h4>
              {open.posts.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  They have not posted about the show yet. Ask them to. It is the cheapest audience you will
                  ever reach.
                </p>
              ) : (
                <>
                  <div className="mt-3 flex flex-wrap gap-1" role="tablist" aria-label="Filter by campaign">
                    {[{ id: null, label: "All campaigns" }, ...campaignOptions.map((c) => ({ id: c, label: c }))].map(
                      (opt) => (
                        <button
                          key={opt.id ?? "all"}
                          type="button"
                          role="tab"
                          aria-selected={campaign === opt.id}
                          data-cause-campaign={opt.id ?? "all"}
                          onClick={() => setCampaign(opt.id)}
                          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                            campaign === opt.id
                              ? "bg-dld-violet text-white"
                              : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    )}
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      { k: "visitors", label: "Visitors", value: formatCount(totals.visitors) },
                      { k: "fans", label: "New fans", value: formatCount(totals.newFans) },
                      { k: "pledged", label: "Pledged", value: formatUsd(totals.pledgedCents) },
                    ].map((s) => (
                      <div
                        key={s.k}
                        data-cause-driven={s.k}
                        className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 dark:border-white/5 dark:bg-white/[0.03]"
                      >
                        <dt className="text-[10px] uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                          {s.label}
                        </dt>
                        <dd className="font-author mt-1 text-lg font-semibold tabular-nums text-gray-900 dark:text-white">
                          {s.value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <ul data-cause-posts className="mt-3 space-y-2">
                    {(campaign ? open.posts.filter((p) => p.campaign === campaign) : open.posts).map((p) => (
                      <li
                        key={p.id}
                        data-cause-post={p.id}
                        className="rounded-lg border border-gray-200 p-3 dark:border-white/10"
                      >
                        <div className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                          {p.platform} · {p.dateLabel} · {p.campaign}
                        </div>
                        <p className="mt-1 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{p.text}</p>
                        <div className="font-mono mt-1.5 text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                          {formatCount(p.visitors)} visitors · {formatCount(p.newFans)} new fans ·{" "}
                          {formatUsd(p.pledgedCents)} pledged
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">
                    Counted from links carrying the show&rsquo;s dLogos tag. Illustrative.
                  </p>
                </>
              )}
            </section>

            <div aria-hidden className="my-7 h-px w-full bg-gray-200 dark:bg-white/10" />

            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                Why we support this
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                {open.why ?? "No reason written yet. Fans see the mission statement instead."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {recorded(open) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                    <Check className="h-3.5 w-3.5" /> Video recorded
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    data-cause-modal-video={open.id}
                    onClick={() => studio.recordCauseVideo(open.id, open.name)}
                  >
                    <Video className="mr-1.5 h-3.5 w-3.5" /> Record a video reason
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  data-cause-next-campaign={open.id}
                  onClick={() =>
                    toast.success(`${open.name} pinned to your next campaign`, {
                      description: "Prototype: fans backing the next request will see this cause first.",
                    })
                  }
                >
                  Support them further
                </Button>
              </div>
            </section>
          </div>
        )}
      </V3ResponsiveModal>
    </>
  );
}
