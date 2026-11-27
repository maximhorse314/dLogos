# Explore Landing Page Revamp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the conditional home/explore split with a single momentum-first landing page showing real stats, live activity, masonry nominations, and trending sections — all in the V3 design system.

**Architecture:** New `NewExploreLandingPage` component composed of ~10 focused section components. Routes `/` and `/explore` both render it. Marketing page moves to `/for-fans`. One new API endpoint (`GET /api/v2/activity`) for global activity feed. All other data comes from existing hooks.

**Tech Stack:** Next.js Pages Router, Tailwind CSS, SWR, V3 design system (GlassCard, GoldRingAvatar, PodcastGradientBorder, HexagonVoterAvatar), Embla carousel, Lucide icons, Supabase.

**Spec:** `docs/superpowers/specs/2026-04-09-explore-landing-revamp-design.md`
**Prototype:** `.superpowers/brainstorm/33517-1775758886/content/08-full-page-flow.html`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `pages/for-fans.tsx` | Create | Marketing page route |
| `pages/home.tsx` | Modify | Redirect to `/for-fans` |
| `pages/index.tsx` | Modify | Remove auth conditional, render NewExploreLandingPage |
| `pages/explore.tsx` | Modify | Render NewExploreLandingPage |
| `pages/_app.tsx` | Modify | Update layout conditional (lines ~76-82) |
| `pages/api/v2/activity.ts` | Create | Global activity feed endpoint |
| `hooks/useGlobalActivity.ts` | Create | SWR hook for global activity |
| `components/explore/HeroSection.tsx` | Create | Tagline + subtitle |
| `components/explore/PlatformStatsBar.tsx` | Create | 4 real stats in GlassCard |
| `components/explore/GlobalActivityTicker.tsx` | Create | Vertical auto-scroll activity feed |
| `components/explore/NominationFilterBar.tsx` | Create | Sort + podcast/guest filters (sticky) |
| `components/explore/NominationMasonryGrid.tsx` | Create | CSS columns wrapping SpeakerCards |
| `components/explore/TrendingGuestsScroller.tsx` | Create | Embla carousel of trending guests |
| `components/explore/TrendingPodcastsScroller.tsx` | Create | Embla carousel of trending podcasts |
| `components/explore/HowItWorks.tsx` | Create | 4-step grid |
| `components/explore/NominateCTABanner.tsx` | Create | Purple gradient CTA |
| `components/explore/PersonalizedSection.tsx` | Create | Auth-gated user nominations |
| `components/ui/pages/NewExploreLandingPage.tsx` | Create | Page shell assembling all sections |

---

## Task 1: Routing — Create `/for-fans` and update `/home`

**Files:**
- Create: `pages/for-fans.tsx`
- Modify: `pages/home.tsx`

- [ ] **Step 1: Create `pages/for-fans.tsx`**

```tsx
import LandingPage from "@/components/ui/pages/LandingPage";

export default function ForFans() {
  return <LandingPage />;
}
```

- [ ] **Step 2: Update `pages/home.tsx` to redirect**

Replace the entire file content:

```tsx
import { GetServerSideProps } from "next";

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    redirect: {
      destination: "/for-fans",
      permanent: true,
    },
  };
};

export default function Home() {
  return null;
}
```

- [ ] **Step 3: Verify**

Run: `npm run dev`
- Visit `/for-fans` — should show the marketing LandingPage
- Visit `/home` — should 301 redirect to `/for-fans`

- [ ] **Step 4: Commit**

```bash
git add pages/for-fans.tsx pages/home.tsx
git commit -m "feat: move marketing page to /for-fans, redirect /home"
```

---

## Task 2: Routing — Update `_app.tsx` layout logic

**Files:**
- Modify: `pages/_app.tsx` (lines ~76-82)

- [ ] **Step 1: Update the `isLandingPageNoAuth` condition**

In `pages/_app.tsx`, find the condition (around line 76):

```tsx
const isLandingPageNoAuth = pathname === "/home" || pathname === "/podcasters" ||
  (pathname === "/podcasts/nominate" && !userInfo) ||
  (pathname === "/" && !userInfo) ||
  brand.id === "podcastshaper";
```

Replace with:

```tsx
const isLandingPageNoAuth = pathname === "/for-fans" || pathname === "/podcasters" ||
  (pathname === "/podcasts/nominate" && !userInfo) ||
  brand.id === "podcastshaper";
```

This removes: `pathname === "/home"` (now redirects) and `(pathname === "/" && !userInfo)` (new landing uses AppLayout).

- [ ] **Step 2: Verify**

Run: `npm run dev`
- Visit `/` while logged out — should show AppLayout (navbar visible), not bare LandingLayout
- Visit `/for-fans` — should show without AppLayout (LandingLayout, same as old marketing page)

- [ ] **Step 3: Commit**

```bash
git add pages/_app.tsx
git commit -m "feat: update layout logic for new landing page routing"
```

---

## Task 3: Global Activity API Endpoint

**Files:**
- Create: `pages/api/v2/activity.ts`

- [ ] **Step 1: Create the endpoint**

Adapt from `pages/api/v2/podcasts/[id]/activity.ts` — remove the `podcast_id` filter so it queries across all podcasts. Use `withPublicReadApi` since this is a public GET.

```tsx
import type { NextApiRequest, NextApiResponse } from "next";
import { createClient } from "@supabase/supabase-js";
import { withPublicReadApi } from "@/utils/apiHelpers";
import { successResponse, errorResponse } from "@/utils/apiHelpers";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

interface ActivityActor {
  name: string;
  image_url: string | null;
  x_handle: string | null;
}

interface ActivityItem {
  id: string;
  type: "vote" | "topic" | "question" | "comment" | "pledge";
  actor: ActivityActor;
  target: string | null;
  podcast_name: string | null;
  detail: string | null;
  created_at: string;
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    // Fetch recent votes (nomination_signatures → now podcast_nomination_votes)
    const { data: votes } = await supabase
      .from("podcast_nomination_votes")
      .select("id, x_handle, comment, created_at, voter_id, podcast_id, podcasts(name)")
      .order("created_at", { ascending: false })
      .limit(limit);

    // Fetch recent topics and questions
    const { data: topics } = await supabase
      .from("topics")
      .select("id, type, title, speaker_x_handle, created_at, creator_id, podcast_id, podcasts(name)")
      .order("created_at", { ascending: false })
      .limit(limit);

    // Build activity list
    const activities: ActivityItem[] = [];

    // Process votes
    for (const vote of votes || []) {
      const speakerHandle = vote.x_handle;
      activities.push({
        id: `vote-${vote.id}`,
        type: "vote",
        actor: {
          name: speakerHandle ? `@${speakerHandle.replace("@", "")}` : "Someone",
          image_url: null,
          x_handle: null,
        },
        target: speakerHandle,
        podcast_name: (vote as any).podcasts?.name || null,
        detail: vote.comment || null,
        created_at: vote.created_at,
      });
    }

    // Process topics/questions
    for (const topic of topics || []) {
      activities.push({
        id: `${topic.type}-${topic.id}`,
        type: topic.type === "question" ? "question" : "topic",
        actor: {
          name: "A fan",
          image_url: null,
          x_handle: null,
        },
        target: topic.speaker_x_handle,
        podcast_name: (topic as any).podcasts?.name || null,
        detail: topic.title,
        created_at: topic.created_at,
      });
    }

    // Enrich actor names from profiles where we have voter_id/creator_id
    const voterIds = (votes || []).map(v => v.voter_id).filter(Boolean);
    const creatorIds = (topics || []).map(t => t.creator_id).filter(Boolean);
    const allProfileIds = [...new Set([...voterIds, ...creatorIds])];

    if (allProfileIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, first_name, last_name, display_name, image_url")
        .in("id", allProfileIds);

      const profileMap = new Map((profiles || []).map(p => [p.id, p]));

      // Enrich vote actors
      (votes || []).forEach((vote, i) => {
        if (vote.voter_id && profileMap.has(vote.voter_id)) {
          const profile = profileMap.get(vote.voter_id)!;
          const name = profile.display_name || 
            [profile.first_name, profile.last_name].filter(Boolean).join(" ") || 
            "A fan";
          const activityIdx = activities.findIndex(a => a.id === `vote-${vote.id}`);
          if (activityIdx >= 0) {
            activities[activityIdx].actor = {
              name,
              image_url: profile.image_url,
              x_handle: null,
            };
          }
        }
      });

      // Enrich topic actors
      (topics || []).forEach((topic) => {
        if (topic.creator_id && profileMap.has(topic.creator_id)) {
          const profile = profileMap.get(topic.creator_id)!;
          const name = profile.display_name ||
            [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
            "A fan";
          const activityIdx = activities.findIndex(a => a.id === `${topic.type}-${topic.id}`);
          if (activityIdx >= 0) {
            activities[activityIdx].actor = {
              name,
              image_url: profile.image_url,
              x_handle: null,
            };
          }
        }
      });
    }

    // Sort by created_at descending, limit
    activities.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const limited = activities.slice(0, limit);

    return res.status(200).json(successResponse(limited));
  } catch (error) {
    console.error("Global activity error:", error);
    return res.status(500).json(errorResponse("Failed to fetch activity"));
  }
}

export default withPublicReadApi(handler);
```

- [ ] **Step 2: Verify**

Run: `npm run dev`
Then: `curl http://localhost:3000/api/v2/activity?limit=5 | jq .`
Expected: JSON with `success: true` and `data` array of activity items.

- [ ] **Step 3: Commit**

```bash
git add pages/api/v2/activity.ts
git commit -m "feat: add global activity feed API endpoint"
```

---

## Task 4: `useGlobalActivity` Hook

**Files:**
- Create: `hooks/useGlobalActivity.ts`

- [ ] **Step 1: Create the hook**

```tsx
import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then(r => r.json()).then(d => d.data);

export interface GlobalActivity {
  id: string;
  type: "vote" | "topic" | "question" | "comment" | "pledge";
  actor: {
    name: string;
    image_url: string | null;
    x_handle: string | null;
  };
  target: string | null;
  podcast_name: string | null;
  detail: string | null;
  created_at: string;
}

interface UseGlobalActivityOptions {
  limit?: number;
  enabled?: boolean;
}

export function useGlobalActivity({
  limit = 30,
  enabled = true,
}: UseGlobalActivityOptions = {}) {
  const { data, error, isLoading, mutate } = useSWR<GlobalActivity[]>(
    enabled ? `/api/v2/activity?limit=${limit}` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
      refreshInterval: 60000,
    }
  );

  return {
    activities: data || [],
    isLoading,
    error,
    mutate,
  };
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit` — should pass with no errors on the new file.

- [ ] **Step 3: Commit**

```bash
git add hooks/useGlobalActivity.ts
git commit -m "feat: add useGlobalActivity SWR hook"
```

---

## Task 5: HeroSection Component

**Files:**
- Create: `components/explore/HeroSection.tsx`

- [ ] **Step 1: Create the component**

```tsx
import { Text } from "@/components/ui/atoms/typography/Text";

export function HeroSection() {
  return (
    <div className="text-center pt-12 pb-8 md:pt-16 md:pb-10 relative">
      {/* Subtle radial glow */}
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[350px] pointer-events-none"
        style={{
          background: "radial-gradient(ellipse, rgba(130,107,255,0.06) 0%, transparent 65%)",
        }}
      />
      <h1 className="text-3xl md:text-4xl lg:text-[44px] font-extrabold leading-[1.12] mb-4 relative">
        Shape the conversations<br />
        <span className="bg-gradient-to-r from-dld-violet to-dld-gold2 bg-clip-text text-transparent">
          the world is waiting for
        </span>
      </h1>
      <Text
        variant="bodyM"
        className="text-gray-500 dark:text-gray-400 max-w-[560px] mx-auto leading-relaxed"
      >
        Vote for guests. Suggest topics. Pledge capital. Rally your network.
        The conversations you champion shape what gets heard.
      </Text>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/explore/HeroSection.tsx
git commit -m "feat: add HeroSection component for explore landing"
```

---

## Task 6: PlatformStatsBar Component

**Files:**
- Create: `components/explore/PlatformStatsBar.tsx`

- [ ] **Step 1: Create the component**

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { Star, ArrowUp, DollarSign, Users } from "lucide-react";
import { GlassCard } from "@/components/v3/V3Primitives";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { useRecentPledges } from "@/hooks/useRecentPledges";
import { useKolsCount } from "@/hooks/useKolsCount";

function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const [displayed, setDisplayed] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (!ref.current || hasAnimated.current || value === 0) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasAnimated.current) {
          hasAnimated.current = true;
          const duration = 1200;
          const start = performance.now();
          const animate = (now: number) => {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayed(Math.round(eased * value));
            if (progress < 1) requestAnimationFrame(animate);
          };
          requestAnimationFrame(animate);
          observer.disconnect();
        }
      },
      { threshold: 0.3 }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [value]);

  const formatted = displayed.toLocaleString();

  return (
    <div ref={ref} className={className}>
      {formatted}
    </div>
  );
}

const STATS_CONFIG = [
  { key: "nominations", label: "Nominations", Icon: Star, iconColor: "text-dld-violet", prefix: "" },
  { key: "votes", label: "Votes cast", Icon: ArrowUp, iconColor: "text-dld-violet", prefix: "" },
  { key: "pledged", label: "Capital pledged", Icon: DollarSign, iconColor: "text-dld-gold2", prefix: "$" },
  { key: "speakers", label: "Speakers nominated", Icon: Users, iconColor: "text-dld-gold2", prefix: "" },
] as const;

export function PlatformStatsBar() {
  const { count: nominationsCount } = usePodcastNominationVotesCount({});
  const { count: votesCount } = usePodcastNominationVotesCount({ distinct_voter: false });
  const { totals } = useRecentPledges();
  const { count: speakersCount } = useKolsCount();

  const values: Record<string, number> = {
    nominations: nominationsCount || 0,
    votes: votesCount || 0,
    pledged: totals?.total_amount_cents || 0,
    speakers: speakersCount || 0,
  };

  return (
    <GlassCard hover={false} className="grid grid-cols-2 md:flex md:items-center overflow-hidden mb-5">
      {STATS_CONFIG.map((stat, i) => (
        <div
          key={stat.key}
          className={`flex flex-col items-center py-5 px-3 flex-1 ${
            i < STATS_CONFIG.length - 1 ? "border-r border-gray-200 dark:border-dld-white/5" : ""
          }`}
        >
          <stat.Icon className={`w-[18px] h-[18px] mb-2 ${stat.iconColor}`} strokeWidth={2} />
          <div className="text-2xl font-extrabold text-gray-900 dark:text-white leading-none flex items-baseline gap-0.5">
            {stat.prefix && <span className="text-lg">{stat.prefix}</span>}
            <AnimatedNumber
              value={stat.key === "pledged" ? Math.round(values[stat.key] / 100) : values[stat.key]}
              className=""
            />
          </div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400 mt-1.5">
            {stat.label}
          </div>
        </div>
      ))}
    </GlassCard>
  );
}
```

Note: The `pledged` stat label shows "Capital pledged" while the animated number shows the dollar amount. Adjust the `AnimatedNumber` display: for pledged, prefix with `$` in the display.

- [ ] **Step 2: Verify**

Run: `npm run dev` — visit `/`, confirm stats bar renders with real numbers (or 0 if no data).

- [ ] **Step 3: Commit**

```bash
git add components/explore/PlatformStatsBar.tsx
git commit -m "feat: add PlatformStatsBar with animated count-up"
```

---

## Task 7: GlobalActivityTicker Component

**Files:**
- Create: `components/explore/GlobalActivityTicker.tsx`

- [ ] **Step 1: Create the component**

Adapt the `V3ActivityFeed` (`components/podcast/v3/V3ActivityFeed.tsx`) rAF scroll pattern from horizontal to vertical.

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { GlassCard } from "@/components/v3/V3Primitives";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { useGlobalActivity, GlobalActivity } from "@/hooks/useGlobalActivity";

const TYPE_BADGE: Record<string, { label: string; className: string }> = {
  vote: { label: "VOTE", className: "text-dld-violet bg-dld-violet/10" },
  pledge: { label: "PLEDGE", className: "text-dld-gold2 bg-dld-gold2/[0.08]" },
  topic: { label: "TOPIC", className: "text-blue-500 bg-blue-500/[0.08]" },
  question: { label: "QUESTION", className: "text-cyan-500 bg-cyan-500/[0.08]" },
  comment: { label: "COMMENT", className: "text-orange-500 bg-orange-500/[0.08]" },
};

function formatTimeAgo(timestamp: string): string {
  const ms = Date.now() - new Date(timestamp).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function ActivityRow({ item }: { item: GlobalActivity }) {
  const badge = TYPE_BADGE[item.type] || TYPE_BADGE.vote;
  return (
    <div className="flex items-center gap-2.5 px-5 py-2.5 border-b border-gray-100 dark:border-dld-white/[0.03]">
      <HexagonVoterAvatar
        alt={item.actor.name}
        initials={item.actor.name.charAt(0)}
        size="xs"
        src={item.actor.image_url || undefined}
      />
      <div className="flex-1 min-w-0 text-[13px] text-gray-900 dark:text-white truncate">
        <span className="font-semibold">{item.actor.name}</span>{" "}
        <span className="text-gray-500 dark:text-gray-400">
          {item.type === "vote" && "voted for"}
          {item.type === "topic" && "suggested topic:"}
          {item.type === "question" && "asked:"}
          {item.type === "comment" && "commented on"}
          {item.type === "pledge" && "pledged for"}
        </span>{" "}
        {item.target && <span className="font-semibold">{item.target}</span>}
        {item.podcast_name && (
          <span className="text-gray-500 dark:text-gray-400"> on {item.podcast_name}</span>
        )}
      </div>
      <span
        className={`font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 rounded flex-shrink-0 ${badge.className}`}
      >
        {badge.label}
      </span>
      <span className="font-mono text-[10px] text-gray-400 dark:text-gray-500 flex-shrink-0 min-w-[28px] text-right">
        {formatTimeAgo(item.created_at)}
      </span>
    </div>
  );
}

export function GlobalActivityTicker({ speed = 30 }: { speed?: number }) {
  const { activities, isLoading } = useGlobalActivity({ limit: 30 });
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const scrollPositionRef = useRef(0);
  const animationRef = useRef<number>();

  // Duplicate for seamless vertical loop
  const duplicated = activities.length < 3
    ? activities
    : [...activities, ...activities, ...activities];

  useEffect(() => {
    if (activities.length <= 1 || isPaused) return;
    const el = scrollRef.current;
    if (!el) return;

    let lastTime = 0;
    const animate = (currentTime: number) => {
      if (lastTime === 0) lastTime = currentTime;
      const delta = currentTime - lastTime;
      lastTime = currentTime;

      const singleSetHeight = el.scrollHeight / 3;
      scrollPositionRef.current += (speed * delta) / 1000;
      if (scrollPositionRef.current >= singleSetHeight) {
        scrollPositionRef.current -= singleSetHeight;
      }
      el.style.transform = `translateY(-${scrollPositionRef.current}px)`;
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [activities.length, isPaused, speed]);

  if (isLoading || activities.length === 0) return null;

  return (
    <GlassCard hover={false} className="overflow-hidden mb-7">
      {/* Header */}
      <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-200 dark:border-dld-white/[0.05]">
        <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_theme(colors.emerald.500)] animate-pulse" />
        <span className="text-sm font-bold text-gray-900 dark:text-white">Live activity</span>
        <span className="ml-auto font-mono text-[11px] text-gray-400 dark:text-gray-500">
          across all nominations
        </span>
      </div>

      {/* Scrolling container */}
      <div
        className="relative max-h-[220px] overflow-hidden"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {/* Top fade */}
        <div className="absolute top-0 left-0 right-0 h-5 bg-gradient-to-b from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />
        {/* Bottom fade */}
        <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />

        <div ref={scrollRef} style={{ willChange: "transform" }}>
          {duplicated.map((item, idx) => (
            <ActivityRow key={`${item.id}-${idx}`} item={item} />
          ))}
        </div>
      </div>
    </GlassCard>
  );
}
```

- [ ] **Step 2: Verify**

Run: `npm run dev` — the ticker should scroll vertically and pause on hover. If no activity data exists yet, component returns null gracefully.

- [ ] **Step 3: Commit**

```bash
git add components/explore/GlobalActivityTicker.tsx
git commit -m "feat: add GlobalActivityTicker with vertical auto-scroll"
```

---

## Task 8: NominationFilterBar Component

**Files:**
- Create: `components/explore/NominationFilterBar.tsx`

- [ ] **Step 1: Create the component**

Adapt filter logic from `ExplorePage.tsx` (lines ~270-320). The bar is sticky below the navbar.

```tsx
"use client";

import { cn } from "@/utils/utils";

export type SortOption = "popular" | "new" | "most_voted" | "highest_velocity";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "popular", label: "Popular" },
  { value: "new", label: "New & noteworthy" },
  { value: "most_voted", label: "Most voted" },
  { value: "highest_velocity", label: "Highest velocity" },
];

interface NominationFilterBarProps {
  activeSort: SortOption;
  onSortChange: (sort: SortOption) => void;
  resultCount: number;
  className?: string;
}

export function NominationFilterBar({
  activeSort,
  onSortChange,
  resultCount,
  className,
}: NominationFilterBarProps) {
  return (
    <div
      className={cn(
        "sticky top-[53px] z-40 -mx-1 px-1 py-3",
        "bg-white/90 dark:bg-[#090909]/92 backdrop-blur-lg",
        "border-b border-gray-200 dark:border-dld-white/5",
        "flex items-center gap-2.5 flex-wrap",
        className
      )}
    >
      <select
        value={activeSort}
        onChange={(e) => onSortChange(e.target.value as SortOption)}
        className={cn(
          "bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10",
          "rounded-lg text-sm font-semibold px-3 py-2 pr-8",
          "text-gray-900 dark:text-white cursor-pointer outline-none",
          "appearance-none bg-no-repeat bg-[right_10px_center]",
          "bg-[length:10px_6px]"
        )}
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='10' height='6' viewBox='0 0 10 6' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23826BFF' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`,
        }}
      >
        {SORT_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <span className="ml-auto font-mono text-xs text-gray-400 dark:text-gray-500">
        {resultCount} nomination{resultCount !== 1 ? "s" : ""}
      </span>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/explore/NominationFilterBar.tsx
git commit -m "feat: add NominationFilterBar with sticky sort controls"
```

---

## Task 9: NominationMasonryGrid Component

**Files:**
- Create: `components/explore/NominationMasonryGrid.tsx`

- [ ] **Step 1: Create the component**

Wraps existing `SpeakerCard` in CSS masonry columns with stagger-in animation.

```tsx
"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { Button } from "@/components/ui/atoms/button/Button";
import type { HottestNomination } from "@/hooks/useHottestNominees";
import { generateDisplayName, generatePodGuestUrl } from "@/utils/utils";
import { cn } from "@/utils/utils";

interface NominationMasonryGridProps {
  nominations: HottestNomination[];
  isLoading: boolean;
}

function NominationCardWrapper({
  nomination,
  index,
}: {
  nomination: HottestNomination;
  index: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const delay = (index % 12) * 60;
  const speakerName = generateDisplayName(nomination.nominee ?? undefined) || nomination.x_handle || "Unknown";
  const podcastName = nomination.podcast?.name || "";
  const guestUrl = generatePodGuestUrl(
    nomination.podcast?.slug || "",
    nomination.x_handle || ""
  );

  return (
    <div
      ref={ref}
      className="break-inside-avoid mb-5"
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(24px)",
        transition: `opacity 0.5s ease ${delay}ms, transform 0.5s ease ${delay}ms`,
      }}
    >
      <SpeakerCard
        variant="standard"
        title={speakerName}
        subtitle={nomination.x_handle ? `@${nomination.x_handle.replace("@", "")}` : undefined}
        primaryImage={{
          src: nomination.nominee?.image_url || "",
          alt: speakerName,
        }}
        secondaryTitle={podcastName}
        secondaryImage={{
          src: nomination.podcast?.image_url || "",
          alt: podcastName,
        }}
        metric={{
          label: "votes",
          value: nomination.votes_count || nomination.signatures_count || 0,
        }}
        action={{
          label: "Shape this conversation",
          href: guestUrl || "#",
        }}
        className={cn(
          "transition-all duration-300",
          "hover:-translate-y-1 hover:shadow-lg hover:shadow-dld-violet/15",
          "hover:border-dld-violet/25"
        )}
      />
    </div>
  );
}

export function NominationMasonryGrid({
  nominations,
  isLoading,
}: NominationMasonryGridProps) {
  const [visibleRows, setVisibleRows] = useState(5);
  const perRow = 4;
  const shown = nominations.slice(0, visibleRows * perRow);
  const hasMore = nominations.length > shown.length;

  const loadMore = useCallback(() => setVisibleRows((v) => v + 3), []);

  if (isLoading) {
    return (
      <div className="columns-1 sm:columns-2 md:columns-3 lg:columns-4 gap-5 py-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="break-inside-avoid mb-5 h-48 rounded-xl bg-gray-100 dark:bg-dld-white/[0.04] animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (nominations.length === 0) {
    return (
      <div className="text-center py-20 text-gray-400 dark:text-gray-500">
        <div className="text-5xl mb-4">🔍</div>
        <div className="text-lg font-semibold mb-1">No nominations found</div>
        <div className="text-sm">Try a different filter</div>
      </div>
    );
  }

  return (
    <>
      <div className="columns-1 sm:columns-2 md:columns-3 lg:columns-4 gap-5 py-4">
        {shown.map((nom, i) => (
          <NominationCardWrapper
            key={`${nom.x_handle}-${nom.top_podcast_id}-${i}`}
            nomination={nom}
            index={i}
          />
        ))}
      </div>

      {hasMore && (
        <div className="text-center py-8">
          <Button variant="outline" onClick={loadMore}>
            Load more nominations
          </Button>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Verify**

Run: `npm run dev` — confirm masonry layout renders with existing SpeakerCard styling, stagger-in works on scroll.

- [ ] **Step 3: Commit**

```bash
git add components/explore/NominationMasonryGrid.tsx
git commit -m "feat: add NominationMasonryGrid with stagger-in animations"
```

---

## Task 10: TrendingGuestsScroller Component

**Files:**
- Create: `components/explore/TrendingGuestsScroller.tsx`

- [ ] **Step 1: Create the component**

```tsx
"use client";

import { Text } from "@/components/ui/atoms/typography/Text";
import { GlassCard } from "@/components/v3/V3Primitives";
import { GoldRingAvatar } from "@/components/v3/V3Primitives";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import { generateDisplayName } from "@/utils/utils";

export function TrendingGuestsScroller() {
  const { nominations } = useHottestNominees({
    sortBy: "trending",
    days: 7,
    limit: 20,
    includeNominee: true,
    includePodcast: false,
  });

  // Group by speaker to get cross-podcast nomination counts
  const guestMap = new Map<string, { name: string; handle: string; imageUrl: string | null; count: number }>();
  for (const nom of nominations) {
    const handle = nom.x_handle || "";
    if (!guestMap.has(handle)) {
      guestMap.set(handle, {
        name: generateDisplayName(nom.nominee ?? undefined) || handle,
        handle: handle ? `@${handle.replace("@", "")}` : "",
        imageUrl: nom.nominee?.image_url || null,
        count: 0,
      });
    }
    guestMap.get(handle)!.count += 1;
  }
  const guests = Array.from(guestMap.values()).sort((a, b) => b.count - a.count).slice(0, 12);

  if (guests.length === 0) return null;

  return (
    <div className="mb-12">
      <div className="flex items-end justify-between mb-4">
        <div>
          <Text variant="h4" className="font-bold text-gray-900 dark:text-white">
            Trending guests
          </Text>
          <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 mt-1">
            The speakers audiences want to hear from
          </Text>
        </div>
      </div>

      <Carousel opts={{ align: "start", dragFree: true }}>
        <CarouselContent className="-ml-3">
          {guests.map((guest) => (
            <CarouselItem key={guest.handle} className="pl-3 basis-[180px] md:basis-[200px]">
              <GlassCard className="text-center p-5">
                <div className="flex justify-center mb-3">
                  <GoldRingAvatar
                    name={guest.name}
                    imageUrl={guest.imageUrl}
                    size="lg"
                  />
                </div>
                <Text variant="bodyS" className="font-bold text-gray-900 dark:text-white truncate">
                  {guest.name}
                </Text>
                <div className="font-mono text-[11px] text-gray-400 dark:text-gray-500 truncate">
                  {guest.handle}
                </div>
                <div className="font-mono text-xs text-dld-violet font-semibold mt-2">
                  {guest.count} nomination{guest.count !== 1 ? "s" : ""}
                </div>
              </GlassCard>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious className="hidden md:flex" />
        <CarouselNext className="hidden md:flex" />
      </Carousel>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/explore/TrendingGuestsScroller.tsx
git commit -m "feat: add TrendingGuestsScroller with Embla carousel"
```

---

## Task 11: TrendingPodcastsScroller Component

**Files:**
- Create: `components/explore/TrendingPodcastsScroller.tsx`

- [ ] **Step 1: Create the component**

```tsx
"use client";

import { Text } from "@/components/ui/atoms/typography/Text";
import { GlassCard } from "@/components/v3/V3Primitives";
import { PodcastGradientBorder } from "@/components/v3/V3Primitives";
import { PodcastImage } from "@/components/ui/atoms/images/PodcastImage";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { usePodcasts } from "@/hooks/usePodcasts";
import type { Podcast } from "@/interfaces/podcast";

export function TrendingPodcastsScroller() {
  const { podcasts } = usePodcasts({
    sortBy: "votes_count_period",
    days: 7,
    limit: 12,
  });

  if (podcasts.length === 0) return null;

  return (
    <div className="mb-12">
      <div className="flex items-end justify-between mb-4">
        <div>
          <Text variant="h4" className="font-bold text-gray-900 dark:text-white">
            Trending podcasts
          </Text>
          <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 mt-1">
            The shows with the most active fan demand
          </Text>
        </div>
      </div>

      <Carousel opts={{ align: "start", dragFree: true }}>
        <CarouselContent className="-ml-3">
          {podcasts.map((podcast: Podcast) => (
            <CarouselItem key={podcast.id} className="pl-3 basis-[240px] md:basis-[260px]">
              <GlassCard className="p-5">
                <div className="flex items-center gap-2.5 mb-3">
                  <PodcastGradientBorder className="w-10 h-10 flex-shrink-0">
                    <PodcastImage
                      src={podcast.image_url}
                      alt={podcast.name}
                      width={36}
                      height={36}
                      className="rounded-lg"
                    />
                  </PodcastGradientBorder>
                  <div className="min-w-0 flex-1">
                    <Text variant="bodyS" className="font-bold text-gray-900 dark:text-white truncate">
                      {podcast.name}
                    </Text>
                    <div className="font-mono text-[11px] text-gray-400 dark:text-gray-500 truncate">
                      {podcast.host_name || ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-dld-violet font-semibold">
                    {podcast.nominations_count || 0} nominations
                  </span>
                  <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                    {(podcast.votes_count || 0).toLocaleString()} votes
                  </span>
                </div>
              </GlassCard>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious className="hidden md:flex" />
        <CarouselNext className="hidden md:flex" />
      </Carousel>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/explore/TrendingPodcastsScroller.tsx
git commit -m "feat: add TrendingPodcastsScroller with Embla carousel"
```

---

## Task 12: HowItWorks + NominateCTABanner Components

**Files:**
- Create: `components/explore/HowItWorks.tsx`
- Create: `components/explore/NominateCTABanner.tsx`

- [ ] **Step 1: Create HowItWorks**

```tsx
import { ArrowUp, Pencil, DollarSign, Users } from "lucide-react";
import { GlassCard } from "@/components/v3/V3Primitives";
import { Text } from "@/components/ui/atoms/typography/Text";

const STEPS = [
  { title: "Vote", desc: "Nominate guests you want to hear on your favorite podcasts. One click, real signal.", Icon: ArrowUp, iconBg: "bg-dld-violet/[0.08]", iconColor: "text-dld-violet" },
  { title: "Shape", desc: "Add questions, suggest topics, and provide context for why the conversation matters.", Icon: Pencil, iconBg: "bg-dld-violet/[0.08]", iconColor: "text-dld-violet" },
  { title: "Pledge", desc: "Put capital behind nominations to strengthen the demand signal hosts see.", Icon: DollarSign, iconBg: "bg-dld-gold2/[0.08]", iconColor: "text-dld-gold2" },
  { title: "Rally", desc: "Share with friends and communities. The more fans rally, the higher it climbs.", Icon: Users, iconBg: "bg-dld-violet/[0.08]", iconColor: "text-dld-violet" },
];

export function HowItWorks() {
  return (
    <div className="mb-12">
      <div className="text-center mb-7">
        <div className="font-mono text-[10px] font-bold text-dld-violet uppercase tracking-[1.5px] mb-2">
          How it works
        </div>
        <Text variant="h4" className="font-bold text-gray-900 dark:text-white">
          From campaign to conversation
        </Text>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {STEPS.map((step, i) => (
          <GlassCard key={step.title} hover={false} className="text-center p-6 relative">
            {i < STEPS.length - 1 && (
              <div className="absolute top-1/2 -right-3 -translate-y-1/2 text-gray-200 dark:text-dld-white/10 text-lg hidden lg:block">
                →
              </div>
            )}
            <div className={`w-12 h-12 rounded-xl ${step.iconBg} flex items-center justify-center mx-auto mb-3.5`}>
              <step.Icon className={`w-6 h-6 ${step.iconColor}`} strokeWidth={2} />
            </div>
            <Text variant="bodyM" className="font-bold text-gray-900 dark:text-white mb-1.5">
              {step.title}
            </Text>
            <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 leading-relaxed">
              {step.desc}
            </Text>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create NominateCTABanner**

```tsx
import Link from "next/link";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Button } from "@/components/ui/atoms/button/Button";

export function NominateCTABanner() {
  return (
    <div className="rounded-2xl mb-12 overflow-hidden bg-gradient-to-br from-[#201358] to-[#36208D] border border-dld-violet/15 p-8 md:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
      <div className="flex-1">
        <Text variant="h4" className="font-extrabold text-white mb-2.5 leading-tight">
          Don&apos;t see the conversation you want?
        </Text>
        <Text variant="bodyM" className="text-white/60 leading-relaxed max-w-xl">
          Nominate a guest for any podcast. Add why the episode matters, what questions
          should be asked, and rally others to make it happen.
        </Text>
      </div>
      <Link href="/podcasts/nominate" className="flex-shrink-0">
        <Button
          variant="primary"
          size="lg"
          className="shadow-lg shadow-dld-violet/40 whitespace-nowrap"
        >
          Nominate a guest →
        </Button>
      </Link>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add components/explore/HowItWorks.tsx components/explore/NominateCTABanner.tsx
git commit -m "feat: add HowItWorks and NominateCTABanner components"
```

---

## Task 13: PersonalizedSection Component

**Files:**
- Create: `components/explore/PersonalizedSection.tsx`

- [ ] **Step 1: Create the component**

```tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Text } from "@/components/ui/atoms/typography/Text";
import { GlassCard } from "@/components/v3/V3Primitives";
import { GoldRingAvatar } from "@/components/v3/V3Primitives";
import { useAuthState } from "@/hooks/useAuthState";
import { generateDisplayName, generatePodGuestUrl } from "@/utils/utils";

interface PendingNomination {
  speaker: { x_handle?: string; first_name?: string; last_name?: string; image_url?: string };
  podcast: { id: string; name: string; image_url?: string; slug: string };
  timestamp: number;
}

export function PersonalizedSection() {
  const { userInfo } = useAuthState();
  const [pending, setPending] = useState<PendingNomination | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("dlogos_pending_nomination");
      if (raw) {
        const parsed = JSON.parse(raw) as PendingNomination;
        // Only show if less than 7 days old
        if (Date.now() - parsed.timestamp < 7 * 24 * 60 * 60 * 1000) {
          setPending(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  if (!userInfo) return null;
  if (!pending) return null;

  const speakerName = generateDisplayName(pending.speaker as any) || pending.speaker.x_handle || "a guest";
  const guestUrl = generatePodGuestUrl(pending.podcast.slug, pending.speaker.x_handle || "");

  return (
    <div className="mb-12">
      <Text variant="h4" className="font-bold text-gray-900 dark:text-white mb-4">
        Continue where you left off
      </Text>
      <Link href={guestUrl ? `${guestUrl}?from=nominate` : "/podcasts/nominate"}>
        <GlassCard className="p-5 flex items-center gap-4">
          <GoldRingAvatar
            name={speakerName}
            imageUrl={pending.speaker.image_url || null}
            size="md"
          />
          <div className="flex-1 min-w-0">
            <Text variant="bodyM" className="font-semibold text-gray-900 dark:text-white truncate">
              {speakerName} on {pending.podcast.name}
            </Text>
            <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400">
              You started this nomination — pick up where you left off
            </Text>
          </div>
          <span className="text-dld-violet font-semibold text-sm flex-shrink-0">Continue →</span>
        </GlassCard>
      </Link>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/explore/PersonalizedSection.tsx
git commit -m "feat: add PersonalizedSection for logged-in users"
```

---

## Task 14: Assemble NewExploreLandingPage

**Files:**
- Create: `components/ui/pages/NewExploreLandingPage.tsx`

- [ ] **Step 1: Create the page component**

```tsx
"use client";

import { useState, useMemo } from "react";
import { HeroSection } from "@/components/explore/HeroSection";
import { PlatformStatsBar } from "@/components/explore/PlatformStatsBar";
import { GlobalActivityTicker } from "@/components/explore/GlobalActivityTicker";
import { NominationFilterBar, SortOption } from "@/components/explore/NominationFilterBar";
import { NominationMasonryGrid } from "@/components/explore/NominationMasonryGrid";
import { TrendingGuestsScroller } from "@/components/explore/TrendingGuestsScroller";
import { TrendingPodcastsScroller } from "@/components/explore/TrendingPodcastsScroller";
import { HowItWorks } from "@/components/explore/HowItWorks";
import { NominateCTABanner } from "@/components/explore/NominateCTABanner";
import { PersonalizedSection } from "@/components/explore/PersonalizedSection";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import type { Podcast } from "@/interfaces/podcast";

function sortOptionToHookSort(sort: SortOption): "trending" | "top" | "new" {
  switch (sort) {
    case "popular": return "trending";
    case "most_voted": return "top";
    case "new": return "new";
    case "highest_velocity": return "trending";
    default: return "trending";
  }
}

export interface NewExploreLandingPageProps {
  trendingPodcasts?: Podcast[];
  emergingPodcasts?: Podcast[];
}

export default function NewExploreLandingPage({
  trendingPodcasts = [],
  emergingPodcasts = [],
}: NewExploreLandingPageProps) {
  const [activeSort, setActiveSort] = useState<SortOption>("popular");

  const { nominations, isLoading } = useHottestNominees({
    sortBy: sortOptionToHookSort(activeSort),
    limit: 50,
    days: activeSort === "new" ? 30 : 7,
    includeNominee: true,
    includePodcast: true,
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-7">
      <HeroSection />
      <PlatformStatsBar />
      <GlobalActivityTicker />

      <NominationFilterBar
        activeSort={activeSort}
        onSortChange={setActiveSort}
        resultCount={nominations.length}
      />

      <NominationMasonryGrid
        nominations={nominations}
        isLoading={isLoading}
      />

      <TrendingGuestsScroller />
      <TrendingPodcastsScroller />
      <HowItWorks />
      <NominateCTABanner />
      <PersonalizedSection />
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/ui/pages/NewExploreLandingPage.tsx
git commit -m "feat: assemble NewExploreLandingPage from section components"
```

---

## Task 15: Wire Up Routes — `pages/index.tsx` and `pages/explore.tsx`

**Files:**
- Modify: `pages/index.tsx`
- Modify: `pages/explore.tsx`

- [ ] **Step 1: Update `pages/index.tsx`**

Replace the component render logic. Keep `getServerSideProps` as-is. Remove the auth conditional:

Find the default export function (around lines 32-44) and replace it:

```tsx
import NewExploreLandingPage from "@/components/ui/pages/NewExploreLandingPage";

// ... keep existing imports for GetServerSideProps, loadTrendingPodcasts, loadEmergingPodcasts

interface HomePageProps {
  trendingPodcasts: Podcast[];
  emergingPodcasts: Podcast[];
}

export default function Home({ trendingPodcasts, emergingPodcasts }: HomePageProps) {
  return (
    <NewExploreLandingPage
      trendingPodcasts={trendingPodcasts}
      emergingPodcasts={emergingPodcasts}
    />
  );
}

// Keep getServerSideProps unchanged
```

Remove unused imports: `useAuthState`, `LandingPage`, `ExplorePage`.

- [ ] **Step 2: Update `pages/explore.tsx`**

Replace entire file:

```tsx
import NewExploreLandingPage from "@/components/ui/pages/NewExploreLandingPage";

export default function Explore() {
  return <NewExploreLandingPage />;
}
```

- [ ] **Step 3: Verify end-to-end**

Run: `npm run dev`
- Visit `/` (logged out) — should show new landing with hero, stats, activity, nominations
- Visit `/` (logged in) — same page + personalized section
- Visit `/explore` — same page
- Visit `/for-fans` — marketing page
- Visit `/home` — redirects to `/for-fans`

- [ ] **Step 4: Type check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 5: Commit**

```bash
git add pages/index.tsx pages/explore.tsx
git commit -m "feat: wire up routes to NewExploreLandingPage"
```

---

## Task 16: Visual QA Pass

- [ ] **Step 1: Check dark mode**

Toggle dark mode. All sections should work in both light and dark themes. Look for:
- Hard-coded colors that don't have `dark:` variants
- Text that disappears against backgrounds
- Borders that are invisible

- [ ] **Step 2: Check responsive breakpoints**

Resize browser through mobile → tablet → desktop. Verify:
- Stats bar: 2×2 grid on mobile, 4-col flex on desktop
- Masonry: 1 col mobile → 2 sm → 3 md → 4 lg
- Carousels: Draggable, arrows hidden on mobile, visible on desktop
- Filter bar: Wraps cleanly on small screens
- Hero: Font sizes scale down
- CTA banner: Stacks vertically on mobile

- [ ] **Step 3: Fix any issues found, commit**

```bash
git add -A
git commit -m "fix: visual QA fixes for explore landing page"
```
