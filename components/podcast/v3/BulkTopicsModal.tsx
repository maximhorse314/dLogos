"use client";

import React, { useState } from "react";
import { Lightbulb, HelpCircle, Trash2, AlertCircle, CheckCircle2, Copy, Check } from "lucide-react";
import { V3ResponsiveModal } from "@/components/v3/V3ResponsiveModal";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";

interface ParsedTopic {
  speaker: string;
  type?: "question" | "statement";
  title: string;
  description?: string;
  source_url?: string;
}

interface PodcastInfo {
  name: string;
  host?: string;
  description?: string;
  feed_url?: string;
}

interface BulkTopicsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  podcast: PodcastInfo;
  onSuccess: () => void;
}

function buildClaudePrompt(podcast: PodcastInfo): string {
  const lines: string[] = [];

  lines.push(`You are generating topics and questions for the podcast "${podcast.name}".`);
  if (podcast.host) lines.push(`Host: ${podcast.host}`);
  if (podcast.description) lines.push(`Description: ${podcast.description}`);
  if (podcast.feed_url) lines.push(`RSS Feed: ${podcast.feed_url}`);

  lines.push(`
Generate a list of topics and questions as a JSON array. Use this exact format:

[
  {
    "speaker": "@twitterhandle",
    "type": "question",
    "title": "The topic or question text (max 500 characters)",
    "description": "Optional additional context",
    "source_url": "https://optional-source.com"
  }
]

Rules:
- "speaker" is required — a valid Twitter/X handle starting with @
- "title" is required — the topic or question text, max 500 characters
- "type" is optional — either "question" or "statement" (omit to auto-classify)
- "description" is optional — extra context or explanation
- "source_url" is optional — URL to a source or reference

Output ONLY the raw JSON array. No explanation, no markdown code fences.`);

  return lines.join("\n");
}

const EXAMPLE_JSON = `[
  {
    "speaker": "@elonmusk",
    "type": "question",
    "title": "How do you prioritize between Tesla, SpaceX, and xAI?",
    "description": "Optional extra context"
  },
  {
    "speaker": "@elonmusk",
    "type": "statement",
    "title": "Elon's views on AGI timelines have shifted dramatically since 2020"
  }
]`;

function parseTopicsJson(raw: string): { topics: ParsedTopic[]; errors: string[] } {
  const errors: string[] = [];
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return { topics: [], errors: ["Invalid JSON — could not parse input."] };
  }

  if (!Array.isArray(parsed)) {
    return { topics: [], errors: ["Expected a JSON array at the top level."] };
  }

  const topics: ParsedTopic[] = [];

  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i] as Record<string, unknown>;
    const prefix = `Item ${i + 1}`;

    if (!item || typeof item !== "object") {
      errors.push(`${prefix}: must be an object.`);
      continue;
    }

    if (!item.speaker || typeof item.speaker !== "string" || item.speaker.trim() === "") {
      errors.push(`${prefix}: "speaker" is required (e.g. "@username").`);
      continue;
    }

    if (!item.title || typeof item.title !== "string" || item.title.trim() === "") {
      errors.push(`${prefix}: "title" is required.`);
      continue;
    }

    if (item.title.length > 500) {
      errors.push(`${prefix}: "title" must be 500 characters or fewer (got ${item.title.length}).`);
      continue;
    }

    if (item.type && item.type !== "question" && item.type !== "statement") {
      errors.push(`${prefix}: "type" must be "question" or "statement" (or omit for auto-classification).`);
      continue;
    }

    topics.push({
      speaker: item.speaker.trim(),
      type: item.type as "question" | "statement" | undefined,
      title: item.title.trim(),
      description: typeof item.description === "string" ? item.description.trim() : undefined,
      source_url: typeof item.source_url === "string" ? item.source_url.trim() : undefined,
    });
  }

  return { topics, errors };
}

export function BulkTopicsModal({ open, onOpenChange, podcastId, podcast, onSuccess }: BulkTopicsModalProps) {
  const [step, setStep] = useState<"paste" | "review" | "result">("paste");
  const [raw, setRaw] = useState("");
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [topics, setTopics] = useState<ParsedTopic[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ succeeded: number; failed: number } | null>(null);
  const [promptCopied, setPromptCopied] = useState(false);
  const { accessToken } = useAccessToken();

  async function handleCopyPrompt() {
    await navigator.clipboard.writeText(buildClaudePrompt(podcast));
    setPromptCopied(true);
    setTimeout(() => setPromptCopied(false), 2000);
  }

  function handleClose() {
    onOpenChange(false);
    // Reset after close animation
    setTimeout(() => {
      setStep("paste");
      setRaw("");
      setParseErrors([]);
      setTopics([]);
      setResult(null);
    }, 300);
  }

  function handleParse() {
    const { topics: parsed, errors } = parseTopicsJson(raw.trim());
    setParseErrors(errors);
    if (errors.length === 0 && parsed.length > 0) {
      setTopics(parsed);
      setStep("review");
    }
  }

  function handleRemove(index: number) {
    setTopics((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit() {
    if (!accessToken) {
      toast({ title: "Not authenticated", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);
    try {
      const body = {
        topics: topics.map((t) => ({
          podcast_id: podcastId,
          speaker_x_handle: t.speaker,
          title: t.title,
          ...(t.type && { type: t.type }),
          ...(t.description && { description: t.description }),
          ...(t.source_url && { source_url: t.source_url }),
        })),
      };

      const res = await fetch("/api/v2/admin/topics/bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        toast({ title: "Error", description: data.message || data.error || "Request failed", variant: "destructive" });
        return;
      }

      const { succeeded, failed } = data.data.summary;
      setResult({ succeeded, failed });
      setStep("result");

      if (succeeded > 0) {
        onSuccess();
      }
    } catch (err) {
      toast({ title: "Error", description: (err as Error).message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  }

  const title =
    step === "paste" ? "Bulk Add Topics" : step === "review" ? `Review ${topics.length} Topic${topics.length !== 1 ? "s" : ""}` : "Done";

  return (
    <V3ResponsiveModal isOpen={open} onClose={handleClose} title={title} maxWidth="max-w-2xl">
      <div className="px-6 pb-6">
        {step === "paste" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Paste a JSON array of topics generated by Claude. Each item needs a <code className="text-xs bg-gray-100 dark:bg-white/10 px-1 py-0.5 rounded">speaker</code> and <code className="text-xs bg-gray-100 dark:bg-white/10 px-1 py-0.5 rounded">title</code>. The <code className="text-xs bg-gray-100 dark:bg-white/10 px-1 py-0.5 rounded">type</code> is optional (auto-classified if omitted).
              </p>
              <button
                onClick={handleCopyPrompt}
                className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-dld-white/10 text-gray-600 dark:text-gray-400 hover:border-dld-violet/40 hover:text-dld-violet transition-colors"
                title="Copy prompt to use in Claude"
              >
                {promptCopied ? (
                  <><Check className="w-3.5 h-3.5 text-emerald-500" /><span className="text-emerald-500">Copied</span></>
                ) : (
                  <><Copy className="w-3.5 h-3.5" />Copy Prompt</>
                )}
              </button>
            </div>

            <textarea
              value={raw}
              onChange={(e) => { setRaw(e.target.value); setParseErrors([]); }}
              placeholder={EXAMPLE_JSON}
              rows={12}
              className="w-full font-mono text-xs bg-gray-50 dark:bg-white/[0.04] border border-gray-200 dark:border-dld-white/10 rounded-xl p-3 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors resize-none"
            />

            {parseErrors.length > 0 && (
              <div className="rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 p-3 space-y-1">
                {parseErrors.map((err, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-red-500 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-red-600 dark:text-red-400">{err}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={handleClose}
                className="px-4 py-2 text-sm rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleParse}
                disabled={!raw.trim()}
                className="px-4 py-2 text-sm rounded-lg bg-dld-violet text-white font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-dld-violet/90 transition-colors"
              >
                Parse &amp; Preview
              </button>
            </div>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-4">
            <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
              {topics.map((t, i) => (
                <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-dld-white/10">
                  <div className="flex-shrink-0 mt-0.5">
                    {t.type === "question" ? (
                      <HelpCircle className="w-4 h-4 text-blue-400" />
                    ) : t.type === "statement" ? (
                      <Lightbulb className="w-4 h-4 text-dld-goldInk" />
                    ) : (
                      <div className="w-4 h-4 rounded-full border-2 border-gray-300 dark:border-gray-600" title="Type auto-classified" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900 dark:text-white leading-snug">{t.title}</p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-xs text-dld-violet/80">{t.speaker}</span>
                      {!t.type && <span className="text-xs text-gray-400 dark:text-gray-500 italic">type: auto</span>}
                      {t.description && <span className="text-xs text-gray-400 dark:text-gray-500 truncate max-w-xs">{t.description}</span>}
                    </div>
                  </div>
                  <button
                    onClick={() => handleRemove(i)}
                    className="flex-shrink-0 p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors"
                    title="Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-between gap-2 pt-1">
              <button
                onClick={() => setStep("paste")}
                className="px-4 py-2 text-sm rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
              >
                Back
              </button>
              <button
                onClick={handleSubmit}
                disabled={isSubmitting || topics.length === 0}
                className="px-4 py-2 text-sm rounded-lg bg-dld-violet text-white font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-dld-violet/90 transition-colors flex items-center gap-2"
              >
                {isSubmitting && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                Add {topics.length} Topic{topics.length !== 1 ? "s" : ""}
              </button>
            </div>
          </div>
        )}

        {step === "result" && result && (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-500" />
              <div>
                <p className="text-base font-semibold text-gray-900 dark:text-white">
                  {result.succeeded} topic{result.succeeded !== 1 ? "s" : ""} added
                </p>
                {result.failed > 0 && (
                  <p className="text-sm text-red-500 mt-1">{result.failed} failed</p>
                )}
              </div>
            </div>
            <div className="flex justify-center">
              <button
                onClick={handleClose}
                className="px-6 py-2 text-sm rounded-lg bg-dld-violet text-white font-medium hover:bg-dld-violet/90 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </V3ResponsiveModal>
  );
}
