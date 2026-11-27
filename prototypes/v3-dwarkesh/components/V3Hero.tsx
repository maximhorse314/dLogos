"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ExternalLink, ChevronUp, Share2, Globe, Rss, HelpCircle, Lightbulb, MessageSquare, Trophy, Info, Pencil, Loader2, Check, X } from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/atoms/button/Button";
import type { V3PodcastMeta, V3Stats, V3Nominee, V3Topic, V3Contributor } from "./types";
import type { PodcastPageConfig } from "@/interfaces/podcast";
import type { ShareContext } from "./V3ShareModal";
import { NominationStatusBadge } from "@/components/dwarkesh/NominationStatusBadge";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

function SocialIcon({ platform }: { platform: string }) {
  const cls = "w-4 h-4";
  switch (platform) {
    case "x":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "youtube":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      );
    case "apple":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M5.34 0A5.328 5.328 0 000 5.34v13.32A5.328 5.328 0 005.34 24h13.32A5.328 5.328 0 0024 18.66V5.34A5.328 5.328 0 0018.66 0zm6.525 2.568c2.336 0 4.448 1.32 5.532 3.348l-2.952 1.7c-.552-1.044-1.56-1.68-2.58-1.68-1.74 0-3.108 1.56-3.108 3.468 0 1.908 1.368 3.468 3.108 3.468 1.02 0 2.028-.636 2.58-1.68l2.952 1.7c-1.084 2.028-3.196 3.348-5.532 3.348-3.468 0-6.276-2.952-6.276-6.836S8.397 2.568 11.865 2.568z" />
        </svg>
      );
    case "spotify":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
        </svg>
      );
    case "substack":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z" />
        </svg>
      );
    case "rss":
      return <Rss className={cls} />;
    case "website":
    default:
      return <Globe className={cls} />;
  }
}

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatCurrency(n: number): string {
  if (n >= 1000) return `$${(n / 1000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
}

function GoldRingAvatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const sizes = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-12 h-12",
  };
  const textSizes = { sm: "text-xs", md: "text-sm", lg: "text-base" };
  return (
    <div className={`${sizes[size]} rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0`}>
      <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
        <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
          <span className={`${textSizes[size]} font-bold text-dld-gold2`}>{name.charAt(0)}</span>
        </div>
      </div>
    </div>
  );
}

interface V3HeroProps {
  podcast: V3PodcastMeta;
  stats: V3Stats;
  topNominees: V3Nominee[];
  topTopics: V3Topic[];
  topContributors: V3Contributor[];
  podcastId?: string;
  onSuggestGuest?: () => void;
  onShare?: () => void;
  onShareItem?: (context: ShareContext) => void;
  onScrollTo?: (sectionId: string) => void;
  children?: React.ReactNode;
  heroConfig?: PodcastPageConfig["hero"];
  // Admin editing
  isAdmin?: boolean;
  onHostSave?: (name: string, handle: string) => Promise<void>;
  isSavingHost?: boolean;
  onEditSocials?: () => void;
}

export function V3Hero({ podcast, stats, topNominees, topTopics, topContributors, podcastId = "566c00ab-3814-4815-825e-7efee5b482a4", onSuggestGuest, onShare, onShareItem, onScrollTo, children, heroConfig, isAdmin, onHostSave, isSavingHost, onEditSocials }: V3HeroProps) {
  const { isAdmin: hookIsAdmin } = useIsAdmin();
  const adminVisible = isAdmin ?? hookIsAdmin;

  // Host inline editing state
  const [isEditingHost, setIsEditingHost] = useState(false);
  const [editHostName, setEditHostName] = useState(podcast.host);
  const [editHostHandle, setEditHostHandle] = useState(podcast.hostHandle);

  const handleStartEditHost = () => {
    setEditHostName(podcast.host);
    setEditHostHandle(podcast.hostHandle);
    setIsEditingHost(true);
  };

  const handleCancelEditHost = () => {
    setIsEditingHost(false);
    setEditHostName(podcast.host);
    setEditHostHandle(podcast.hostHandle);
  };

  const handleSaveHost = async () => {
    if (!onHostSave) return;
    await onHostSave(editHostName, editHostHandle);
    setIsEditingHost(false);
  };

  return (
    <TooltipProvider delayDuration={200}>
    <div className="relative py-6 sm:py-12 overflow-hidden">
      {/* Subtle gradient background */}
      <div className="absolute inset-0 bg-gradient-to-b from-dld-violet/5 via-transparent to-transparent pointer-events-none" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Main hero content */}
        <div className="flex flex-col md:flex-row gap-6 md:gap-8">
          {/* Left: Artwork + social links */}
          <div className="flex-shrink-0 flex flex-col items-center md:items-start gap-3">
            <div className="rounded-xl p-[2px] flex-shrink-0 shadow-lg shadow-dld-violet/10" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
              <div className="rounded-[10px] p-[3px] bg-[#090909]">
                <div className="relative w-32 h-32 sm:w-40 sm:h-40 rounded-lg overflow-hidden bg-gray-800">
                  {podcast.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={podcast.image} alt={podcast.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-dld-violet to-purple-800 flex items-center justify-center text-gray-900 dark:text-white text-3xl font-bold">
                      {podcast.name.charAt(0)}
                    </div>
                  )}
                </div>
              </div>
            </div>
            {/* Social Links - 2 rows matching image width */}
            <div className="relative group/socials">
              <div className="grid grid-cols-4 gap-1.5 w-32 sm:w-40">
                {podcast.socialLinks.map((link) => (
                  <a
                    key={link.platform}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-lg dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/5 hover:bg-gray-100 dark:hover:bg-dld-white/10 border border-gray-200 dark:border-dld-white/10 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                    title={link.name}
                  >
                    <SocialIcon platform={link.platform} />
                  </a>
                ))}
              </div>
              {adminVisible && onEditSocials && (
                <button
                  onClick={onEditSocials}
                  className="absolute -top-1 -right-1 p-1 rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-400 hover:text-dld-violet shadow-sm transition-colors"
                  title="Edit social links"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Middle: Info */}
          <div className="flex-1 min-w-0">
            <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white mb-1 font-author">
              {podcast.name}
            </h1>
            {isEditingHost ? (
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                <input
                  type="text"
                  value={editHostName}
                  onChange={(e) => setEditHostName(e.target.value)}
                  placeholder="Host name"
                  className="px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white w-32"
                />
                <input
                  type="text"
                  value={editHostHandle}
                  onChange={(e) => setEditHostHandle(e.target.value)}
                  placeholder="X handle or URL"
                  className="px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white w-40"
                />
                <button
                  onClick={handleSaveHost}
                  disabled={isSavingHost}
                  className="p-1 rounded text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-50"
                >
                  {isSavingHost ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                </button>
                <button
                  onClick={handleCancelEditHost}
                  disabled={isSavingHost}
                  className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <p className="text-gray-500 dark:text-gray-400 text-sm mb-3">
                Hosted by{" "}
                <Link href={`/${podcast.hostHandle.replace("@", "")}`} className="text-dld-violet hover:text-dld-violet/80 transition-colors">
                  {podcast.host}
                </Link>
                {adminVisible && onHostSave && (
                  <button onClick={handleStartEditHost} className="inline-flex ml-1.5 p-0.5 rounded text-gray-400 hover:text-dld-violet transition-colors" title="Edit host">
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </p>
            )}
            {/* Genre tags */}
            <div className="flex flex-wrap gap-1.5 mb-4">
              {podcast.genreTags.map((tag) => (
                <span key={tag} className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-dld-violet/10 text-dld-violet border border-dld-violet/20">
                  {tag}
                </span>
              ))}
            </div>
            {/* Zeitgeist Bio */}
            <p className="text-gray-700 dark:text-gray-300 text-sm leading-relaxed mb-4 max-w-2xl">
              {podcast.zeitgeistBio}
            </p>
          </div>

          {/* Right: CTA buttons */}
          <div className="flex flex-col gap-3 flex-shrink-0">
            <Button variant="primary" size="lg" className="md:!h-9 md:!text-base" onClick={onSuggestGuest}>
              <ChevronUp className="w-4 h-4" />
              Suggest a Guest
            </Button>
            <Button variant="secondary" size="lg" className="md:!h-9 md:!text-base" onClick={onShare}>
              <Share2 className="w-4 h-4" />
              Share
            </Button>
          </div>
        </div>

        {/* Stats Bar */}
        {(() => {
          const showNominations = heroConfig?.show_stat_nominations !== false;
          const showVotes = heroConfig?.show_stat_votes !== false;
          const showQuestions = heroConfig?.show_stat_questions !== false;
          const showFans = heroConfig?.show_stat_fans !== false;
          const visibleCount = [showNominations, showVotes, showQuestions, showFans].filter(Boolean).length;
          if (visibleCount === 0) return null;
          const colClass =
            visibleCount === 1 ? "grid-cols-1" :
            visibleCount === 2 ? "grid-cols-2" :
            visibleCount === 3 ? "grid-cols-3" :
            "grid-cols-2 sm:grid-cols-2 lg:grid-cols-4";
          return (
            <div className="mt-8 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 overflow-hidden relative group/stats">
              <div className={`grid ${colClass} divide-x divide-gray-100 dark:divide-dld-white/5`}>
                {showNominations && <StatCell label="GUEST NOMINATIONS" value={stats.guestNominations.toString()} />}
                {showVotes && <StatCell label="TOTAL VOTES" value={formatNumber(stats.totalVotes)} />}
                {showQuestions && <StatCell label="QUESTIONS COVERED" value={stats.questionsCovered.toString()} />}
                {showFans && <StatCell label="ACTIVE FANS" value={stats.activeFans.toString()} />}
              </div>
              <button
                onClick={() => onShareItem?.({ type: "podcast" })}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 hover:text-dld-violet hover:border-dld-violet/30 transition-all opacity-0 group-hover/stats:opacity-100"
                title="Share stats"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

        {/* Slot for activity ticker */}
        {heroConfig?.show_activity_feed !== false && children && <div className="mt-5">{children}</div>}

        {/* Top 3 cards: Guests, Questions, Fans */}
        {(() => {
          const showNominees = heroConfig?.show_top_nominees !== false;
          const showTopics = heroConfig?.show_topics_questions !== false;
          const showFans = heroConfig?.show_top_fans !== false;
          if (!showNominees && !showTopics && !showFans) return null;
          return (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Top Guests */}
          {showNominees && <div onClick={() => onScrollTo?.("nominations")} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 cursor-pointer hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Most Anticipated Guests</p>
              <button onClick={() => onScrollTo?.("nominations")} className="text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
            </div>
            <div className="space-y-2">
              {topNominees.slice(0, 3).map((nominee) => (
                <div key={nominee.xHandle} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3">#{nominee.rank}</span>
                  <GoldRingAvatar name={nominee.name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{nominee.name}</p>
                    <div className="flex items-baseline gap-1.5">
                      <p className="text-[11px] text-gray-500">{nominee.field}</p>
                      <span className="relative top-[1px]" onClick={(e) => e.stopPropagation()}>
                        <NominationStatusBadge
                          podcastId={podcastId}
                          xHandle={nominee.xHandle}
                          status={nominee.nominationStatus || "accepted"}
                          statusUrl={nominee.statusUrl}
                          statusNote={nominee.statusNote}
                          isAdmin={isAdmin}
                          size="sm"
                        />
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-0.5 text-dld-gold2">
                      <ChevronUp className="w-3 h-3" />
                      <span className="text-xs font-semibold">{nominee.voteCount}</span>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); onShareItem?.({ type: "nominee", name: nominee.name, xHandle: nominee.xHandle, field: nominee.field, voteCount: nominee.voteCount, rank: nominee.rank }); }} className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5">
                      <Share2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>}

          {/* Top Topics and Questions */}
          {showTopics && <div onClick={() => onScrollTo?.("topics")} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 cursor-pointer hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Trending Topics and Questions</p>
              <button onClick={() => onScrollTo?.("topics")} className="text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
            </div>
            <div className="space-y-2">
              {topTopics.slice(0, 3).map((topic, i) => (
                <div key={topic.id} className="flex items-start gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3 pt-0.5">#{i + 1}</span>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    topic.type === "question" ? "bg-cyan-500/15" : "bg-amber-500/15"
                  }`}>
                    {topic.type === "question"
                      ? <HelpCircle className="w-3 h-3 text-cyan-500" />
                      : <Lightbulb className="w-3 h-3 text-amber-500" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900 dark:text-white leading-snug line-clamp-3">{topic.text}</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">{topic.submitter.name}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <div className="flex items-center gap-0.5 text-dld-violet">
                      <ChevronUp className="w-3 h-3" />
                      <span className="text-xs font-semibold">{topic.upvotes}</span>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); onShareItem?.({ type: "topic", text: topic.text, topicType: topic.type, upvotes: topic.upvotes, submitter: topic.submitter.name, guestContext: topic.guestContext }); }} className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5">
                      <Share2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>}

          {/* Top Fans */}
          {showFans && <div onClick={() => onScrollTo?.("community")} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 cursor-pointer hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5">
                <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Top Fans</p>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button onClick={(e) => e.stopPropagation()} className="text-gray-400 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 transition-colors">
                      <Info className="w-3 h-3" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-[200px] text-center">
                    Earned by suggesting guests, asking great questions, and spreading the word
                  </TooltipContent>
                </Tooltip>
              </div>
              <button onClick={() => onScrollTo?.("community")} className="text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
            </div>
            <div className="space-y-1">
              {topContributors.slice(0, 3).map((contrib) => (
                <div key={contrib.user.handle} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3">#{contrib.rank}</span>
                  <HexagonVoterAvatar alt={contrib.user.name} initials={contrib.user.name.charAt(0)} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{contrib.user.name}</p>
                  </div>
                  <div className="flex items-center gap-0.5 text-dld-gold2 flex-shrink-0">
                    <Trophy className="w-3 h-3" />
                    <span className="text-xs font-semibold">{formatNumber(contrib.points)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>}
        </div>
          );
        })()}
      </div>
    </div>
    </TooltipProvider>
  );
}

const CRYPTO_BREAKDOWN = [
  { symbol: "ETH", amount: "1.2", icon: <svg className="w-3 h-3" viewBox="0 0 320 512" fill="currentColor"><path d="M311.9 260.8L160 353.6 8 260.8 160 0l151.9 260.8zM160 383.4L8 290.6 160 512l152-221.4-152 92.8z" /></svg>, color: "text-[#627EEA]" },
  { symbol: "BTC", amount: "0.02", icon: <svg className="w-3 h-3" viewBox="0 0 512 512" fill="currentColor"><path d="M504 256c0 137-111 248-248 248S8 393 8 256 119 8 256 8s248 111 248 248zm-141.7-35.3c4.9-33-20.2-50.7-54.6-62.6l11.2-44.7-27.3-6.8-10.9 43.5c-7.2-1.8-14.5-3.5-21.8-5.1l10.9-43.8-27.3-6.8-11.2 44.7c-5.9-1.3-11.7-2.7-17.4-4.1l0-.1-37.6-9.4-7.3 29.2s20.2 4.6 19.8 4.9c11 2.7 13 10 12.7 15.8l-12.7 51c.8.2 1.7.5 2.8.9-.9-.2-1.9-.5-2.9-.7l-17.8 71.5c-1.3 3.3-4.8 8.4-12.5 6.5.3.4-19.8-4.9-19.8-4.9l-13.5 31.3 35.5 8.9c6.6 1.7 13.1 3.4 19.4 5l-11.3 45.2 27.3 6.8 11.2-44.7a1038 1038 0 0021.9 5.6l-11.1 44.5 27.3 6.8 11.3-45.1c46.4 8.8 81.3 5.2 96-36.7 11.8-33.8-.6-53.3-25-66 17.8-4.1 31.2-15.8 34.7-39.9zm-62.2 87.2c-8.4 33.8-65.3 15.5-83.8 10.9l14.9-59.9c18.4 4.6 77.6 13.7 68.8 49zm8.4-87.7c-7.7 30.7-55 15.1-70.3 11.3l13.6-54.3c15.3 3.8 64.8 10.9 56.7 43z" /></svg>, color: "text-[#F7931A]" },
  { symbol: "USDC", amount: "1,250", icon: <svg className="w-3 h-3" viewBox="0 0 32 32" fill="currentColor"><path d="M16 32C7.163 32 0 24.837 0 16S7.163 0 16 0s16 7.163 16 16-7.163 16-16 16zm-1.5-5.2v1.6h3v-1.6c3.5-.6 5.5-2.8 5.5-5.7 0-4-3-5-6-5.7-2.2-.6-3.5-1-3.5-2.3s1.2-2.1 3-2.1c1.5 0 2.8.5 3.8 1.5l1.8-2.2c-1.3-1.2-2.8-1.8-4.6-2V8.8h-3v1.6c-3.2.6-5 2.7-5 5.3 0 3.8 2.9 4.8 5.8 5.5 2.3.6 3.7 1.1 3.7 2.5s-1.3 2.3-3.3 2.3c-1.8 0-3.5-.7-4.8-2l-2 2.2c1.5 1.4 3.4 2.2 5.6 2.6z" /></svg>, color: "text-[#2775CA]" },
  { symbol: "SOL", amount: "8.5", icon: <svg className="w-3 h-3" viewBox="0 0 397 312" fill="currentColor"><path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7zm0-164c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7zM332.1 3.8c-2.4-2.4-5.7-3.8-9.2-3.8H5.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1L332.1 3.8z" /></svg>, color: "text-[#9945FF]" },
];

function CryptoBreakdown() {
  return (
    <div className="flex items-center justify-center gap-3 mt-2 flex-wrap">
      {CRYPTO_BREAKDOWN.map((c) => (
        <div key={c.symbol} className="flex items-center gap-1">
          <span className={c.color}>{c.icon}</span>
          <span className="text-[10px] text-gray-500 dark:text-gray-400">{c.amount} {c.symbol}</span>
        </div>
      ))}
    </div>
  );
}

function StatCell({ label, value, className = "", showCrypto = false }: { label: string; value: string; className?: string; showCrypto?: boolean }) {
  return (
    <div className={`px-4 sm:px-6 py-4 text-center ${className}`}>
      <p className="text-[10px] sm:text-xs font-medium text-gray-500 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">{value}</p>
      {showCrypto && <CryptoBreakdown />}
    </div>
  );
}
