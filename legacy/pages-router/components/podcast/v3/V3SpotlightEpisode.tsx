"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { Lightbulb, HelpCircle, Tag, Share2, ArrowRight, Headphones, MessageCircle, Heart, Star, Bookmark, Play, Pause, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";
import { getProxiedImageUrl } from "@/utils/imageProxy";

import type {
  SpotlightActivity as EpisodeActivity,
  SpotlightEpisodeData,
  SpotlightInsight,
  SpotlightQuestion,
} from "@/lib/podcast/v3Types";

export type { SpotlightEpisodeData };

const INITIAL_LIMIT = 3;

function parseEpisodeNumber(title: string | undefined): number | undefined {
  if (!title) return undefined;
  const m = title.match(/#(\d+)/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

function InsightsSection({
  insights,
  onShare,
  podcastName,
  speakerName,
  episodeNumber,
}: {
  insights: SpotlightInsight[];
  onShare?: (context: ShareContext) => void;
  podcastName?: string;
  speakerName?: string;
  episodeNumber?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? insights : insights.slice(0, INITIAL_LIMIT);
  const hasMore = insights.length > INITIAL_LIMIT;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Lightbulb className="w-4 h-4 text-dld-goldInk" />
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white uppercase tracking-wider">Key Takeaways</h4>
      </div>
      <ul className="space-y-3">
        {visible.map((insight, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex-shrink-0 w-5 h-5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-[10px] font-bold flex items-center justify-center mt-0.5">
              {i + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{insight.text}</p>
              <div className="flex items-center gap-1.5 mt-1.5">
                {insight.tags.length > 0 && (
                  <>
                    <Tag className="w-3 h-3 text-gray-400 dark:text-gray-600" />
                    {insight.tags.map((tag) => (
                      <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 border border-gray-200 dark:border-gray-800">
                        {tag}
                      </span>
                    ))}
                  </>
                )}
                <button
                  onClick={() => onShare?.({
                    type: "claim",
                    claim: insight.text,
                    agreeCount: 0,
                    disagreeCount: 0,
                    speakerName,
                    podcastName,
                    episodeNumber,
                  })}
                  className="text-gray-400 dark:text-gray-600 hover:text-gray-700 dark:hover:text-gray-300 transition-colors p-0.5 ml-auto"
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
          className="mt-3 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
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
                  className="text-[11px] text-gray-400 dark:text-gray-600 hover:text-gray-700 dark:hover:text-gray-300 border border-gray-200 dark:border-gray-800 hover:border-gray-400 dark:hover:border-gray-600 rounded-full px-2.5 py-0.5 transition-all opacity-0 group-hover:opacity-100"
                >
                  Ask the Host
                </button>
                <button
                  onClick={() => onShare?.({ type: "topic", text: q.text, topicType: "question", upvotes: 0, submitter: "community" })}
                  className="text-gray-400 dark:text-gray-600 hover:text-gray-700 dark:hover:text-gray-300 transition-colors p-0.5 opacity-0 group-hover:opacity-100"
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
          className="mt-3 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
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
      <div className="absolute top-0 left-0 right-0 h-6 bg-gradient-to-b from-white dark:from-gray-900 to-transparent z-10 pointer-events-none" />
      {/* Bottom fade */}
      <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-white dark:from-gray-900 to-transparent z-10 pointer-events-none" />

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

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "0:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

function EpisodeAudioPlayer({ audioUrl, guestImage, title }: { audioUrl: string; guestImage?: string; title: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) { audio.pause(); } else { audio.play(); }
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    audio.currentTime = ((e.clientX - rect.left) / rect.width) * duration;
  };

  const skip = (secs: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(duration, audio.currentTime + secs));
  };

  const changeSpeed = (s: number) => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = s;
    setSpeed(s);
    setShowSpeedMenu(false);
  };

  const changeVolume = (v: number) => {
    const audio = audioRef.current;
    if (audio) audio.volume = v;
    setVolume(v);
    if (v > 0) setIsMuted(false);
  };

  const toggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = !isMuted;
    audio.volume = next ? 0 : volume || 1;
    setIsMuted(next);
  };

  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setIsLoading(true);
    audio.load();
  }, [audioUrl]);

  const progress = duration > 0 ? currentTime / duration : 0;
  const effectiveVolume = isMuted ? 0 : volume;

  return (
    <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-gray-200 dark:border-dld-white/10 bg-gray-900">
      {/* ── Background: clear image with gradient vignette + masked blur at bottom ── */}
      {guestImage && (
        <Image
          src={getProxiedImageUrl(guestImage)}
          alt=""
          fill
          sizes="(min-width: 1024px) 1152px, 100vw"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      )}
      {/* Gradient vignette: transparent at top → heavy dark at bottom */}
      <div className="absolute inset-0 pointer-events-none" style={{
        background: "linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 35%, rgba(0,0,0,0.1) 65%, transparent 100%)",
      }} />
      {/* Edge vignette */}
      <div className="absolute inset-0 pointer-events-none" style={{
        background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.4) 100%)",
      }} />
      {/* Bottom blur — masked so only bottom portion is blurred */}
      <div className="absolute bottom-0 left-0 right-0 h-2/3 pointer-events-none" style={{
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        maskImage: "linear-gradient(to top, black 0%, black 40%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to top, black 0%, black 40%, transparent 100%)",
      }} />

      {/* ── Loading skeleton shimmer ── */}
      {isLoading && (
        <>
          <style>{`
            @keyframes audioShimmer {
              0% { transform: translateX(-100%); }
              100% { transform: translateX(400%); }
            }
          `}</style>
          <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-xl z-20">
            <div
              className="absolute inset-y-0 w-1/3"
              style={{
                background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.07) 50%, transparent 100%)",
                animation: "audioShimmer 1.8s ease-in-out infinite",
              }}
            />
          </div>
        </>
      )}

      <audio
        ref={audioRef}
        src={audioUrl}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onCanPlay={() => setIsLoading(false)}
        onWaiting={() => setIsLoading(true)}
        onEnded={() => { setIsPlaying(false); setCurrentTime(0); }}
      />

      {/* ── Content layer: artwork above, controls below ── */}
      <div className="absolute inset-0 flex flex-col">

        <div className="flex-1 min-h-0" />

        {/* Controls — pinned to bottom, consistent px on progress + buttons */}
        <div className="flex-shrink-0 px-5 pb-4 pt-1 flex flex-col gap-4">
          {/* Progress bar — left/right edges align exactly with button row edges */}
          <div
            className="w-full h-1 bg-white/25 rounded-full cursor-pointer group"
            onClick={seek}
          >
            <div className="h-full bg-white rounded-full relative" style={{ width: `${progress * 100}%` }}>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow" />
            </div>
          </div>

          {/* Controls row — same px-5 parent as progress bar */}
          <div className="flex items-center gap-3">

            {/* Playback: skip · play · skip */}
            <div className="flex items-center gap-3">
              <button onClick={() => skip(-30)} className="text-white/60 hover:text-white transition-colors" title="Back 30s">
                <RotateCcw className="w-5 h-5" />
              </button>
              <button
                onClick={togglePlay}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-colors"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </button>
              <button onClick={() => skip(30)} className="text-white/60 hover:text-white transition-colors" title="Forward 30s">
                <RotateCw className="w-5 h-5" />
              </button>
            </div>

            {/* Time */}
            <span className="text-[11px] text-white/50 tabular-nums">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>

            <div className="flex-1" />

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button onClick={toggleMute} className="text-white/60 hover:text-white transition-colors flex-shrink-0">
                {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={effectiveVolume}
                onChange={(e) => changeVolume(Number(e.target.value))}
                className="w-16 h-1 cursor-pointer"
                style={{ accentColor: "white" }}
              />
            </div>

            {/* Speed */}
            <div className="relative">
              <button
                onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                className="text-[11px] text-white/60 hover:text-white transition-colors px-1.5 py-0.5 rounded border border-white/10 hover:border-white/30 tabular-nums"
              >
                {speed}x
              </button>
              {showSpeedMenu && (
                <div className="absolute bottom-full right-0 mb-1 bg-gray-900/95 border border-white/10 rounded-lg overflow-hidden shadow-xl z-10">
                  {SPEED_OPTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => changeSpeed(s)}
                      className={`block w-full px-4 py-1.5 text-xs text-left transition-colors ${speed === s ? "text-white bg-white/10" : "text-white/60 hover:text-white hover:bg-white/5"}`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

interface V3SpotlightEpisodeProps {
  episode: SpotlightEpisodeData;
  podcastName?: string;
  onShare?: (context: ShareContext) => void;
  onAskQuestion?: (questionText: string) => void;
  titleOverride?: string;
  subtitleOverride?: string | null;
}

function getYoutubeEmbedUrl(url: string) {
  const match = url.match(/(?:v=|\/)([\w-]{11})/);
  return match ? `https://www.youtube.com/embed/${match[1]}` : url;
}

function isYoutubeUrl(url: string): boolean {
  return /youtu(\.be|be\.com)/i.test(url);
}

export function V3SpotlightEpisode({ episode, podcastName, onShare, onAskQuestion, titleOverride, subtitleOverride }: V3SpotlightEpisodeProps) {
  const episodeNumber = parseEpisodeNumber(episode.title);
  return (
    <V3SectionHeader
      title={titleOverride ?? "Featured Episode"}
      subtitle={subtitleOverride ?? "The episode the host wants you to see"}
    >
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Media player — takes 3 of 5 columns */}
        <div className="lg:col-span-3">
          {episode.youtubeUrl && isYoutubeUrl(episode.youtubeUrl) ? (
            <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-gray-200 dark:border-gray-800 bg-black">
              <iframe
                src={getYoutubeEmbedUrl(episode.youtubeUrl)}
                title={episode.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="absolute inset-0 w-full h-full"
              />
            </div>
          ) : episode.audioUrl ? (
            <EpisodeAudioPlayer audioUrl={episode.audioUrl} guestImage={episode.guestImage} title={episode.title} />
          ) : (
            <div className="relative w-full aspect-video rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-900 flex items-center justify-center">
              <p className="text-sm text-gray-400">No media available</p>
            </div>
          )}
          <div className="mt-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white leading-tight">{episode.title}</h3>
                <p className="text-sm text-gray-500 mt-1">
                  {episode.guestName} · {episode.date} · {episode.duration}
                </p>
                {/* <button className="flex items-center gap-1.5 mt-2 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors group">
                  <span>View full episode</span>
                  <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                </button> */}
              </div>
              <button
                onClick={() => onShare?.({ type: "spotlight", title: episode.title, guestName: episode.guestName, date: episode.date, duration: episode.duration })}
                className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors flex-shrink-0 mt-1"
                title="Share"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
            {/* Rotating activity feed */}
            {/* <EpisodeActivityTicker activities={episode.recentActivity ?? DEFAULT_ACTIVITY} /> */}
          </div>
        </div>

        {/* Insights + Questions — takes 2 of 5 columns */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          <InsightsSection
            insights={episode.insights}
            onShare={onShare}
            podcastName={podcastName}
            speakerName={episode.guestName}
            episodeNumber={episodeNumber}
          />
          <QuestionsSection questions={episode.unansweredQuestions} onShare={onShare} onAskQuestion={onAskQuestion} />
        </div>
      </div>
    </V3SectionHeader>
  );
}
