'use client';

// components/admin/seeding/_presentational.tsx
//
// Small presentational helpers shared across the SeedingModal step components
// (GenerateStep, ReviewStep). No flow state — pure view.

import React, { useEffect, useState } from 'react';

// Animated text — left-to-right shimmer (gradient masked over the text)
// shared by the generating-step rotating status and the saving badge in
// the review step.
export function ShimmerText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <>
      <style>{`
        @keyframes seeding-text-shimmer {
          0%   { background-position: 200% 50%; }
          100% { background-position: -200% 50%; }
        }
      `}</style>
      <span
        className={`inline-block bg-clip-text text-transparent ${className ?? ''}`}
        style={{
          backgroundImage:
            'linear-gradient(90deg, hsl(var(--muted-foreground) / 0.55) 0%, hsl(var(--foreground)) 50%, hsl(var(--muted-foreground) / 0.55) 100%)',
          backgroundSize: '200% 100%',
          animation: 'seeding-text-shimmer 2.4s linear infinite',
        }}
      >
        {children}
      </span>
    </>
  );
}

// Per-section pulsing status messages shown while the generate request is in
// flight. Cycles through every ~2.5s so the admin can see the system is alive
// even on long Claude / Grok web-search calls.
// Shared topics-&-questions messages — the concept exists on both surfaces under
// different section ids (nomination `topics_questions`, podcast `podcast_topics_questions`).
const TOPICS_QUESTIONS_MESSAGES = ['Pulling open questions…', 'Drafting topic angles…', 'Sequencing the conversation…', 'Polishing prompts…'];

// Exported so `pulseStatusCoverage.test.ts` can build-enforce that every
// generatable section has its own messages (no generic "Generating…" fallback).
export const SECTION_STATUS_MESSAGES: Record<string, string[]> = {
  // podcast
  category_similar: ['Reading the podcast description…', 'Classifying genre…', 'Ranking similar shows…', 'Drafting categories and reasons…'],
  description: ['Reading the show notes…', 'Distilling the premise…', 'Drafting the summary…', 'Polishing the copy…'],
  categories: ['Reading the podcast description…', 'Classifying the genre…', 'Matching categories…', 'Drafting the rationale…'],
  host_and_socials: ['Finding the show’s channels…', 'Gathering social links…', 'Validating links…'],
  similar_podcasts: ['Scanning the catalog…', 'Matching by genre and audience…', 'Ranking similar shows…', 'Verifying the picks…'],
  episode_breakdown: ['Reading the transcript…', 'Pulling key insights…', 'Surfacing unanswered questions…', 'Tagging takeaways…'],
  clips_highlights: ['Searching community clips…', 'Scoring highlight moments…', 'Verifying clip URLs…', 'Curating the best segments…'],
  deep_dives: ['Discovering related articles…', 'Gathering communities and resources…', 'Ranking by relevance…', 'Validating links…'],
  podcast_topics_questions: TOPICS_QUESTIONS_MESSAGES,
  episode_taxonomy: ['Reading the latest episodes…', 'Placing each one in the taxonomy…', 'Adding per-episode tags…', 'Trimming to the strongest…'],
  // nomination (+ shared topics concept)
  why_this_matters: ['Reading the brief…', 'Drafting the case…', 'Stacking evidence…', 'Polishing the call to action…'],
  topics_questions: TOPICS_QUESTIONS_MESSAGES,
  embedded_media: ['Searching X for relevant posts…', 'Scoring engagement…', 'Validating embeds…', 'Curating the best…'],
  updates: ['Tracking recent activity…', 'Drafting bullet updates…', 'Pruning to essentials…'],
  catalysts: ['Identifying key voices…', 'Pulling rationale for each…', 'Linking social profiles…', 'Polishing copy…'],
  seed_comments: ['Drafting case-maker comments…', 'Drafting question-poser comments…', 'Drafting connector comments…', 'Drafting friendly disagreement…'],
  // Tags only — a nomination's categories are derived from the podcast and guest, never
  // generated here, so these messages must not imply the model is picking categories.
  nomination_tags: ['Reading the pairing…', 'Weighing the broad categories…', 'Naming the specifics they miss…', 'Trimming to the strongest…'],
  // speaker. Not covered by pulseStatusCoverage.test.ts, which only sweeps the podcast
  // and nomination registries — so these are here by intent, not by that gate.
  speaker_categories: ['Reading the bio…', 'Placing them in the taxonomy…', 'Adding specific tags…', 'Trimming to the strongest…'],
};

// Pulsing rotating-message status used during step 2. The text uses a
// left-to-right shimmer (animated gradient masked over the text) so the
// pulse moves directionally rather than just fading the whole string.
//
// Sections all enter the running state at the same instant (Promise.allSettled
// over runGenerate), so a uniform tick made every row advance its message in
// lock-step — visually distracting. Stagger each section's first tick by a
// deterministic offset derived from its id, then keep the same rhythm. The
// result: rows feel independent without being random. Kept slow (5s) so the
// status text reads as steady progress, not a flicker — the live elapsed timer
// is what conveys real-time motion.
const TICK_INTERVAL_MS = 5000;

function hashSectionId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = ((h << 5) - h + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function PulsingStatus({ sectionId }: { sectionId: string }) {
  const messages = SECTION_STATUS_MESSAGES[sectionId] ?? ['Generating…'];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    // Offset 0..(TICK - 1)ms based on the section id so each row advances
    // on a different beat. Stable across remounts.
    const offset = hashSectionId(sectionId) % TICK_INTERVAL_MS;
    let interval: ReturnType<typeof setInterval> | null = null;
    const initialDelay = setTimeout(() => {
      setIndex((prev) => (prev >= messages.length - 1 ? prev : prev + 1));
      interval = setInterval(() => {
        setIndex((prev) => (prev >= messages.length - 1 ? prev : prev + 1));
      }, TICK_INTERVAL_MS);
    }, offset + TICK_INTERVAL_MS);
    return () => {
      clearTimeout(initialDelay);
      if (interval) clearInterval(interval);
    };
  }, [sectionId, messages.length]);
  return <ShimmerText>{messages[index]}</ShimmerText>;
}

export function formatElapsed(ms?: number): string {
  if (!ms || ms < 0) return '';
  // Sub-second (typical for a fast save) reads as e.g. "850ms" rather than
  // rounding down to a confusing "0s". One second and up stays whole-second.
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function formatTokens(n?: number): string {
  if (!n) return '';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/**
 * A background-job section's row body in the Generate and Review steps: starting,
 * then a NEUTRAL "started" line saying where the result will land (it isn't polled,
 * so it never claims done), or the failure.
 */
export function JobRunRow({
  label,
  status,
  startedMessage,
}: {
  label: string;
  status: { kind: 'running' } | { kind: 'started' } | { kind: 'error'; message: string };
  startedMessage: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-4">
      <span className="text-sm font-medium">{label}</span>
      <span className="text-xs text-right">
        {status.kind === 'running' && <ShimmerText>Starting</ShimmerText>}
        {status.kind === 'started' && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground max-w-[60ch]">
            {startedMessage}
          </span>
        )}
        {status.kind === 'error' && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 text-destructive px-2 py-0.5 font-medium max-w-[60ch] truncate" title={status.message}>
            Couldn’t start — {status.message}
          </span>
        )}
      </span>
    </div>
  );
}
