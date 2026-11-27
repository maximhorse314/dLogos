import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Hash, Loader2, MessageCircle, Sparkles, TrendingUp, Wand2 } from "lucide-react";
import { GoldRingAvatar } from "@/components/v3";
import { Card, CardContent } from "@/components/ui/card";
import { trendingTopicsIndex, Counter, topicData } from "@/prototypes/zeitgeist/components";

type IndexTopic = (typeof trendingTopicsIndex)[number];

const STORAGE_KEY = "zeitgeistGeneratedTopics";

interface StoredGeneratedTopic {
  id: string;
  question: string;
  tags: string[];
  summary?: string;
  reasoning?: string;
  urgencyScore?: number;
  sourceUrl?: string;
  sourceOutlet?: string;
  generatedAt: string; // ISO
}

/** Pull AP/Reuters/etc. + URL out of the AI prompt's "[[outlet]] (url)" suffix. */
function extractSourceFromSummary(summary?: string): { url?: string; outlet?: string; cleaned?: string } {
  if (!summary) return {};
  const m = summary.match(/\[\[([^\]]+)\]\]\s*\(([^)]+)\)\s*$/);
  if (!m) return { cleaned: summary };
  return {
    outlet: m[1].trim(),
    url: m[2].trim(),
    cleaned: summary.slice(0, m.index).trim(),
  };
}

/** Build an IndexTopic for the grid from a generated topic + the mock's speaker images. */
function generatedToIndexTopic(g: StoredGeneratedTopic): IndexTopic {
  return {
    id: g.id,
    question: g.question,
    summary: extractSourceFromSummary(g.summary).cleaned ?? g.summary ?? "",
    tags: g.tags?.length ? g.tags : ["AI"],
    conversationsCountThisWeek: Math.floor(Math.random() * 900) + 80,
    fanSignalCount: Math.floor(Math.random() * 5000) + 500,
    heroSpeakerImages: topicData.speakersInConvo.slice(0, 3).map((s) => s.image),
  };
}

function TopicCard({ topic, isGenerated }: { topic: IndexTopic; isGenerated?: boolean }) {
  return (
    <Link href={`/prototypes/zeitgeist-topics/${topic.id}`}>
      <Card
        className={`group h-full border transition hover:shadow-lg dark:hover:shadow-none ${
          isGenerated
            ? "border-violet-400/50 bg-gradient-to-br from-violet-50/60 to-white hover:border-violet-500 dark:border-violet-400/30 dark:from-violet-500/5 dark:to-transparent"
            : "border-gray-200 hover:border-dld-violet/40 dark:border-dld-white/10 dark:bg-dld-white/[0.03]"
        }`}
      >
        <CardContent className="flex h-full flex-col p-5">
          {/* generated badge */}
          {isGenerated && (
            <div className="mb-2 inline-flex w-fit items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
              <Wand2 className="h-2.5 w-2.5" />
              AI generated · just now
            </div>
          )}

          {/* tags */}
          <div className="flex flex-wrap gap-1.5">
            {topic.tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400"
              >
                <Hash className="h-2.5 w-2.5" />
                {t}
              </span>
            ))}
          </div>

          {/* question */}
          <h3 className="font-author mt-3 line-clamp-3 text-xl font-bold leading-tight text-neutral-900 group-hover:text-dld-violet dark:text-white sm:text-2xl">
            {topic.question}
          </h3>

          {/* summary */}
          <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            {topic.summary}
          </p>

          {/* stats */}
          <div className="mt-4 flex items-center gap-4 text-[11px]">
            <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
              <MessageCircle className="h-3.5 w-3.5 text-violet-500" />
              <span className="font-bold tabular-nums text-neutral-900 dark:text-white">
                <Counter value={topic.conversationsCountThisWeek} />
              </span>
              <span className="text-neutral-500">convos</span>
            </div>
            <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span className="font-bold tabular-nums text-neutral-900 dark:text-white">
                <Counter value={topic.fanSignalCount} />
              </span>
              <span className="text-neutral-500">signals</span>
            </div>
          </div>

          {/* speakers + CTA */}
          <div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <div className="flex -space-x-2">
              {topic.heroSpeakerImages.slice(0, 4).map((src, i) => (
                <GoldRingAvatar key={i} name={`speaker-${i}`} imageUrl={src} size="sm" />
              ))}
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-dld-violet">
              Open topic
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

/**
 * Outer / index page for the zeitgeist topic prototype. Grid of trending
 * topics; each card deep-links into the inner topic page. Lives at
 * `/prototypes/zeitgeist-topics` (preview-only — excluded from prod build
 * via the .preview.tsx extension).
 */
export default function ZeitgeistTopicsIndexPreviewPage() {
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [generated, setGenerated] = useState<StoredGeneratedTopic[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Restore previously-generated topics on mount.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setGenerated(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  const handleGenerate = async () => {
    setIsGenerating(true);
    setGenerateError(null);
    try {
      const res = await fetch("/api/v2/topics/generate-urgent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: 5 }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || json.error || "Failed to generate topics");
      const fresh: StoredGeneratedTopic[] = (json.data?.topics ?? []).map((t: any, idx: number) => {
        const { url, outlet } = extractSourceFromSummary(t.summary);
        return {
          id: `generated-${Date.now()}-${idx}`,
          question: t.question,
          tags: t.tags ?? ["AI"],
          summary: t.summary,
          reasoning: t.reasoning,
          urgencyScore: t.urgencyScore,
          sourceUrl: url,
          sourceOutlet: outlet,
          generatedAt: json.data?.generatedAt ?? new Date().toISOString(),
        };
      });
      const merged = [...fresh, ...generated].slice(0, 25); // cap so localStorage stays small
      setGenerated(merged);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {
        /* localStorage quota or disabled — keep in-memory only */
      }
      setTagFilter(null);
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : "Failed to generate topics");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClearGenerated = () => {
    setGenerated([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  };

  const generatedAsIndex = useMemo<IndexTopic[]>(() => generated.map(generatedToIndexTopic), [generated]);
  const allTopics = useMemo<IndexTopic[]>(
    () => [...generatedAsIndex, ...trendingTopicsIndex],
    [generatedAsIndex]
  );

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const t of allTopics) for (const tag of t.tags) set.add(tag);
    return Array.from(set);
  }, [allTopics]);

  const filtered = useMemo(
    () => (tagFilter ? allTopics.filter((t) => t.tags.includes(tagFilter)) : allTopics),
    [tagFilter, allTopics]
  );

  const generatedIds = useMemo(() => new Set(generated.map((g) => g.id)), [generated]);

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Top eyebrow */}
      <div className="sticky top-0 z-30 w-full border-b border-violet-500/20 bg-gradient-to-r from-white via-neutral-50 to-white dark:from-neutral-950 dark:via-black dark:to-neutral-950">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden />
            Zeitgeist · Trending topics
          </div>
          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">
            Updated continuously
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-6">
        {/* Hero */}
        <section className="py-12 text-center">
          <h1 className="font-author mx-auto max-w-3xl text-4xl font-bold leading-[1.05] tracking-tight text-neutral-900 dark:text-white sm:text-5xl">
            What the world wants to talk about.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 sm:text-base">
            Topics that fans are pushing into the podcast feed. Pick one to see who&apos;s covered it, who fans want next, and where it should land.
          </p>

          {/* Generate-new-topics CTA — calls /api/v2/topics/generate-urgent (OpenAI + web_search) */}
          <div className="mx-auto mt-6 flex max-w-xl flex-col items-center gap-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-sm font-bold text-white shadow-md transition hover:from-violet-500 hover:to-fuchsia-500 disabled:cursor-wait disabled:opacity-70"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating urgent topics…
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    Generate new topics
                  </>
                )}
              </button>
              {generated.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearGenerated}
                  className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-600 transition hover:border-neutral-400 hover:text-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
                >
                  Clear {generated.length} generated
                </button>
              )}
            </div>
            {generateError && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                <AlertCircle className="h-3 w-3" />
                {generateError}
              </div>
            )}
          </div>

          {/* Tag filter chips */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setTagFilter(null)}
              className={`rounded-full px-3 py-1.5 font-semibold transition ${
                tagFilter === null
                  ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                  : "border border-neutral-300 text-neutral-600 hover:border-neutral-400 hover:text-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
              }`}
            >
              All
            </button>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTagFilter(t)}
                className={`rounded-full px-3 py-1.5 font-semibold transition ${
                  tagFilter === t
                    ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                    : "border border-neutral-300 text-neutral-600 hover:border-neutral-400 hover:text-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        </section>

        {/* Topic grid */}
        <section className="pb-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((t) => (
              <TopicCard key={t.id} topic={t} isGenerated={generatedIds.has(t.id)} />
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-12 text-center text-sm text-neutral-500 dark:border-neutral-700">
              No topics under <span className="font-semibold">#{tagFilter}</span> yet. Clear the filter to see all.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
