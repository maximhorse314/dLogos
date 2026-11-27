"use client";

import React, { useState } from "react";
import { Play, ThumbsUp, ThumbsDown, Zap, ExternalLink, Share2 } from "lucide-react";
import type { V3Episode, V3EpisodeClaim } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

interface V3FeaturedEpisodeProps {
  episode: V3Episode;
  claims: V3EpisodeClaim[];
  questions?: { id: string; text: string; upvotes: number; submitter: { name: string } }[];
  onShare?: (context: ShareContext) => void;
}

export function V3FeaturedEpisode({ episode, claims, questions, onShare }: V3FeaturedEpisodeProps) {
  const [claimVotes, setClaimVotes] = useState<Record<string, "agree" | "disagree" | null>>({});

  const handleClaimVote = (claimId: string, vote: "agree" | "disagree") => {
    setClaimVotes((prev) => ({
      ...prev,
      [claimId]: prev[claimId] === vote ? null : vote,
    }));
  };

  return (
    <V3SectionHeader
      title="Latest Episode"
      badge={
        <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-dld-violet/15 text-dld-violet border border-dld-violet/20 uppercase">
          New
        </span>
      }
    >
      {/* Featured Episode Card */}
      <div className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 overflow-hidden mb-8">
        <div className="flex flex-col sm:flex-row">
          <div className="w-full sm:w-64 h-48 sm:h-auto bg-gradient-to-br from-dld-violet/30 to-dld-violet/10 flex items-center justify-center flex-shrink-0 relative">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(130,107,255,0.15)_0%,transparent_70%)]" />
            <button className="relative w-14 h-14 rounded-full bg-dld-white/10 backdrop-blur flex items-center justify-center text-white hover:bg-dld-white/20 transition-colors ring-2 ring-dld-white/10">
              <Play className="w-6 h-6 ml-0.5" />
            </button>
          </div>
          <div className="p-5 flex-1">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-1">{episode.title}</h3>
            <p className="text-sm text-dld-violet mb-2">with {episode.guestName} &middot; AI Researcher & Educator</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">{episode.description}</p>
            <div className="flex items-center gap-4 text-xs text-gray-500">
              <span>{episode.date}</span>
              <span>{episode.duration}</span>
              <button className="flex items-center gap-1 text-dld-violet hover:text-dld-violet/80">
                <ExternalLink className="w-3 h-3" />
                Listen
              </button>
              <button
                onClick={() => onShare?.({ type: "episode", title: episode.title, guestName: episode.guestName, date: episode.date, duration: episode.duration })}
                className="flex items-center gap-1 text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors ml-auto"
                title="Share"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Episode DNA */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">Episode DNA</h3>
          <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-dld-gold2/15 text-dld-gold2 border border-dld-gold2/20">
            #Contrarian
          </span>
        </div>
        <div className="space-y-2">
          {claims.map((claim) => {
            const userVote = claimVotes[claim.id];
            return (
              <div key={claim.id} className="flex items-start gap-4 p-4 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10">
                {claim.isContrarian && (
                  <Zap className="w-4 h-4 text-dld-gold2 flex-shrink-0 mt-1" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-900 dark:text-white mb-2">{claim.claim}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {claim.tags.map((tag) => (
                      <span key={tag} className="px-1.5 py-0.5 text-[10px] rounded bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => onShare?.({ type: "claim", claim: claim.claim, agreeCount: claim.agreeCount, disagreeCount: claim.disagreeCount, isContrarian: claim.isContrarian })}
                    className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                    title="Share"
                  >
                    <Share2 className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => handleClaimVote(claim.id, "agree")}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                      userVote === "agree"
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                        : "bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
                    }`}
                  >
                    <ThumbsUp className="w-3 h-3" />
                    {claim.agreeCount + (userVote === "agree" ? 1 : 0)}
                  </button>
                  <button
                    onClick={() => handleClaimVote(claim.id, "disagree")}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                      userVote === "disagree"
                        ? "bg-red-500/20 text-red-400 border border-red-500/30"
                        : "bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
                    }`}
                  >
                    <ThumbsDown className="w-3 h-3" />
                    {claim.disagreeCount + (userVote === "disagree" ? 1 : 0)}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Your Questions with Dwarkesh */}
      {questions && questions.length > 0 && (
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Your Questions with Dwarkesh</h3>
          <div className="space-y-2">
            {questions.map((q) => (
              <div key={q.id} className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 dark:bg-dld-white/[0.02] border border-gray-200 dark:border-dld-white/10">
                <span className="text-xs text-dld-violet">&rarr;</span>
                <p className="text-sm text-gray-700 dark:text-gray-300 flex-1">{q.text}</p>
                <span className="text-xs text-gray-500">{q.upvotes} upvotes</span>
                <button
                  onClick={() => onShare?.({ type: "topic", text: q.text, topicType: "question", upvotes: q.upvotes, submitter: q.submitter.name })}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5 flex-shrink-0"
                  title="Share"
                >
                  <Share2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </V3SectionHeader>
  );
}
