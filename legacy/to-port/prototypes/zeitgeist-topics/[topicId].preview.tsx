import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  topicData,
  topicsById,
  ShareTopicButton,
  TopicActivityStrip,
  TopicFanWallSection,
  TopicFAQSection,
  TopicFeaturedCampaignCard,
  TopicHero,
  TopicNominationsSection,
  TopicPodcastsInConvoSection,
  TopicSpeakersInConvoSection,
  TopicSponsorsSection,
  TopicVotesSection,
  type TopicData,
} from "@/prototypes/zeitgeist/components";

interface StoredGeneratedTopic {
  id: string;
  question: string;
  summary?: string;
  tags?: string[];
  urgencyScore?: number;
  reasoning?: string;
  sourceUrl?: string;
  sourceOutlet?: string;
}

/**
 * Inner topic page — `/prototypes/zeitgeist-topics/<topicId>`.
 *
 * Renders the mock topic by default. If the route id matches one of the
 * AI-generated topics that the outer index page stored in `localStorage`,
 * we splice that topic's question / summary / tags / source over the mock
 * so the page reads like a real, freshly-generated topic page. Everything
 * else (speakers, podcasts, fans, etc.) stays as the mock — partial
 * dynamic data, matching the v1 prototype.
 */
export default function TopicInnerPreviewPage() {
  const router = useRouter();
  const topicId = (router.query.topicId as string | undefined) ?? topicData.id;

  // Hydrate the generated-topic overlay client-side; SSR has no access to
  // localStorage so we mount with the mock and then upgrade on the client.
  const [generated, setGenerated] = useState<StoredGeneratedTopic | null>(null);
  useEffect(() => {
    if (typeof window === "undefined" || !topicId) return;
    try {
      const raw = localStorage.getItem("zeitgeistGeneratedTopics");
      if (!raw) return;
      const parsed: StoredGeneratedTopic[] = JSON.parse(raw);
      const match = parsed.find((t) => t.id === topicId);
      if (match) setGenerated(match);
    } catch {
      /* ignore parse errors — fall back to mock */
    }
  }, [topicId]);

  // Resolve the topic from the registry (e.g. "who-killed-btc" → btcTopicData),
  // falling back to the canonical mock for any unknown id.
  const base: TopicData = topicsById[topicId] ?? { ...topicData, id: topicId };

  const data: TopicData = generated
    ? {
        ...base,
        id: topicId,
        question: generated.question,
        summary: generated.summary ?? base.summary,
        tags: generated.tags && generated.tags.length > 0 ? generated.tags : base.tags,
        sources:
          generated.sourceUrl && generated.sourceOutlet
            ? [
                {
                  id: `gen-${generated.id}-source`,
                  outlet: generated.sourceOutlet,
                  outletShort: generated.sourceOutlet.slice(0, 8),
                  headline: generated.reasoning ?? generated.question,
                  snippet: generated.summary,
                  url: generated.sourceUrl,
                  publishedLabel: "just now",
                },
                ...base.sources,
              ]
            : base.sources,
      }
    : base;

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Slim top bar with a back link to the index */}
      <div className="sticky top-0 z-30 w-full border-b border-neutral-200 bg-white/90 backdrop-blur dark:border-neutral-900 dark:bg-neutral-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <Link
            href="/prototypes/zeitgeist-topics"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All topics
          </Link>
          <div className="flex items-center gap-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">
              {generated ? "AI-generated topic" : "Trending topic"}
            </div>
            <ShareTopicButton data={data} />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl">
        <TopicSponsorsSection data={data} section="presenting" />
        <TopicHero data={data} />
        <TopicActivityStrip data={data} />
        <TopicFeaturedCampaignCard data={data} />
        <TopicPodcastsInConvoSection data={data} />
        <TopicSpeakersInConvoSection data={data} />
        <TopicNominationsSection data={data} />
        <TopicVotesSection data={data} />
        <TopicFanWallSection data={data} />
        <TopicSponsorsSection data={data} section="tiers" />
        <TopicFAQSection data={data} />
      </main>
    </div>
  );
}
