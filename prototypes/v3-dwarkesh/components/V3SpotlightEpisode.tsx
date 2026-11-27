"use client";

import React, { useState, useEffect, useRef } from "react";
import { Lightbulb, HelpCircle, Tag, Share2, ArrowRight, Headphones, MessageCircle, Heart, Star, Bookmark } from "lucide-react";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

interface SpotlightInsight {
  text: string;
  tags: string[];
}

interface SpotlightQuestion {
  text: string;
}

interface EpisodeActivity {
  icon: "listened" | "question" | "favorited" | "bookmarked" | "highlight";
  user: string;
  action: string;
  time: string;
}

export interface SpotlightEpisodeData {
  title: string;
  guestName: string;
  guestImage?: string;
  date: string;
  duration: string;
  youtubeUrl: string;
  insights: SpotlightInsight[];
  unansweredQuestions: SpotlightQuestion[];
  recentActivity?: EpisodeActivity[];
}

const INITIAL_LIMIT = 3;

function InsightsSection({ insights, onShare }: { insights: SpotlightInsight[]; onShare?: (context: ShareContext) => void }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? insights : insights.slice(0, INITIAL_LIMIT);
  const hasMore = insights.length > INITIAL_LIMIT;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Lightbulb className="w-4 h-4 text-dld-gold2" />
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white uppercase tracking-wider">Key Takeaways</h4>
      </div>
      <ul className="space-y-3">
        {visible.map((insight, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex-shrink-0 w-5 h-5 rounded-full bg-dld-violet/15 text-dld-violet text-[10px] font-bold flex items-center justify-center mt-0.5">
              {i + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{insight.text}</p>
              <div className="flex items-center gap-1.5 mt-1.5">
                {insight.tags.length > 0 && (
                  <>
                    <Tag className="w-3 h-3 text-gray-400 dark:text-gray-600" />
                    {insight.tags.map((tag) => (
                      <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
                        {tag}
                      </span>
                    ))}
                  </>
                )}
                <button
                  onClick={() => onShare?.({ type: "claim", claim: insight.text, agreeCount: 0, disagreeCount: 0 })}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5 ml-auto"
                  title="Share takeaway"
                >
                  <Share2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {hasMore && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-3 text-xs text-dld-violet hover:text-dld-violet/80 transition-colors"
        >
          {expanded ? "Show less" : `See all ${insights.length} takeaways`}
        </button>
      )}
    </div>
  );
}

function QuestionsSection({ questions, onShare, onAskQuestion }: { questions: SpotlightQuestion[]; onShare?: (context: ShareContext) => void; onAskQuestion?: (questionText: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? questions : questions.slice(0, INITIAL_LIMIT);
  const hasMore = questions.length > INITIAL_LIMIT;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <HelpCircle className="w-4 h-4 text-amber-400" />
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white uppercase tracking-wider">Still Unanswered</h4>
      </div>
      <ul className="space-y-2">
        {visible.map((q, i) => (
          <li key={i} className="flex gap-2 items-start group">
            <span className="text-amber-400/60 mt-0.5">?</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-gray-500 dark:text-gray-400 italic leading-relaxed">{q.text}</p>
              <div className="flex items-center gap-2 mt-1.5">
                <button
                  onClick={() => onAskQuestion?.(q.text)}
                  className="text-[11px] text-gray-400 dark:text-gray-600 hover:text-dld-violet border border-gray-200 dark:border-dld-white/10 hover:border-dld-violet/30 rounded-full px-2.5 py-0.5 transition-all opacity-0 group-hover:opacity-100"
                >
                  Ask Dwarkesh
                </button>
                <button
                  onClick={() => onShare?.({ type: "topic", text: q.text, topicType: "question", upvotes: 0, submitter: "community" })}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5 opacity-0 group-hover:opacity-100"
                  title="Share question"
                >
                  <Share2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {hasMore && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-3 text-xs text-dld-violet hover:text-dld-violet/80 transition-colors"
        >
          {expanded ? "Show less" : `See all ${questions.length} questions`}
        </button>
      )}
    </div>
  );
}

const ICON_MAP = {
  listened: Headphones,
  question: MessageCircle,
  favorited: Heart,
  bookmarked: Bookmark,
  highlight: Star,
};

const DEFAULT_ACTIVITY: EpisodeActivity[] = [
  { icon: "listened", user: "Sarah K.", action: "listened to this episode", time: "2m ago" },
  { icon: "question", user: "Raj M.", action: "asked about orbital compute costs", time: "5m ago" },
  { icon: "favorited", user: "Alex T.", action: "favorited this episode", time: "8m ago" },
  { icon: "highlight", user: "Priya S.", action: "highlighted the space solar insight", time: "12m ago" },
  { icon: "listened", user: "James W.", action: "finished listening", time: "15m ago" },
  { icon: "question", user: "Mia C.", action: "asked about Tesla's self-driving loop", time: "18m ago" },
  { icon: "bookmarked", user: "David L.", action: "bookmarked for later", time: "22m ago" },
  { icon: "favorited", user: "Emma R.", action: "favorited the DDR bottleneck insight", time: "25m ago" },
  { icon: "listened", user: "Noah P.", action: "is listening now", time: "just now" },
  { icon: "highlight", user: "Zara H.", action: "highlighted the gas turbine supply chain point", time: "31m ago" },
];

function EpisodeActivityTicker({ activities }: { activities: EpisodeActivity[] }) {
  const [offset, setOffset] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ROW_HEIGHT = 28;
  const VISIBLE = 6;

  useEffect(() => {
    intervalRef.current = setInterval(() => {
      setOffset((prev) => (prev + 1) % activities.length);
    }, 4000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [activities.length]);

  // Render enough items so the sliding transition always has content
  const rendered = Array.from({ length: VISIBLE + 1 }, (_, i) => activities[(offset + i) % activities.length]);

  return (
    <div className="relative mt-5 overflow-hidden" style={{ height: VISIBLE * ROW_HEIGHT, "--row-h": `${ROW_HEIGHT}px` } as React.CSSProperties}>
      {/* Top fade */}
      <div className="absolute top-0 left-0 right-0 h-6 bg-gradient-to-b from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />
      {/* Bottom fade */}
      <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />

      <div
        className="flex flex-col"
        style={{
          transform: `translateY(-${ROW_HEIGHT}px)`,
          animation: "tickerSlide 4s ease-in-out infinite",
        }}
      >
        {rendered.map((item, i) => {
          const Icon = ICON_MAP[item.icon];
          return (
            <div
              key={`${offset}-${i}`}
              className="flex items-center gap-2.5 px-1"
              style={{ height: ROW_HEIGHT }}
            >
              <Icon className="w-3 h-3 text-gray-300/40 dark:text-gray-600/40 flex-shrink-0" />
              <p className="text-[11px] text-gray-500/70 leading-none truncate">
                <span className="text-gray-400/80 font-medium">{item.user}</span>{" "}
                {item.action}
              </p>
              <span className="text-[10px] text-gray-300/50 dark:text-gray-600/50 flex-shrink-0 ml-auto tabular-nums">{item.time}</span>
            </div>
          );
        })}
      </div>

      <style jsx>{`
        @keyframes tickerSlide {
          0%, 15% { transform: translateY(0); }
          25%, 100% { transform: translateY(calc(var(--row-h) * -1)); }
        }
      `}</style>
    </div>
  );
}

interface V3SpotlightEpisodeProps {
  episode: SpotlightEpisodeData;
  onShare?: (context: ShareContext) => void;
  onAskQuestion?: (questionText: string) => void;
}

function getYoutubeEmbedUrl(url: string) {
  const match = url.match(/(?:v=|\/)([\w-]{11})/);
  return match ? `https://www.youtube.com/embed/${match[1]}` : url;
}

export function V3SpotlightEpisode({ episode, onShare, onAskQuestion }: V3SpotlightEpisodeProps) {
  return (
    <V3SectionHeader
      title="Featured Episode"
      subtitle="The episode Dwarkesh wants you to see"
    >
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Video embed — takes 3 of 5 columns */}
        <div className="lg:col-span-3">
          <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-gray-200 dark:border-dld-white/10 bg-black">
            <iframe
              src={getYoutubeEmbedUrl(episode.youtubeUrl)}
              title={episode.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 w-full h-full"
            />
          </div>
          <div className="mt-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white leading-tight">{episode.title}</h3>
                <p className="text-sm text-gray-500 mt-1">
                  {episode.guestName} · {episode.date} · {episode.duration}
                </p>
                <button className="flex items-center gap-1.5 mt-2 text-xs text-dld-violet hover:text-dld-violet/80 transition-colors group">
                  <span>View full episode</span>
                  <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
              <button
                onClick={() => onShare?.({ type: "spotlight", title: episode.title, guestName: episode.guestName, date: episode.date, duration: episode.duration })}
                className="flex items-center gap-1 text-xs text-gray-500 hover:text-dld-violet transition-colors flex-shrink-0 mt-1"
                title="Share"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
            {/* Rotating activity feed */}
            <EpisodeActivityTicker activities={episode.recentActivity ?? DEFAULT_ACTIVITY} />
          </div>
        </div>

        {/* Insights + Questions — takes 2 of 5 columns */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          <InsightsSection insights={episode.insights} onShare={onShare} />
          <QuestionsSection questions={episode.unansweredQuestions} onShare={onShare} onAskQuestion={onAskQuestion} />
        </div>
      </div>
    </V3SectionHeader>
  );
}
