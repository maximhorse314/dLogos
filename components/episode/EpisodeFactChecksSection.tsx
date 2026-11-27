"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, HelpCircle } from "lucide-react";
import { GlassCard } from "@/components/v3";
import { EpisodeSectionHeader } from "./EpisodeSectionHeader";
import { useEpisodePlayer } from "./playerContext";
import { formatMs } from "@/lib/episodes/time";
import type { EpisodeClaim, EpisodeClaimVerdict } from "@/services/episodes";

// Semantic status colors (green=verified / amber=needs-context / rose=disputed),
// rendered as typographic labels rather than chip pills. unslop-ignore
const VERDICT: Record<
  EpisodeClaimVerdict,
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  verified: {
    label: "Verified",
    icon: CheckCircle2,
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  context: {
    label: "Needs context",
    icon: HelpCircle,
    tone: "text-amber-600 dark:text-amber-400",
  },
  disputed: {
    label: "Disputed",
    icon: AlertTriangle,
    tone: "text-rose-600 dark:text-rose-400",
  },
};

/**
 * One checked claim, in the same card grammar as the takeaway cards: verdict
 * kicker on top, the claim as the lead line, explanation body, then a bottom
 * meta row (source link left, mono seek chip right) above a hairline rule.
 */
function FactCard({ claim }: { claim: EpisodeClaim }) {
  const { seekTo } = useEpisodePlayer();
  const v = VERDICT[claim.verdict] ?? VERDICT.context;
  const Icon = v.icon;
  const hasMetaRow = !!claim.source_url || claim.start_ms !== null;
  return (
    <GlassCard hover={false} className="flex flex-col p-4">
      <span
        className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] ${v.tone}`}
      >
        <Icon className="h-3.5 w-3.5" />
        {v.label}
      </span>
      <p className="mt-2 text-sm font-semibold leading-snug text-gray-900 dark:text-white">
        &ldquo;{claim.claim}&rdquo;
      </p>
      <p className="mt-1.5 flex-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        {claim.explanation}
      </p>
      {hasMetaRow && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-dld-white/5">
          {claim.source_url ? (
            <a
              href={claim.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-gray-600 transition hover:text-dld-violet dark:text-gray-300"
            >
              <span className="truncate">{claim.source_name || "Source"}</span>
              <ExternalLink className="h-3 w-3 flex-shrink-0" />
            </a>
          ) : (
            <span />
          )}
          {claim.start_ms !== null && (
            <button
              type="button"
              onClick={() => seekTo(claim.start_ms! / 1000)}
              aria-label={`Play from ${formatMs(claim.start_ms)}`}
              className="inline-flex flex-shrink-0 items-center gap-1 rounded border border-dld-violet/30 px-1.5 py-0.5 font-mono text-[10px] font-medium text-dld-violet transition-colors hover:bg-dld-violet/10"
            >
              ▶ {formatMs(claim.start_ms)}
            </button>
          )}
        </div>
      )}
    </GlassCard>
  );
}

interface EpisodeFactChecksSectionProps {
  claims: EpisodeClaim[];
}

/**
 * Fact-check section — AI-generated verdict cards over key factual claims from
 * the episode. Each card carries a verdict kicker, the claim, an explanation,
 * and a bottom meta row with the source link and an optional seek chip
 * (grounded claims only). Renders nothing when there are no claims.
 */
export function EpisodeFactChecksSection({ claims }: EpisodeFactChecksSectionProps) {
  if (claims.length === 0) return null;

  return (
    <section id="fact-check" className="scroll-mt-28">
      <EpisodeSectionHeader
        title="Episode claims, checked"
        subtitle="Automatically checked with AI. Verify important claims against the linked sources."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {claims.map((claim, idx) => (
            <FactCard key={idx} claim={claim} />
          ))}
        </div>
      </EpisodeSectionHeader>
    </section>
  );
}
