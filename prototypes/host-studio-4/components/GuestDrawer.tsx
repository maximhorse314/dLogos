"use client";

import React, { useEffect, useRef, useState } from "react";
import { Globe, Mail, MessageCircle, Smartphone, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { X as XMark } from "@/components/ui/atoms/icons/components/X";
import { imageUrlOr } from "@/lib/images/renderable";
import { copyText } from "./copyText";
import { GtmPlan } from "./GtmPlan";
import { initialsOf } from "./initials";
import { SidePanel } from "./SidePanel";
import { formatCount, outreachVariant, renderTemplate, showsGtmPlan } from "./studioLogic";
import type { GuestDossier, GuestStatus, OutreachChannel } from "./types";
import type { StudioState } from "./useStudio";

interface GuestDrawerProps {
  studio: StudioState;
}

const DOSSIER_DELAY_MS = 1200;
const REGEN_DELAY_MS = 900;

const CANNED_DOSSIER: GuestDossier = {
  summary:
    "Assembled from public writing, recent appearances and the questions your own listeners submitted. Treat it as a starting point for prep, not a script.",
  whyNow:
    "Fan demand for this guest has climbed for three straight weeks, and nobody in your category has booked them yet.",
  angles: [
    "The claim they are best known for, pushed one step further than any previous interview",
    "The strongest published objection to their position, put to them directly",
    "What they would need to see to change their mind",
  ],
  recentWork: ["Recent long-form essay", "Conference talk from this year"],
};

/** Channel comes first because it changes the shape of the message. */
const CHANNELS: Array<{ id: OutreachChannel; label: string; Icon: React.ComponentType<{ className?: string }>; note: string }> = [
  { id: "email", label: "Email", Icon: Mail, note: "Room for the whole case." },
  { id: "dm", label: "X DM", Icon: MessageCircle, note: "One paragraph, no subject line." },
  { id: "text", label: "Text", Icon: Smartphone, note: "Two sentences. Assume they are walking." },
];

const STATUS_ORDER: GuestStatus[] = ["new", "interested", "contacted", "scheduled", "appeared", "archived"];
const STATUS_LABEL: Record<GuestStatus, string> = {
  new: "New",
  interested: "Interested",
  contacted: "Contacted",
  scheduled: "Scheduled",
  appeared: "Appeared",
  archived: "Archived",
};

/** Section heading, one shape for all eight sections. */
function SectionHead({ children }: { children: React.ReactNode }) {
  return <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">{children}</h4>;
}

/**
 * The guest side panel: the shared SidePanel shell, filled with a guest.
 *
 * Section order is the host's reading order: who they are, how wanted they
 * are, the prep, what fans want covered, where they've been, the outreach
 * that acts on all of it, then who is behind the demand and where it came from.
 */
export function GuestDrawer({ studio }: GuestDrawerProps) {
  const guest = studio.guests.find((g) => g.id === studio.openGuestId) ?? null;

  const [dossierOpen, setDossierOpen] = useState(false);
  const [channel, setChannel] = useState<OutreachChannel>("email");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [freshInput, setFreshInput] = useState("");
  const [variant, setVariant] = useState(-1);
  const [regenerating, setRegenerating] = useState(false);
  const [generated, setGenerated] = useState<Record<string, GuestDossier>>({});
  const [generating, setGenerating] = useState(false);
  const outreachRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // A different guest means a different conversation: reset the composer so
  // the register chosen for someone else never carries over silently.
  const [composerFor, setComposerFor] = useState(studio.openGuestId);
  if (composerFor !== studio.openGuestId) {
    setComposerFor(studio.openGuestId);
    setChannel("email");
    setTemplateId(null);
    setFreshInput("");
    setVariant(-1);
    setRegenerating(false);
    setGenerating(false);
    setDossierOpen(false);
  }
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [studio.openGuestId]);

  /**
   * Opened by a "Reach out" button rather than by the row: land on the
   * composer instead of the top of the panel. The timeout waits for the panel
   * to have mounted; the focus flag is cleared either way so a later open of
   * the same guest starts at the top, as a plain click should.
   */
  useEffect(() => {
    if (!guest || studio.guestDrawerFocus !== "outreach") return;
    const id = window.setTimeout(() => {
      outreachRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      studio.clearGuestDrawerFocus();
    }, 120);
    return () => window.clearTimeout(id);
  }, [guest, studio]);

  const channelTemplates = studio.data.outreachTemplates.filter((t) => t.channel === channel);
  const template = channelTemplates.find((t) => t.id === templateId) ?? channelTemplates[0];

  const dossier = guest ? guest.dossier ?? generated[guest.id] ?? null : null;

  const message = (() => {
    if (!guest || !template) return "";
    const base = renderTemplate(template.body, {
      guest: guest.name,
      podcast: studio.data.podcast.name,
      host: studio.data.podcast.hostName,
      votes: formatCount(guest.votes),
      topQuestion: guest.topQuestions[0] ?? "…",
    });
    return variant >= 0 ? outreachVariant(base, freshInput, variant) : base;
  })();

  /**
   * The input is OPTIONAL and the button honours that. Refusing to run on an
   * empty field made a field labeled optional the one thing blocking the
   * action; with nothing typed a canned angle stands in.
   */
  const handleRegenerate = () => {
    const hadInput = freshInput.trim().length > 0;
    setRegenerating(true);
    window.setTimeout(() => {
      setVariant((v) => v + 1);
      setRegenerating(false);
      toast.success(hadInput ? "Rewritten with your line" : "Rewritten with a fresh angle", {
        description: "Simulated. Regenerate again for another shape.",
      });
    }, REGEN_DELAY_MS);
  };

  const handleGenerate = () => {
    if (!guest) return;
    setGenerating(true);
    window.setTimeout(() => {
      setGenerated((prev) => ({ ...prev, [guest.id]: CANNED_DOSSIER }));
      setGenerating(false);
      toast.success("Dossier ready");
    }, DOSSIER_DELAY_MS);
  };

  const pill = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
      active ? "bg-dld-violet text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
    }`;

  if (!guest) return null;

  const maxSourceVotes = Math.max(...guest.voteSources.map((s) => s.votes), 1);

  return (
    <SidePanel
      name="guest-panel"
      id={guest.id}
      label={guest.name}
      kicker="Guest request"
      scrollRef={scrollRef}
      onClose={() => studio.openGuest(null)}
      headerRight={
        <>
          <label className="sr-only" htmlFor="guest-panel-stage">
            Stage
          </label>
          <select
            id="guest-panel-stage"
            data-guest-panel-stage
            value={guest.status}
            onChange={(e) => {
              const next = e.target.value as GuestStatus;
              studio.setGuestStatus(guest.id, next);
              toast.success(`Moved ${guest.name} to ${STATUS_LABEL[next]}`);
            }}
            className="rounded-lg border border-gray-200 bg-transparent px-2 py-1 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:text-gray-200"
          >
            {STATUS_ORDER.map((sv) => (
              <option key={sv} value={sv}>
                {STATUS_LABEL[sv]}
              </option>
            ))}
          </select>
        </>
      }
    >
            {/* 1 — Who they are + where to find them */}
            <div>
              <div className="flex flex-wrap items-center gap-4">
                <GoldRingAvatar
                  name={guest.name}
                  imageUrl={guest.imageUrl ? imageUrlOr(guest.imageUrl, "") : null}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-author text-lg font-semibold text-gray-900 dark:text-white">
                    {guest.name}
                  </div>
                  <p className="mt-0.5 text-sm leading-relaxed text-gray-600 dark:text-gray-300">{guest.bio}</p>
                </div>
              </div>
              <div data-guest-socials className="mt-3 flex flex-wrap items-center gap-2">
                {guest.handle ? (
                  <a
                    href={`https://x.com/${guest.handle.replace(/^@/, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 rounded-full border border-gray-200 px-2.5 py-1 text-[11.5px] text-gray-600 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/10 dark:text-gray-300 dark:hover:text-white"
                  >
                    <XMark className="h-3 w-auto [&_path]:fill-current" /> {guest.handle}
                  </a>
                ) : (
                  <span className="flex items-center gap-1.5 rounded-full border border-dashed border-gray-300 px-2.5 py-1 text-[11.5px] text-gray-400 dark:border-white/15 dark:text-gray-500">
                    <Globe className="h-3 w-3" /> Profile links pending
                  </span>
                )}
                <span className="text-[11px] text-gray-400 dark:text-gray-500">
                  Bio and links are researched and filled in by dLogos agents.
                </span>
              </div>
            </div>

            {/* 2 — Stats */}
            <section data-panel-stats>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { k: "Votes", v: formatCount(guest.votes) },
                  { k: "This week", v: guest.votesThisWeek > 0 ? `+${guest.votesThisWeek}` : "0" },
                  { k: "Questions", v: formatCount(guest.topQuestions.length) },
                ].map((c) => (
                  <div
                    key={c.k}
                    className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5 dark:border-white/5 dark:bg-white/[0.03]"
                  >
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-gray-400 dark:text-gray-500">
                      {c.k}
                    </div>
                    <div className="font-author mt-1 text-lg font-semibold tabular-nums text-gray-900 dark:text-white">
                      {c.v}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 3 — Research dossier, folded behind a read-more */}
            <section>
              <SectionHead>Research dossier</SectionHead>
              {dossier ? (
                <div className="mt-3 space-y-4">
                  <p className="text-[15px] leading-relaxed text-gray-700 dark:text-gray-200">
                    {dossier.summary}
                  </p>
                  {dossierOpen && (
                    <>
                      <div className="border-l-2 border-[#947845]/50 pl-3 dark:border-[#FFCC5F]/50">
                        <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#947845] dark:text-[#FFCC5F]">
                          Why now
                        </div>
                        <p className="mt-1 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                          {dossier.whyNow}
                        </p>
                      </div>
                      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                        {dossier.angles.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-dossier-toggle
                      aria-expanded={dossierOpen}
                      onClick={() => setDossierOpen((v) => !v)}
                      className="text-sm font-medium text-dld-violet hover:underline"
                    >
                      {dossierOpen ? "Show less" : "Read more"}
                    </button>
                    {dossierOpen && (
                      <Button
                        variant="secondary"
                        size="sm"
                        data-copy-dossier
                        onClick={() =>
                          void copyText(`${guest.name} prep notes\n\n${dossier.summary}`, "Research copied")
                        }
                      >
                        Copy research
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-dashed border-gray-300 p-5 dark:border-white/15">
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    No dossier yet. Pull together who they are, why now, and the angles worth taking.
                  </p>
                  <Button size="sm" className="mt-3" disabled={generating} data-generate-dossier onClick={handleGenerate}>
                    {generating ? "Generating…" : "Generate dossier"}
                  </Button>
                </div>
              )}
            </section>

            {/* 4 — What fans want discussed */}
            <section>
              <SectionHead>What fans want discussed</SectionHead>
              <ul className="mt-3 space-y-2.5">
                {guest.topQuestions.map((q) => (
                  <li
                    key={q}
                    className="border-l-2 border-dld-violet/40 pl-3 text-[15px] leading-relaxed text-gray-700 dark:text-gray-200"
                  >
                    {q}
                  </li>
                ))}
              </ul>
            </section>

            {/* 5 — Recent appearances */}
            <section>
              <SectionHead>Recent appearances</SectionHead>
              <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/5">
                {guest.appearances.map((a) => (
                  <li key={a.id} data-appearance={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-gray-800 dark:text-gray-100">{a.title}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">{a.showName}</div>
                    </div>
                    {a.isOwnShow && (
                      <span className="rounded-full bg-[#947845]/10 px-2 py-0.5 text-[11px] font-semibold text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                        Your show
                      </span>
                    )}
                    <span className="font-mono flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
                      {a.dateLabel}
                    </span>
                  </li>
                ))}
                {guest.appearances.length === 0 && (
                  <li className="py-3 text-sm text-gray-500 dark:text-gray-400">Nothing on record.</li>
                )}
              </ul>
              <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">
                Appearance history is illustrative in this prototype.
              </p>
            </section>

            {/* The run-up — only once this request is actually moving */}
            {showsGtmPlan(guest.status, studio.startedNominationIds.includes(guest.id)) && (
              <GtmPlan studio={studio} guestName={guest.name} />
            )}

            {/* 6 — Outreach */}
            <section ref={outreachRef} data-outreach-section>
              <SectionHead>Outreach</SectionHead>

              <div className="mt-3">
                <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                  1. Channel
                </div>
                <div className="mt-2 flex flex-wrap gap-1" role="tablist" aria-label="Outreach channel">
                  {CHANNELS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={id === channel}
                      data-outreach-channel={id}
                      onClick={() => {
                        setChannel(id);
                        setTemplateId(null);
                        setVariant(-1);
                      }}
                      className={`flex items-center gap-1.5 ${pill(id === channel)}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                  {CHANNELS.find((c) => c.id === channel)?.note}
                </p>
              </div>

              <div className="mt-4">
                <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                  2. Template
                </div>
                <div className="mt-2 flex flex-wrap gap-1" role="tablist" aria-label="Message template">
                  {channelTemplates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={t.id === (template?.id ?? "")}
                      data-outreach-template={t.id}
                      onClick={() => {
                        setTemplateId(t.id);
                        setVariant(-1);
                      }}
                      className={pill(t.id === (template?.id ?? ""))}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <label
                  className="block text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400"
                  htmlFor="fresh-input"
                >
                  3. Optional: your angle
                </label>
                <input
                  id="fresh-input"
                  data-fresh-input
                  type="text"
                  value={freshInput}
                  onChange={(e) => setFreshInput(e.target.value)}
                  placeholder="Add anything you want woven in"
                  className="mt-2 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
                />
                <p className="mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                  Leave it empty and Regenerate picks an angle from what your board already shows.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  disabled={regenerating}
                  data-regenerate
                  onClick={handleRegenerate}
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  {regenerating ? "Rewriting…" : "Regenerate with AI"}
                </Button>
              </div>

              <div
                data-outreach-message
                className="mt-3 whitespace-pre-wrap rounded-xl border border-gray-200 bg-gray-50 p-4 text-[15px] leading-relaxed text-gray-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-100"
              >
                {message}
              </div>
              <p className="mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                Rewrites are simulated: a line is spliced into the template, not generated by a model.
              </p>

              <Button
                className="mt-3"
                size="sm"
                data-copy-outreach
                onClick={() => void copyText(message, "Outreach copied", "Paste it into your DMs or email.")}
              >
                Copy message
              </Button>
            </section>

            {/* 7 — Top fans */}
            <section>
              <SectionHead>Top fans</SectionHead>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                {guest.topVoters.map((v) => (
                  <div key={v} className="flex items-center gap-2">
                    <HexagonVoterAvatar src={null} alt={v} initials={initialsOf(v)} size="sm" />
                    <span className="text-sm text-gray-700 dark:text-gray-200">{v}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* 8 — Where the votes came from */}
            <section data-vote-sources>
              <SectionHead>Where the votes came from</SectionHead>
              <ul className="mt-3 space-y-2.5">
                {guest.voteSources.map((src) => (
                  <li key={src.label} data-vote-source={src.label}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-gray-700 dark:text-gray-200">{src.label}</span>
                      <span className="font-mono flex-shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                        {formatCount(src.votes)}
                      </span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-dld-violet/60"
                        style={{ width: `${Math.max(3, (src.votes / maxSourceVotes) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">
                Sums to the {formatCount(guest.votes)} votes above. Channel mix is illustrative.
              </p>
            </section>

            {guest.isReal && (
              <Button variant="secondary" size="sm" asChild>
                <a href={guest.nominationUrl} target="_blank" rel="noopener noreferrer">
                  Open nomination page ↗
                </a>
              </Button>
            )}
    </SidePanel>
  );
}
