"use client";

import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { GoldRingAvatar, V3ResponsiveModal } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { formatCount, renderTemplate } from "./studioLogic";
import type { GuestDossier, OutreachTone } from "./types";
import type { StudioState } from "./useStudio";

interface GuestDrawerProps {
  studio: StudioState;
}

const DOSSIER_DELAY_MS = 1200;

/** Stand-in for the real research pipeline's output. */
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

const TONES: OutreachTone[] = ["warm", "direct", "playful"];

export function GuestDrawer({ studio }: GuestDrawerProps) {
  const guest = studio.guests.find((g) => g.id === studio.openGuestId) ?? null;

  const [tone, setTone] = useState<OutreachTone>("warm");
  // Generated dossiers live here, not in the studio state: they're a demo of
  // the research step, keyed by guest so switching guests doesn't inherit one.
  const [generated, setGenerated] = useState<Record<string, GuestDossier>>({});
  const [generating, setGenerating] = useState(false);

  // Reset the composer whenever a different guest opens, so the tone the host
  // last used on someone else doesn't silently carry over.
  const [composerFor, setComposerFor] = useState(studio.openGuestId);
  if (composerFor !== studio.openGuestId) {
    setComposerFor(studio.openGuestId);
    setTone("warm");
    setGenerating(false);
  }

  const dossier = guest ? guest.dossier ?? generated[guest.id] ?? null : null;

  const template = studio.data.outreachTemplates.find((t) => t.tone === tone) ?? studio.data.outreachTemplates[0];

  const message = useMemo(() => {
    if (!guest || !template) return "";
    return renderTemplate(template.body, {
      guest: guest.name,
      podcast: studio.data.podcast.name,
      host: studio.data.podcast.hostName,
      votes: formatCount(guest.votes),
      topQuestion: guest.topQuestions[0] ?? "…",
    });
  }, [guest, template, studio.data.podcast.name, studio.data.podcast.hostName]);

  const handleGenerate = () => {
    if (!guest) return;
    setGenerating(true);
    window.setTimeout(() => {
      setGenerated((prev) => ({ ...prev, [guest.id]: CANNED_DOSSIER }));
      setGenerating(false);
      toast.success("Dossier ready");
    }, DOSSIER_DELAY_MS);
  };

  return (
    <V3ResponsiveModal
      isOpen={!!guest}
      onClose={() => studio.openGuest(null)}
      title={guest?.name ?? ""}
      maxWidth="max-w-2xl"
    >
      {guest && (
        <div className="space-y-7 px-6 pb-8">
          {/* Identity */}
          <div className="flex flex-wrap items-center gap-4">
            <GoldRingAvatar
              name={guest.name}
              imageUrl={guest.imageUrl ? imageUrlOr(guest.imageUrl, "") : null}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <div className="font-author text-lg font-semibold text-gray-900 dark:text-white">{guest.name}</div>
              <div className="text-sm text-gray-500 dark:text-gray-400">
                {guest.handle && <span className="font-mono">{guest.handle} · </span>}
                <span className="tabular-nums">{formatCount(guest.votes)}</span> votes
              </div>
            </div>
            {guest.isReal && (
              <Button variant="secondary" size="sm" asChild>
                <a href={guest.nominationUrl} target="_blank" rel="noopener noreferrer">
                  Open nomination page ↗
                </a>
              </Button>
            )}
          </div>

          {/* What fans want asked */}
          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              What fans want asked
            </h4>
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

          {/* Top voters */}
          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Top voters</h4>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              {guest.topVoters.map((v) => (
                <div key={v} className="flex items-center gap-2">
                  {/* RAW src (here: none) — HexagonVoterAvatar owns its own
                      resolve/proxy chain; pre-proxying makes it proxy a proxy
                      and silently fall back to initials (team gotcha g66). */}
                  <HexagonVoterAvatar src={null} alt={v} initials={initialsOf(v)} size="sm" />
                  <span className="text-sm text-gray-700 dark:text-gray-200">{v}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Dossier */}
          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Research dossier</h4>
            {dossier ? (
              <div className="mt-3 space-y-4">
                <p className="text-[15px] leading-relaxed text-gray-700 dark:text-gray-200">{dossier.summary}</p>

                <div className="border-l-2 border-[#947845]/50 pl-3 dark:border-[#FFCC5F]/50">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#947845] dark:text-[#FFCC5F]">
                    Why now
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-gray-700 dark:text-gray-200">{dossier.whyNow}</p>
                </div>

                <div>
                  <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Angles</div>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                    {dossier.angles.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                    Recent work
                  </div>
                  <ul className="mt-2 space-y-1 text-sm text-gray-700 dark:text-gray-200">
                    {dossier.recentWork.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  data-copy-dossier
                  onClick={() =>
                    void copyText(
                      [
                        `${guest.name}: prep notes`,
                        "",
                        dossier.summary,
                        "",
                        `Why now: ${dossier.whyNow}`,
                        "",
                        "Angles:",
                        ...dossier.angles.map((a) => `- ${a}`),
                        "",
                        "Recent work:",
                        ...dossier.recentWork.map((w) => `- ${w}`),
                      ].join("\n"),
                      "Dossier copied"
                    )
                  }
                >
                  Copy dossier
                </Button>
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-gray-300 p-5 dark:border-white/15">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No dossier yet. Pull together who they are, why now, and the angles worth taking.
                </p>
                <Button
                  size="sm"
                  className="mt-3"
                  disabled={generating}
                  data-generate-dossier
                  onClick={handleGenerate}
                >
                  {generating ? "Generating…" : "Generate dossier"}
                </Button>
              </div>
            )}
          </section>

          {/* Outreach */}
          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Outreach</h4>
            <div className="mt-3 flex gap-1" role="tablist" aria-label="Message tone">
              {TONES.map((t) => {
                const label = studio.data.outreachTemplates.find((x) => x.tone === t)?.label ?? t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={t === tone}
                    data-tone={t}
                    onClick={() => setTone(t)}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      t === tone
                        ? "bg-dld-violet text-white"
                        : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div
              data-outreach-message
              className="mt-3 whitespace-pre-wrap rounded-xl border border-gray-200 bg-gray-50 p-4 text-[15px] leading-relaxed text-gray-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-100"
            >
              {message}
            </div>

            <Button
              className="mt-3"
              size="sm"
              data-copy-outreach
              onClick={() =>
                void copyText(message, "Outreach copied", "Paste it into your DMs or email.")
              }
            >
              Copy message
            </Button>
          </section>
        </div>
      )}
    </V3ResponsiveModal>
  );
}
