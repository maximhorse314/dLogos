"use client";

import React, { useMemo, useState } from "react";
import { Copy, Megaphone, Twitter } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { DebateData, PodcastInConsideration } from "./types";
import { SideRingAvatar } from "./SideRingAvatar";
import { debateToastClassName } from "./toastTheme";

interface CallOnHostModalProps {
  data: DebateData;
  podcast: PodcastInConsideration | null;
  open: boolean;
  onClose: () => void;
}

type Tone = "friendly" | "punchy" | "wonky";

const TONES: { id: Tone; label: string; sublabel: string }[] = [
  { id: "friendly", label: "Friendly", sublabel: "Warm ask, low-key pressure" },
  { id: "punchy", label: "Punchy", sublabel: "Are you in or not?" },
  { id: "wonky", label: "Wonky", sublabel: "Why this matters now" },
];

function buildMessage(
  tone: Tone,
  data: DebateData,
  podcast: PodcastInConsideration,
  shareUrl: string
): string {
  const handle = podcast.hostHandle ?? `@${podcast.host.split(" ")[0].toLowerCase()}`;
  const a = data.speakerA.name;
  const b = data.speakerB.name;
  const aFirst = data.speakerA.name.split(" ")[0];
  const bFirst = data.speakerB.name.split(" ")[0];
  const pot = Math.round((data.potCentsA + data.potCentsB) / 100).toLocaleString();
  const motion = data.motion;

  switch (tone) {
    case "friendly":
      return `${handle} this debate needs to happen on your show: ${a} vs ${b} on "${motion}". $${pot} is already backing it. Would love to see you host it 🙏\n\n${shareUrl}`;
    case "punchy":
      return `${handle} you in or not? ${aFirst} vs ${bFirst} on "${motion}". Pot is at $${pot} and climbing. First host to accept becomes the judge — and walks away with a cut.\n\n${shareUrl}`;
    case "wonky":
      return `${handle} this is the most important conversation happening in AI right now: ${a} vs ${b} on "${motion}". Your show is uniquely positioned to host the version that actually moves the discourse forward.\n\n${shareUrl}`;
  }
}

export function CallOnHostModal({ data, podcast, open, onClose }: CallOnHostModalProps) {
  const [tone, setTone] = useState<Tone>("friendly");
  const [editedText, setEditedText] = useState<string | null>(null);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "https://dlogos.com/prototypes/debate";
    return `${window.location.origin}/prototypes/debate`;
  }, []);

  const presetText = useMemo(
    () => (podcast ? buildMessage(tone, data, podcast, shareUrl) : ""),
    [tone, data, podcast, shareUrl]
  );

  // Reset edited text whenever tone or target host changes.
  React.useEffect(() => {
    setEditedText(null);
  }, [tone, podcast?.id]);

  const finalText = editedText ?? presetText;

  if (!podcast) return null;

  const onPostX = () => {
    const params = new URLSearchParams({ text: finalText });
    window.open(
      `https://twitter.com/intent/tweet?${params.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
    toast.message("Opening X", {
      description: `Tagging ${podcast.host} — finish posting in the new tab.`,
      position: "bottom-right",
      className: debateToastClassName(),
    });
  };

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(finalText);
      toast.message("Message copied", {
        description: `Paste it wherever you want to call on ${podcast.host}.`,
        position: "bottom-right",
        className: debateToastClassName(),
      });
    } catch {
      toast.error("Couldn't copy", { position: "bottom-right" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg border-neutral-200 bg-white p-0 text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white">
        {/* Header — speakers + host */}
        <div className="border-b border-neutral-200 px-6 pt-6 pb-5 dark:border-neutral-900">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">
            <Megaphone className="h-3.5 w-3.5" />
            Call on the host
          </div>
          <h2 className="mt-2 text-xl font-extrabold text-neutral-900 dark:text-white">
            Get {podcast.host} to host this debate
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            Post a public ask on X. The first host who accepts becomes the judge.
          </p>

          {/* Speakers + podcast trio */}
          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900/40">
            <div className="flex items-center gap-2">
              <SideRingAvatar side="A" src={data.speakerA.image} alt={data.speakerA.name} size={36} glow={false} />
              <span className="font-author text-sm italic text-neutral-500">vs</span>
              <SideRingAvatar side="B" src={data.speakerB.image} alt={data.speakerB.name} size={36} glow={false} />
            </div>
            <div className="flex-1 text-center text-xs italic leading-snug text-neutral-600 dark:text-neutral-400">
              &ldquo;{data.motion}&rdquo;
            </div>
            <div
              className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-md p-[2px]"
              style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={podcast.image}
                alt={podcast.name}
                className="h-full w-full rounded-[4px] object-cover"
              />
            </div>
          </div>
        </div>

        {/* Tone chips */}
        <div className="px-6 pt-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500 dark:text-neutral-600">
            Pick a tone
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTone(t.id)}
                className={`rounded-lg border px-3 py-2 text-left transition ${
                  tone === t.id
                    ? "border-violet-500 bg-violet-50 dark:border-violet-400 dark:bg-violet-400/10"
                    : "border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
                }`}
              >
                <div className={`text-xs font-bold ${tone === t.id ? "text-violet-700 dark:text-violet-300" : "text-neutral-900 dark:text-white"}`}>
                  {t.label}
                </div>
                <div className="mt-0.5 text-[10px] leading-tight text-neutral-500">
                  {t.sublabel}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Editable preview */}
        <div className="px-6 pt-4">
          <div className="flex items-baseline justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500 dark:text-neutral-600">
              Preview
            </div>
            <div className="text-[10px] text-neutral-500">{finalText.length} chars</div>
          </div>
          <textarea
            value={finalText}
            onChange={(e) => setEditedText(e.target.value)}
            rows={6}
            className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 font-mono text-xs leading-relaxed text-neutral-800 outline-none transition focus:border-violet-500 focus:ring-1 focus:ring-violet-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
          />
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 px-6 pb-6 pt-4 sm:flex-row">
          <button
            type="button"
            onClick={onPostX}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-black dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100"
          >
            <Twitter className="h-4 w-4" />
            Post on X
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm font-semibold text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 sm:flex-shrink-0"
          >
            <Copy className="h-4 w-4" />
            Copy text
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
