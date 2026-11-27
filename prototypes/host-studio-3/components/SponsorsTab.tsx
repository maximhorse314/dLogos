"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Inbox, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import {
  dealSplit, formatUsd, liveCampaigns, PLATFORM_FEE_PCT, PODCAST_SURFACE_LABEL, sortSponsors,
  sponsorAssetBlocks, surfaceKind,
} from "./studioLogic";
import type { Sponsor, SponsorStatus } from "./types";
import type { StudioState } from "./useStudio";

interface SponsorsTabProps {
  studio: StudioState;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";
const PODCAST_SURFACE = PODCAST_SURFACE_LABEL;
const RATINGS = [1, 2, 3, 4, 5];

/**
 * Brand monogram. initialsOf() takes first+last WORD initials, which yields a
 * lone "A" for a one-word brand like AG1 — too thin to read as a mark. Fall
 * back to the first two characters for single-word names.
 */
function brandMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return initialsOf(name);
  return Array.from(words[0] ?? name).slice(0, 2).join("").toUpperCase();
}

/**
 * A logo tile that stays legible in both themes.
 *
 * The Rivian wordmark is black text plus a brand-yellow accent (#ffb100), so
 * the usual dark-mode trick of inverting a monochrome mark is wrong here — it
 * would swing the yellow to blue and misrepresent the brand. Instead the mark
 * always sits on its own white tile, in both themes, which is also how a press
 * kit would ask for it to be used.
 */
function SponsorMark({ name, logoSrc }: { name: string; logoSrc: string | null }) {
  if (logoSrc) {
    return (
      <div className="flex h-14 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-white p-2.5 ring-1 ring-gray-200 dark:ring-white/15">
        {/* eslint-disable-next-line @next/next/no-img-element -- prototype: local static asset, no loader needed. */}
        <img
          src={logoSrc}
          alt={`${name} logo`}
          data-sponsor-logo={name}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  }
  // We host no other brand's logo — initials stand in.
  return (
    <div className="flex h-14 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
      <span className="font-author text-lg font-semibold tracking-[-0.02em] text-gray-500 dark:text-gray-400">
        {brandMonogram(name)}
      </span>
    </div>
  );
}

/** Same three-column relationship read as a beneficiary's, different context. */
function RelationshipList({ label, names }: { label: string; names: string[] }) {
  return (
    <div data-sponsor-rel={label.toLowerCase()} className="rounded-lg border border-gray-200 p-3 dark:border-white/10">
      <div className="text-[10px] uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">{label}</div>
      {names.length === 0 ? (
        <p className="mt-1.5 text-xs text-gray-400 dark:text-gray-500">None yet.</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {names.map((n) => (
            <li key={n} className="text-sm text-gray-700 dark:text-gray-200">
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Where a sponsorship runs, named rather than listed: "the show page" and "one
 * campaign" are different products, and a host deciding what to sell next needs
 * to see which of the two each row is.
 */
function SurfaceChips({ surfaces, id }: { surfaces: string[]; id: string }) {
  if (surfaces.length === 0) {
    return (
      <span data-sponsor-surfaces={id} className="text-xs text-gray-400 dark:text-gray-500">
        No surface picked yet
      </span>
    );
  }
  return (
    <div data-sponsor-surfaces={id} className="flex flex-wrap items-center gap-1">
      <span className="text-[11px] text-gray-500 dark:text-gray-400">Runs on</span>
      {surfaces.map((surface) => {
        const nomination = surfaceKind(surface) === "nomination";
        return (
          <span
            key={surface}
            data-sponsor-surface-chip={surface}
            data-sponsor-surface-kind={nomination ? "nomination" : "podcast"}
            className={`font-mono rounded-full border px-2 py-0.5 text-[10px] ${
              nomination
                ? "border-dld-violet/30 text-dld-violet dark:border-dld-violet/40 dark:text-violet-300"
                : "border-gray-200 text-gray-500 dark:border-white/10 dark:text-gray-400"
            }`}
          >
            {nomination ? `${surface} nomination page` : "Your podcast page"}
          </span>
        );
      })}
    </div>
  );
}

/** The standing badge. Three states, because a finished sponsorship is not a lost one. */
function StatusBadge({ status }: { status: SponsorStatus }) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
        <Check className="h-3 w-3" />
        Active sponsor
      </span>
    );
  }
  if (status === "ended") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300">
        Finished
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2.5 py-1 text-[11px] font-semibold text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
      Wanted, not signed
    </span>
  );
}

export function SponsorsTab({ studio }: SponsorsTabProps) {
  const { sponsorNetwork, sponsorProposals } = studio.data;
  const sponsors = sortSponsors(studio.sponsors);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<SponsorStatus>("desired");
  const [surfaces, setSurfaces] = useState<string[]>([PODCAST_SURFACE]);
  const [notes, setNotes] = useState("");

  const open = sponsors.find((s) => s.id === studio.openSponsorId) ?? null;
  const assets = sponsorAssetBlocks(studio.data);
  const surfaceOptions = [
    PODCAST_SURFACE,
    ...liveCampaigns(studio.data.campaigns, studio.guests).map((c) => c.guestName),
  ];

  // The review form, per open sponsor. Reset on the sponsor rather than on the
  // modal: a note typed for one brand appearing under another would be worse
  // than losing it.
  const savedReview = open ? studio.sponsorReviews[open.id] ?? null : null;
  const [rating, setRating] = useState(0);
  const [reviewNote, setReviewNote] = useState("");
  const [shareWithSponsor, setShareWithSponsor] = useState(true);

  useEffect(() => {
    const existing = open ? studio.sponsorReviews[open.id] : undefined;
    setRating(existing?.rating ?? 0);
    setReviewNote(existing?.note ?? "");
    setShareWithSponsor(existing?.visibleToSponsor ?? true);
    // Only when the sponsor changes: re-running on every review write would
    // stamp the form back over what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id]);

  const toggleSurface = (s: string) =>
    setSurfaces((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const submit = () => {
    if (studio.addSponsor({ name, status, surfaces, notes })) {
      setName("");
      setNotes("");
      setSurfaces([PODCAST_SURFACE]);
      setStatus("desired");
      setAdding(false);
    }
  };

  const saveReview = (s: Sponsor) => {
    if (rating < 1) {
      toast.error("Give it a rating first.", { description: "One to five, on how the relationship ran." });
      return;
    }
    studio.rateSponsor(s.id, s.name, {
      rating,
      note: reviewNote.trim(),
      visibleToSponsor: shareWithSponsor,
    });
  };

  const inputClass =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white";

  return (
    <div className="space-y-10">
      {/* 1 — Existing sponsors */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Your sponsors</span>
            <h2 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
              Current sponsors
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Who&rsquo;s backing the show today, who you want next, what each one has been worth, and which
              campaigns they sit on.
            </p>
          </div>
          <Button size="sm" data-sponsor-add-open onClick={() => setAdding(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add sponsor
          </Button>
        </div>

        <ul className="space-y-3">
          {sponsors.map((s) => {
            const split = s.deal ? dealSplit(s.deal.grossCents, s.deal.feePct) : null;
            const reviewed = studio.sponsorReviews[s.id] ?? null;
            return (
              <li key={s.id} data-sponsor-row={s.id} data-sponsor-status={s.status}>
                <div className={`${CARD} flex flex-wrap items-center gap-4`}>
                  <SponsorMark name={s.name} logoSrc={s.logoSrc} />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-author font-semibold text-gray-900 dark:text-white">{s.name}</span>
                      {!s.isReal && (
                        <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                      )}
                      {reviewed && (
                        <span
                          data-sponsor-rated={s.id}
                          className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]"
                        >
                          <Star className="h-3 w-3" fill="currentColor" />
                          {reviewed.rating} of 5
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{s.category}</p>
                    <div className="mt-1.5">
                      <SurfaceChips surfaces={s.surfaces} id={s.id} />
                    </div>
                    {split && (
                      <p
                        data-sponsor-gross={s.id}
                        className="font-mono mt-1.5 text-[11px] tabular-nums text-gray-500 dark:text-gray-400"
                      >
                        {formatUsd(split.grossCents)} gross · you keep {formatUsd(split.showCents)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-shrink-0 flex-wrap items-center gap-3">
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {s.status === "ended" && s.deal?.endedOn ? `ended ${s.deal.endedOn}` : `since ${s.since}`}
                    </span>
                    <StatusBadge status={s.status} />
                    <Button
                      variant="secondary"
                      size="sm"
                      data-sponsor-open={s.id}
                      onClick={() => studio.openSponsor(s.id)}
                    >
                      Relationship
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 2 — Inbound proposals */}
      <section className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Inbox aria-hidden className="h-4 w-4 text-dld-violet" />
            <h3 className="font-author hs3-h-sec text-gray-900 dark:text-white">
              Brands that want to back the show
            </h3>
            <span className="font-mono rounded-full border border-gray-200 px-2 py-0.5 text-[10px] uppercase tracking-widest text-gray-400 dark:border-white/10 dark:text-gray-500">
              {sponsorProposals.length} inbound
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Brands asking to back one open request. Each offer is for that campaign only, and the split is the
            same {PLATFORM_FEE_PCT}% the rest of your money carries.
          </p>
        </div>

        <ul className="space-y-3">
          {sponsorProposals.map((p) => {
            const decision = studio.proposalDecisions[p.id] ?? null;
            const split = dealSplit(p.offerCents, PLATFORM_FEE_PCT);
            return (
              <li
                key={p.id}
                data-sponsor-proposal={p.id}
                data-proposal-decision={decision ?? "waiting"}
                className={`${CARD} ${decision === "declined" ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-start gap-4">
                  <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
                    <span className="font-author text-sm font-semibold text-gray-500 dark:text-gray-400">
                      {brandMonogram(p.brand)}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-author font-semibold text-gray-900 dark:text-white">{p.brand}</span>
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">{p.category}</span>
                    </div>
                    <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                      Wants to back the{" "}
                      <span className="font-semibold">{p.nomination}</span> request. {p.termLabel}.
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{p.note}</p>
                    <p
                      data-proposal-split={p.id}
                      className="font-mono mt-2 text-[11px] tabular-nums text-gray-500 dark:text-gray-400"
                    >
                      {formatUsd(split.grossCents)} offered · {formatUsd(split.platformCents)} platform fee ·
                      you keep {formatUsd(split.showCents)}
                    </p>
                  </div>

                  <div className="flex flex-shrink-0 flex-col items-end gap-2">
                    <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                      {p.receivedOn}
                    </span>
                    {decision === "accepted" ? (
                      <span
                        data-proposal-state={p.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                      >
                        <Check className="h-3 w-3" /> Accepted
                      </span>
                    ) : decision === "declined" ? (
                      <span
                        data-proposal-state={p.id}
                        className="rounded-full bg-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300"
                      >
                        Declined
                      </span>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          data-proposal-accept={p.id}
                          onClick={() => studio.decideProposal(p.id, p.brand, p.nomination, "accepted")}
                        >
                          Accept
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          data-proposal-decline={p.id}
                          onClick={() => studio.decideProposal(p.id, p.brand, p.nomination, "declined")}
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Illustrative offers. These brands are real, the proposals are not, and nothing is sent to anyone from
          this screen.
        </p>
      </section>

      {/* 3 — The network */}
      <section className="space-y-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Sponsor network</span>
          <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Brands that want to back the show
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Founding partners get first access to the dLogos sponsor network: brands that want to back real
            dialogue. Tell us who fits and we make the introduction.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sponsorNetwork.map((n) => {
            const requested = studio.requestedIntroIds.includes(n.id);
            return (
              <div
                key={n.id}
                data-network-sponsor={n.id}
                data-intro-requested={requested ? "true" : "false"}
                className={`${CARD} flex flex-col`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
                    <span className="font-author text-sm font-semibold text-gray-500 dark:text-gray-400">
                      {brandMonogram(n.name)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-author truncate font-semibold text-gray-900 dark:text-white">
                        {n.name}
                      </span>
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                    </div>
                    <span className="mt-1 inline-block rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                      {n.category}
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-gray-500 dark:text-gray-400">Audience match</span>
                    <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                      {n.matchPct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995]"
                      style={{ width: `${n.matchPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4">
                  {requested ? (
                    <span
                      data-intro-state={n.id}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 px-3 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      <Check className="h-4 w-4" />
                      Intro requested
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      data-request-intro={n.id}
                      onClick={() => studio.requestIntro(n.id, n.name)}
                    >
                      Request intro
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Network matches shown here are illustrative. These are example brand fits for this audience, not
          live availability or an existing relationship.
        </p>
      </section>

      {/* Add sponsor */}
      <V3ResponsiveModal isOpen={adding} onClose={() => setAdding(false)} title="Add a sponsor" maxWidth="max-w-lg">
        <div data-sponsor-add-modal className="space-y-5 px-6 pb-8">
          <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            Add one you already work with, or one you want. A sponsor you want is labeled as such everywhere it
            appears, including to your team.
          </p>

          <div>
            <label className="block text-xs text-gray-500 dark:text-gray-400" htmlFor="sponsor-name">
              Name
            </label>
            <input
              id="sponsor-name"
              data-sponsor-name
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Brand name"
              className={`${inputClass} mt-1`}
            />
          </div>

          <div>
            <span className="block text-xs text-gray-500 dark:text-gray-400">Where you stand</span>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {([
                { id: "active", label: "Already a sponsor" },
                { id: "desired", label: "One I want" },
              ] as const).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={status === o.id}
                  data-sponsor-status-pick={o.id}
                  onClick={() => setStatus(o.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    status === o.id
                      ? "bg-dld-violet text-white"
                      : "border border-gray-200 text-gray-600 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-300"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-gray-500 dark:text-gray-400">Where it runs</span>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {surfaceOptions.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={surfaces.includes(s)}
                  data-sponsor-surface={s}
                  onClick={() => toggleSurface(s)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    surfaces.includes(s)
                      ? "bg-dld-violet text-white"
                      : "border border-gray-200 text-gray-600 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-300"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-500 dark:text-gray-400" htmlFor="sponsor-notes">
              What the sponsorship covers
            </label>
            <input
              id="sponsor-notes"
              data-sponsor-notes
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Read live, one campaign, anything your team should know"
              className={`${inputClass} mt-1`}
            />
          </div>

          <Button size="sm" data-sponsor-add-submit onClick={submit}>
            Add to the list
          </Button>
        </div>
      </V3ResponsiveModal>

      {/* Relationship */}
      <V3ResponsiveModal
        isOpen={!!open}
        onClose={() => studio.openSponsor(null)}
        title={open?.name ?? ""}
        maxWidth="max-w-2xl"
      >
        {open && (
          <div data-sponsor-modal={open.id} className="space-y-7 px-6 pb-8">
            <div className="flex flex-wrap items-center gap-3">
              <SponsorMark name={open.name} logoSrc={open.logoSrc} />
              <div className="min-w-0 flex-1">
                <div className="font-author text-lg font-semibold text-gray-900 dark:text-white">{open.name}</div>
                <div className="text-sm text-gray-500 dark:text-gray-400">
                  {open.category} ·{" "}
                  {open.status === "active"
                    ? `since ${open.since}`
                    : open.status === "ended"
                      ? `ran ${open.deal?.startedOn ?? open.since} to ${open.deal?.endedOn ?? "recently"}`
                      : "not signed yet"}
                </div>
              </div>
            </div>

            {open.notes && (
              <p className="rounded-lg border border-gray-200 p-3 text-sm leading-relaxed text-gray-700 dark:border-white/10 dark:text-gray-200">
                {open.notes}
              </p>
            )}

            {/* Terms */}
            <section data-sponsor-deal={open.id}>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">The deal</h4>
              {open.deal ? (
                (() => {
                  const split = dealSplit(open.deal.grossCents, open.deal.feePct);
                  const rows = [
                    { k: "started", label: "Started", value: open.deal.startedOn, note: open.deal.lengthLabel },
                    {
                      k: "gross", label: "Revenue to date", value: formatUsd(split.grossCents),
                      note: open.deal.endedOn ? `Closed ${open.deal.endedOn}` : "Still running",
                    },
                    {
                      k: "fee", label: `dLogos share, ${open.deal.feePct}%`, value: formatUsd(split.platformCents),
                      note: "The same fee your pledges carry",
                    },
                    {
                      k: "kept", label: "What you keep", value: formatUsd(split.showCents),
                      note: `${formatUsd(split.grossCents)} less ${formatUsd(split.platformCents)}`,
                    },
                  ];
                  return (
                    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                      {rows.map((r) => (
                        <div
                          key={r.k}
                          data-deal-row={r.k}
                          className="rounded-lg border border-gray-200 px-4 py-3 dark:border-white/10"
                        >
                          <dt className="text-[11px] uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
                            {r.label}
                          </dt>
                          <dd className="font-author mt-1 text-lg font-semibold tabular-nums text-gray-900 dark:text-white">
                            {r.value}
                          </dd>
                          <dd className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{r.note}</dd>
                        </div>
                      ))}
                    </dl>
                  );
                })()
              ) : (
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  No terms yet. This one is on your wish list, so there is nothing to report.
                </p>
              )}
            </section>

            {/* Where it runs */}
            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Where it runs</h4>
              <div className="mt-2">
                <SurfaceChips surfaces={open.surfaces} id={`modal-${open.id}`} />
              </div>
            </section>

            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                Where they stand on your campaigns
              </h4>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <RelationshipList label="Supported" names={open.relationship.supported} />
                <RelationshipList label="Considering" names={open.relationship.considering} />
                <RelationshipList label="Invited" names={open.relationship.invited} />
              </div>
            </section>

            {/* The review, once it is over */}
            {open.status === "ended" && (
              <section data-sponsor-review={open.id} className="border-t border-gray-100 pt-5 dark:border-white/5">
                <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                  How it went
                </h4>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Your read on the relationship, for the next host who is offered it and for your own records.
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {RATINGS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${n} of 5`}
                      aria-pressed={rating === n}
                      data-review-rating={n}
                      onClick={() => setRating(n)}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${
                        rating >= n
                          ? "border-[#947845]/40 bg-[#947845]/10 text-[#947845] dark:border-[#FFCC5F]/40 dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]"
                          : "border-gray-200 text-gray-500 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-400"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">
                    {rating > 0 ? `${rating} of 5` : "Not rated yet"}
                  </span>
                </div>

                <textarea
                  data-review-note
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  rows={3}
                  placeholder="What worked, what you would ask for next time"
                  className={`${inputClass} mt-3 resize-y`}
                />

                <button
                  type="button"
                  role="switch"
                  aria-checked={shareWithSponsor}
                  data-review-visible={shareWithSponsor ? "true" : "false"}
                  onClick={() => setShareWithSponsor((v) => !v)}
                  className="mt-3 flex w-full items-start gap-3 rounded-lg border border-gray-200 p-3 text-left dark:border-white/10"
                >
                  <span
                    aria-hidden
                    className={`mt-0.5 flex h-5 w-9 flex-shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      shareWithSponsor ? "bg-dld-violet" : "bg-gray-200 dark:bg-white/15"
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-white transition-transform ${
                        shareWithSponsor ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">
                    {shareWithSponsor ? "Show this to the sponsor." : "Keep this to your team."}
                    <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                      {shareWithSponsor
                        ? `${open.name} can read the rating and the note.`
                        : "Only people with access to this studio can read it."}
                    </span>
                  </span>
                </button>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button size="sm" data-review-save={open.id} onClick={() => saveReview(open)}>
                    Save the review
                  </Button>
                  {savedReview && (
                    <span
                      data-review-saved={open.id}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      Saved: {savedReview.rating} of 5,{" "}
                      {savedReview.visibleToSponsor ? "visible to them" : "team only"}
                    </span>
                  )}
                </div>
              </section>
            )}

            <section className="border-t border-gray-100 pt-5 dark:border-white/5">
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                What to send them
              </h4>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Built from this show&rsquo;s own figures, so nothing in them needs checking before you press send.
              </p>
              <ul data-sponsor-assets className="mt-3 space-y-2">
                {assets.map((a) => (
                  <li
                    key={a.id}
                    data-sponsor-asset={a.id}
                    className="rounded-lg border border-gray-200 p-3 dark:border-white/10"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                      {a.label}
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{a.body}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-2.5"
                      data-sponsor-asset-copy={a.id}
                      onClick={() => void copyText(a.body, "Copied", "Paste it into the email as it is.")}
                    >
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
                    </Button>
                  </li>
                ))}
              </ul>
            </section>

            <Button
              size="sm"
              data-sponsor-propose={open.id}
              onClick={() => {
                toast.success(`Proposal drafted for ${open.name}`, {
                  description: "Prototype: nothing is sent. The real studio attaches these assets.",
                });
                studio.openSponsor(null);
              }}
            >
              Draft a proposal
            </Button>
          </div>
        )}
      </V3ResponsiveModal>
    </div>
  );
}
