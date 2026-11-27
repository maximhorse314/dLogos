// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronsUpDown,
  Coins,
  Copy,
  ExternalLink,
  Globe,
  Info,
  Lightbulb,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Play,
  RotateCcw,
  Save,
  Search,
  Sprout,
  Tag,
  Users,
  X,
} from "lucide-react";
import { SeedModalShell, SeedingFloatingButton } from "@/components/admin/SeedModalShell";
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSWRConfig } from "swr";
import { useAccessToken } from "@/hooks/useAccessToken";
import { imageUrlOr } from "@/lib/images/renderable";
import { useRssEpisodes } from "@/hooks/useRssEpisodes";
import { toast } from "@/components/ui/use-toast";
import type { PodcastPageConfig, RssEpisode, SimilarPod } from "@/interfaces/podcast";

// --- Types & helpers (from seedPageTypes) ---
export type SeedStep = 1 | 2 | 3;

export interface SeedPrompts {
  zeitgeist: string;
  category_similar: string;
  episode_breakdown: string;
  clips_highlights: string;
  deep_dives: string;
}

export type TaskStatus = "idle" | "running" | "done" | "skipped" | "error";

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface SeedTask {
  id: string;
  label: string;
  status: TaskStatus;
  error?: string;
  elapsedMs?: number;
  tokenUsage?: TokenUsage | null;
}

export interface ClipHighlight {
  url: string;
  title: string;
  platform: string;
  description: string;
  thumbnail?: string;
}

export interface DeepDiveLink {
  url: string;
  description: string;
}

export interface SpotlightData {
  insights: Array<{ text: string; tags: string[] }>;
  unansweredQuestions: Array<{ text: string }>;
}

export interface SocialLink {
  name: string;
  url: string;
}

export interface SeedResults {
  zeitgeist_context?: string;
  categories?: string[];
  description?: string;
  similar_pods?: SimilarPod[];
  social_links?: SocialLink[];
  spotlight_data?: SpotlightData;
  clips?: ClipHighlight[];
  deep_dives?: DeepDiveLink[];
}

function simplifyErrorMessage(msg: string): string {
  let s = msg
    .replace(/^["']|["']$/g, "")
    .replace(/\s*[\(\[]?\d{3}[\)\]]?\s*/g, "")
    .replace(/\s*See\s+more\s+info:.*$/i, "")
    .replace(/\s*https?:\/\/[^\s]+/g, "")
    .trim();
  if (/invalid|required|expected|path|code|message/i.test(s) && s.length > 80) {
    return "Something went wrong";
  }
  return s || "Something went wrong";
}

// --- useSeedPage hook ---
const INITIAL_TASKS: SeedTask[] = [
  { id: "zeitgeist", label: "Zeitgeist Context", status: "idle" },
  { id: "category_similar", label: "Categories & Similar Pods", status: "idle" },
  { id: "episode_breakdown", label: "Episode Breakdown", status: "idle" },
  { id: "clips_highlights", label: "Community Clips", status: "idle" },
  { id: "deep_dives", label: "Deep Dive Links", status: "idle" },
];

async function fetchWithAuth(url: string, body: object, token: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(simplifyErrorMessage(data.message || data.error || "Something went wrong"));
  }
  return data.data;
}

const ALL_CATEGORY_SECTIONS = ["categories", "description", "similar_pods", "social_links"] as const;

function useSeedPage(podcastId: string, accessToken: string | null, podcastCategories?: string[]) {
  const [step, setStep] = useState<SeedStep>(1);
  const [prompts, setPrompts] = useState<SeedPrompts | null>(null);
  const [promptsLoading, setPromptsLoading] = useState(false);
  const [editedPrompts, setEditedPrompts] = useState<Record<string, string>>({});
  const [tasks, setTasks] = useState<SeedTask[]>(INITIAL_TASKS);
  const [results, setResults] = useState<SeedResults>({});
  const [selectedEpisodeGuid, setSelectedEpisodeGuid] = useState<string>("");
  const [transcript, setTranscript] = useState("");
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(
    new Set(INITIAL_TASKS.map((t) => t.id))
  );
  const [zeitgeistEnabled, setZeitgeistEnabled] = useState(true);
  const [categorySections, setCategorySections] = useState<Set<string>>(
    new Set(ALL_CATEGORY_SECTIONS)
  );
  const timersRef = useRef<Map<string, number>>(new Map());

  const toggleTask = useCallback((taskId: string) => {
    // zeitgeist cannot be deselected — always required
    if (taskId === "zeitgeist") return;
    setSelectedTasks((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const updateTask = useCallback((id: string, updates: Partial<SeedTask>) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...updates } : t))
    );
  }, []);

  const startTimer = useCallback((id: string) => {
    timersRef.current.set(id, Date.now());
  }, []);

  const stopTimer = useCallback((id: string) => {
    const start = timersRef.current.get(id);
    const elapsed = start ? Date.now() - start : 0;
    timersRef.current.delete(id);
    return elapsed;
  }, []);

  const loadPrompts = useCallback(async () => {
    if (!accessToken) return;
    setPromptsLoading(true);
    try {
      const res = await fetch("/api/v2/admin/seed-page/prompts", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (data.success) {
        setPrompts(data.data);
        // Only initialize editedPrompts the first time — don't overwrite in-session edits
        setEditedPrompts((prev) => Object.keys(prev).length === 0 ? { ...data.data } : prev);
      }
    } catch (err) {
      console.error("Failed to load prompts:", err);
    } finally {
      setPromptsLoading(false);
    }
  }, [accessToken]);

  const savePrompt = useCallback(
    async (id: string, prompt: string) => {
      if (!accessToken) return;
      try {
        await fetch("/api/v2/admin/seed-page/prompts", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ id, prompt }),
        });
        setPrompts((prev) => (prev ? { ...prev, [id]: prompt } : prev));
      } catch (err) {
        console.error("Failed to save prompt:", err);
      }
    },
    [accessToken]
  );

  const runSeeding = useCallback(async () => {
    if (!accessToken) return;
    setStep(2);
    setTasks(INITIAL_TASKS.map((t) => ({ ...t, status: "idle" as TaskStatus })));
    setResults({});

    const token = accessToken;
    // Snapshot edited prompts at seeding time so changes mid-flight don't affect calls
    const overrides = editedPrompts;

    const runTask = async (
      id: string,
      fn: () => Promise<any>
    ) => {
      updateTask(id, { status: "running", error: undefined, tokenUsage: undefined });
      startTimer(id);
      try {
        const result = await fn();
        const elapsed = stopTimer(id);
        const tokenUsage: TokenUsage | null = result?.token_usage || null;
        updateTask(id, { status: "done", elapsedMs: elapsed, tokenUsage });
        return result;
      } catch (err) {
        const elapsed = stopTimer(id);
        const raw = err instanceof Error ? err.message : "Unknown error";
        updateTask(id, { status: "error", error: simplifyErrorMessage(raw), elapsedMs: elapsed });
        return null;
      }
    };

    let zeitgeistContext = "";
    if (zeitgeistEnabled) {
      const zeitgeistResult = await runTask("zeitgeist", () =>
        fetchWithAuth("/api/v2/admin/seed-page/zeitgeist", {
          ...(overrides.zeitgeist ? { prompt_override: overrides.zeitgeist } : {}),
        }, token)
      );
      zeitgeistContext = zeitgeistResult?.zeitgeist_context || "";
    } else {
      updateTask("zeitgeist", { status: "skipped" });
    }
    setResults((prev) => ({ ...prev, zeitgeist_context: zeitgeistContext }));

    const sectionsArray = categorySections.size > 0 ? Array.from(categorySections) : undefined;

    const parallelPromises = [
      selectedTasks.has("category_similar")
        ? runTask("category_similar", () =>
            fetchWithAuth("/api/v2/admin/seed-page/category-similar", {
              podcast_id: podcastId,
              zeitgeist_context: zeitgeistContext,
              ...(overrides.category_similar ? { prompt_override: overrides.category_similar } : {}),
              ...(sectionsArray ? { sections: sectionsArray } : {}),
            }, token)
          ).then((data) => {
            if (data) {
              setResults((prev) => ({
                ...prev,
                categories: data.categories,
                description: data.description,
                similar_pods: data.similar_pods,
                social_links: data.social_links,
              }));
            }
          })
        : (updateTask("category_similar", { status: "skipped" }),
           Promise.resolve()),

      selectedTasks.has("episode_breakdown") && transcript
        ? runTask("episode_breakdown", () =>
            fetchWithAuth("/api/v2/admin/seed-page/episode-breakdown", {
              podcast_id: podcastId,
              episode_guid: selectedEpisodeGuid,
              transcript,
              zeitgeist_context: zeitgeistContext,
              ...(overrides.episode_breakdown ? { prompt_override: overrides.episode_breakdown } : {}),
              ...(podcastCategories?.length ? { podcast_categories: podcastCategories } : {}),
            }, token)
          ).then((data) => {
            if (data) {
              setResults((prev) => ({
                ...prev,
                spotlight_data: {
                  insights: data.insights,
                  unansweredQuestions: data.unansweredQuestions,
                },
              }));
            }
          })
        : (updateTask("episode_breakdown", { status: "skipped" }),
           Promise.resolve()),

      selectedTasks.has("clips_highlights")
        ? runTask("clips_highlights", () =>
            fetchWithAuth("/api/v2/admin/seed-page/clips-highlights", {
              podcast_id: podcastId,
              zeitgeist_context: zeitgeistContext,
              item_count: 6,
              ...(overrides.clips_highlights ? { prompt_override: overrides.clips_highlights } : {}),
            }, token)
          ).then((data) => {
            if (data) {
              setResults((prev) => ({ ...prev, clips: data.clips || data }));
            }
          })
        : (updateTask("clips_highlights", { status: "skipped" }),
           Promise.resolve()),

      selectedTasks.has("deep_dives")
        ? runTask("deep_dives", () =>
            fetchWithAuth("/api/v2/admin/seed-page/deep-dives", {
              podcast_id: podcastId,
              zeitgeist_context: zeitgeistContext,
              item_count: 5,
              ...(overrides.deep_dives ? { prompt_override: overrides.deep_dives } : {}),
            }, token)
          ).then((data) => {
            if (data) {
              setResults((prev) => ({ ...prev, deep_dives: data.links || data }));
            }
          })
        : (updateTask("deep_dives", { status: "skipped" }),
           Promise.resolve()),
    ];

    await Promise.allSettled(parallelPromises);
  }, [accessToken, podcastId, selectedEpisodeGuid, transcript, editedPrompts, selectedTasks, podcastCategories, zeitgeistEnabled, categorySections, updateTask, startTimer, stopTimer]);

  const runSeedingWithoutEpisode = useCallback(async () => {
    if (!accessToken) return;
    setStep(2);
    setTasks(INITIAL_TASKS.map((t) => ({ ...t, status: "idle" as TaskStatus })));
    setResults({});

    const token = accessToken;
    const overrides = editedPrompts;

    const runTask = async (id: string, fn: () => Promise<any>) => {
      updateTask(id, { status: "running", error: undefined, tokenUsage: undefined });
      startTimer(id);
      try {
        const result = await fn();
        const elapsed = stopTimer(id);
        const tokenUsage: TokenUsage | null = result?.token_usage || null;
        updateTask(id, { status: "done", elapsedMs: elapsed, tokenUsage });
        return result;
      } catch (err) {
        const elapsed = stopTimer(id);
        const raw = err instanceof Error ? err.message : "Unknown error";
        updateTask(id, { status: "error", error: simplifyErrorMessage(raw), elapsedMs: elapsed });
        return null;
      }
    };

    updateTask("episode_breakdown", { status: "skipped" });

    let zeitgeistContext = "";
    if (zeitgeistEnabled) {
      const zeitgeistResult = await runTask("zeitgeist", () =>
        fetchWithAuth("/api/v2/admin/seed-page/zeitgeist", {
          ...(overrides.zeitgeist ? { prompt_override: overrides.zeitgeist } : {}),
        }, token)
      );
      zeitgeistContext = zeitgeistResult?.zeitgeist_context || "";
    } else {
      updateTask("zeitgeist", { status: "skipped" });
    }
    setResults((prev) => ({ ...prev, zeitgeist_context: zeitgeistContext }));

    const sectionsArray = categorySections.size > 0 ? Array.from(categorySections) : undefined;

    const parallelPromises = [
      selectedTasks.has("category_similar")
        ? runTask("category_similar", () =>
            fetchWithAuth("/api/v2/admin/seed-page/category-similar", {
              podcast_id: podcastId,
              zeitgeist_context: zeitgeistContext,
              ...(overrides.category_similar ? { prompt_override: overrides.category_similar } : {}),
              ...(sectionsArray ? { sections: sectionsArray } : {}),
            }, token)
          ).then((data) => {
            if (data) {
              setResults((prev) => ({
                ...prev,
                categories: data.categories,
                description: data.description,
                similar_pods: data.similar_pods,
                social_links: data.social_links,
              }));
            }
          })
        : (updateTask("category_similar", { status: "skipped" }),
           Promise.resolve()),
      selectedTasks.has("clips_highlights")
        ? runTask("clips_highlights", () =>
            fetchWithAuth("/api/v2/admin/seed-page/clips-highlights", {
              podcast_id: podcastId,
              zeitgeist_context: zeitgeistContext,
              item_count: 6,
              ...(overrides.clips_highlights ? { prompt_override: overrides.clips_highlights } : {}),
            }, token)
          ).then((data) => {
            if (data) setResults((prev) => ({ ...prev, clips: data.clips || data }));
          })
        : (updateTask("clips_highlights", { status: "skipped" }),
           Promise.resolve()),
      selectedTasks.has("deep_dives")
        ? runTask("deep_dives", () =>
            fetchWithAuth("/api/v2/admin/seed-page/deep-dives", {
              podcast_id: podcastId,
              zeitgeist_context: zeitgeistContext,
              item_count: 5,
              ...(overrides.deep_dives ? { prompt_override: overrides.deep_dives } : {}),
            }, token)
          ).then((data) => {
            if (data) setResults((prev) => ({ ...prev, deep_dives: data.links || data }));
          })
        : (updateTask("deep_dives", { status: "skipped" }),
           Promise.resolve()),
    ];

    await Promise.allSettled(parallelPromises);
  }, [accessToken, podcastId, editedPrompts, selectedTasks, zeitgeistEnabled, categorySections, updateTask, startTimer, stopTimer]);

  const retryTask = useCallback(
    async (taskId: string) => {
      if (!accessToken) return;
      const token = accessToken;
      const zeitgeistContext = results.zeitgeist_context || "";
      const overrides = editedPrompts;

      updateTask(taskId, { status: "running", error: undefined, tokenUsage: undefined });
      const startTime = Date.now();

      try {
        let data: any;
        switch (taskId) {
          case "zeitgeist":
            data = await fetchWithAuth("/api/v2/admin/seed-page/zeitgeist", {
              ...(overrides.zeitgeist ? { prompt_override: overrides.zeitgeist } : {}),
            }, token);
            setResults((prev) => ({ ...prev, zeitgeist_context: data.zeitgeist_context }));
            break;
          case "category_similar":
            data = await fetchWithAuth("/api/v2/admin/seed-page/category-similar", {
              podcast_id: podcastId, zeitgeist_context: zeitgeistContext,
              ...(overrides.category_similar ? { prompt_override: overrides.category_similar } : {}),
              ...(categorySections.size > 0 ? { sections: Array.from(categorySections) } : {}),
            }, token);
            setResults((prev) => ({ ...prev, categories: data.categories, description: data.description, similar_pods: data.similar_pods, social_links: data.social_links }));
            break;
          case "episode_breakdown":
            data = await fetchWithAuth("/api/v2/admin/seed-page/episode-breakdown", {
              podcast_id: podcastId, episode_guid: selectedEpisodeGuid, transcript, zeitgeist_context: zeitgeistContext,
              ...(overrides.episode_breakdown ? { prompt_override: overrides.episode_breakdown } : {}),
            }, token);
            setResults((prev) => ({ ...prev, spotlight_data: { insights: data.insights, unansweredQuestions: data.unansweredQuestions } }));
            break;
          case "clips_highlights":
            data = await fetchWithAuth("/api/v2/admin/seed-page/clips-highlights", {
              podcast_id: podcastId, zeitgeist_context: zeitgeistContext, item_count: 6,
              ...(overrides.clips_highlights ? { prompt_override: overrides.clips_highlights } : {}),
            }, token);
            setResults((prev) => ({ ...prev, clips: data.clips || data }));
            break;
          case "deep_dives":
            data = await fetchWithAuth("/api/v2/admin/seed-page/deep-dives", {
              podcast_id: podcastId, zeitgeist_context: zeitgeistContext, item_count: 5,
              ...(overrides.deep_dives ? { prompt_override: overrides.deep_dives } : {}),
            }, token);
            setResults((prev) => ({ ...prev, deep_dives: data.links || data }));
            break;
        }
        const tokenUsage = data?.token_usage || null;
        updateTask(taskId, { status: "done", elapsedMs: Date.now() - startTime, tokenUsage });
      } catch (err) {
        const raw = err instanceof Error ? err.message : "Unknown error";
        updateTask(taskId, { status: "error", error: simplifyErrorMessage(raw), elapsedMs: Date.now() - startTime });
      }
    },
    [accessToken, podcastId, selectedEpisodeGuid, transcript, results.zeitgeist_context, editedPrompts, updateTask]
  );

  const allTasksDone = tasks.every((t) => t.status === "done" || t.status === "skipped" || t.status === "error");

  const reset = useCallback(() => {
    setStep(1);
    setPrompts(null);
    setPromptsLoading(false);
    setEditedPrompts({});
    setTasks(INITIAL_TASKS.map((t) => ({ ...t, status: "idle" as TaskStatus })));
    setResults({});
    setSelectedEpisodeGuid("");
    setTranscript("");
    setSelectedTasks(new Set(INITIAL_TASKS.map((t) => t.id)));
    setZeitgeistEnabled(true);
    setCategorySections(new Set(ALL_CATEGORY_SECTIONS));
    timersRef.current.clear();
  }, []);

  return {
    step,
    setStep,
    prompts,
    promptsLoading,
    editedPrompts,
    setEditedPrompts,
    loadPrompts,
    savePrompt,
    tasks,
    results,
    setResults,
    selectedEpisodeGuid,
    setSelectedEpisodeGuid,
    transcript,
    setTranscript,
    selectedTasks,
    toggleTask,
    zeitgeistEnabled,
    setZeitgeistEnabled,
    categorySections,
    setCategorySections,
    runSeeding,
    runSeedingWithoutEpisode,
    retryTask,
    allTasksDone,
    reset,
  };
}

export interface SeedPageSuccessData {
  config: PodcastPageConfig;
  categories?: string[];
  description?: string;
  social_links?: SocialLink[];
}

interface SeedPageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  podcastName: string;
  feedUrl?: string | null;
  currentPageConfig: PodcastPageConfig | null;
  onSuccess: (data: SeedPageSuccessData) => void;
  podcastCategories?: string[];
}

const STEPS = ["Configure", "Seeding", "Review"] as const;

const PROMPT_LABELS: Record<string, string> = {
  zeitgeist: "Zeitgeist Context",
  category_similar: "Categories & Similar Pods",
  episode_breakdown: "Episode Breakdown",
  clips_highlights: "Community Clips",
  deep_dives: "Deep Dive Links",
};

// Informational only — shows admins what context the model receives automatically
const SECTION_CONTEXT_VARS: Record<string, string[]> = {
  zeitgeist: [],
  category_similar: ["podcast.name", "podcast.description", "podcast.categories", "zeitgeist_context", "candidates"],
  episode_breakdown: ["zeitgeist_context", "transcript (chunked)"],
  clips_highlights: ["podcast.name", "podcast.host", "zeitgeist_context"],
  deep_dives: ["podcast.name", "podcast.host", "zeitgeist_context"],
};

const SECTION_GUIDE: Record<string, string> = {
  zeitgeist: "Help the model how to understand the Zeitgeist. It'll use this knowledge as context when seeding other sections.",
  category_similar: "Cover three things: (1) how to pick categories, (2) how to write the podcast description, (3) how to select and describe similar podcasts. The JSON structure and candidate list are injected automatically.",
  episode_breakdown: "Define what makes a good insight and a good unanswered question. The model receives the full transcript and zeitgeist automatically. Tag vocabulary is injected by the system.",
  clips_highlights: "Describe what types of clips and posts to find and what quality bar to apply. The podcast name, host, and trends are injected automatically.",
  deep_dives: "Describe what types of resources to prioritise and what quality bar to apply. The podcast name, host, and trends are injected automatically.",
};

const TASK_STATUS_MESSAGES: Record<string, string[]> = {
  zeitgeist: ["Scanning trending topics...", "Analyzing cultural context...", "Gathering zeitgeist signals...", "Compiling trend briefing..."],
  category_similar: ["Classifying podcast genre...", "Finding similar shows...", "Ranking related podcasts...", "Finalizing recommendations..."],
  episode_breakdown: ["Reading transcript...", "Extracting key insights...", "Identifying questions...", "Summarizing takeaways..."],
  clips_highlights: ["Searching community clips...", "Scoring highlight moments...", "Curating best segments...", "Verifying clip URLs..."],
  deep_dives: ["Discovering related articles...", "Gathering reading material...", "Ranking by relevance...", "Validating resources..."],
};

function formatElapsed(ms?: number): string {
  if (!ms) return "";
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function StepperHeader({ currentStep, podcastName }: { currentStep: number; podcastName: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-md bg-gray-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
          <Sprout className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground leading-tight">Seed Page</p>
          <p className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">{podcastName}</p>
        </div>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        {STEPS.map((label, i) => {
          const num = i + 1;
          const isDone = num < currentStep;
          const isActive = num === currentStep;
          return (
            <React.Fragment key={num}>
              <div
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                  isDone ? "text-emerald-600 dark:text-emerald-400"
                    : isActive ? "text-foreground bg-gray-100 dark:bg-white/[0.06]" : "text-muted-foreground/40"
                }`}
              >
                {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : <span>{num}</span>}
                <span className="hidden sm:inline">{label}</span>
              </div>
              {i < STEPS.length - 1 && <div className={`w-3 h-px ${isDone ? "bg-emerald-500/40" : "bg-border"}`} />}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

function TaskStatusIcon({ status }: { status: SeedTask["status"] }) {
  switch (status) {
    case "idle":
      return <div className="w-6 h-6 rounded-full border-2 border-muted-foreground/20 shrink-0" />;
    case "running":
      return <div className="w-6 h-6 rounded-full border-2 border-foreground/40 border-t-transparent animate-spin shrink-0" />;
    case "done":
      return (
        <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
          <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />
        </div>
      );
    case "skipped":
      return (
        <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center shrink-0">
          <Minus className="w-3.5 h-3.5 text-muted-foreground" strokeWidth={2.5} />
        </div>
      );
    case "error":
      return (
        <div className="w-6 h-6 rounded-full bg-destructive flex items-center justify-center shrink-0">
          <span className="text-white text-xs font-bold">!</span>
        </div>
      );
  }
}

function StatusText({ taskId, status, elapsedMs }: { taskId: string; status: SeedTask["status"]; elapsedMs?: number }) {
  const messages = TASK_STATUS_MESSAGES[taskId] || ["Processing..."];
  const maxIndex = messages.length - 1;
  const [index, setIndex] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval>>(undefined);

  // Each run starts from the first message.
  const [syncedFor, setSyncedFor] = useState({ status, maxIndex });
  if (syncedFor.status !== status || syncedFor.maxIndex !== maxIndex) {
    setSyncedFor({ status, maxIndex });
    if (status === "running") setIndex(0);
  }

  useEffect(() => {
    if (status !== "running") return;
    intervalRef.current = setInterval(() => {
      setIndex((prev) => (prev >= maxIndex ? prev : prev + 1));
    }, 2500);
    return () => clearInterval(intervalRef.current);
  }, [status, maxIndex]);

  const message = messages[index];

  if (status === "running") {
    return (
      <span className="text-sm text-muted-foreground seed-skeleton-text block w-[11rem] min-w-[11rem] max-w-[11rem] truncate text-right">
        {message}
      </span>
    );
  }
  if (status === "done" && elapsedMs !== undefined && elapsedMs > 0) {
    return <span className="text-sm text-muted-foreground tabular-nums">{formatElapsed(elapsedMs)}</span>;
  }
  if (status === "skipped") return <span className="text-sm text-muted-foreground/60">Skipped</span>;
  return null;
}

function ErrorActions({ error, taskId, onRetry }: { error?: string; taskId: string; onRetry: (id: string) => void }) {
  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!error) return;
    try {
      await navigator.clipboard.writeText(error);
      toast({ title: "Copied to clipboard" });
    } catch { /* fallback */ }
  };

  return (
    <div className="flex items-center gap-1">
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button className="p-1 rounded hover:bg-destructive/10 transition-colors">
              <AlertCircle className="w-4 h-4 text-destructive" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="left" align="end" sideOffset={8} collisionPadding={16} className="max-w-xs bg-red-950 text-red-200 border-red-900">
            <div className="flex items-start gap-2">
              <p className="text-sm leading-relaxed flex-1 break-words">{error}</p>
              <button onClick={handleCopy} className="shrink-0 p-1 rounded hover:bg-white/10 transition-colors" title="Copy">
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <button onClick={() => onRetry(taskId)} className="p-1 rounded hover:bg-accent transition-colors" title="Retry">
        <RotateCcw className="w-4 h-4 text-muted-foreground" />
      </button>
    </div>
  );
}

function AutoTextarea({ value, onChange, className = "", placeholder }: { value: string; onChange: (value: string) => void; className?: string; placeholder?: string }) {
  return <Textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoResize className={className} />;
}

function CategoryAdder({ onAdd }: { onAdd: (cat: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");

  const handleAdd = () => {
    const trimmed = value.trim();
    if (trimmed) {
      onAdd(trimmed);
      setValue("");
    }
    setAdding(false);
  };

  if (adding) {
    return (
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); handleAdd(); }
          if (e.key === "Escape") { setAdding(false); setValue(""); }
        }}
        onBlur={handleAdd}
        placeholder="Type & enter"
        autoFocus
        className="h-8 w-32"
      />
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={() => setAdding(true)} className="h-7 gap-1">
      <Plus className="w-3.5 h-3.5" /> Add
    </Button>
  );
}

function ReviewCard({
  icon: Icon,
  title,
  count,
  disabled,
  defaultOpen = true,
  children,
}: {
  icon: React.ElementType;
  title: string;
  count: number;
  disabled?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(disabled ? false : defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={disabled ? undefined : setOpen}>
      <div className={`rounded-lg border ${disabled ? "opacity-50" : ""}`}>
        <CollapsibleTrigger
          disabled={disabled}
          className={`flex w-full items-center gap-3 px-4 py-3 text-left ${disabled ? "cursor-not-allowed" : "hover:bg-accent/50 transition-colors"}`}
        >
          <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
          <span className="text-sm font-medium flex-1">{title}</span>
          {count > 0 && <Badge variant="secondary" className="text-xs tabular-nums">{count}</Badge>}
          {!disabled && <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Separator />
          <div className="px-4 py-3">{children}</div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

const TASK_DESCRIPTIONS: Record<string, string> = {
  zeitgeist: "Scans trending topics for cultural context (always runs)",
  category_similar: "Classifies genres and finds similar podcasts",
  episode_breakdown: "Extracts insights and questions from the transcript",
  clips_highlights: "Discovers community clips and highlight moments",
  deep_dives: "Finds related articles and reading material",
};

const CATEGORY_SUB_TASK_LABELS: Record<string, string> = {
  categories: "Categories",
  description: "Description",
  similar_pods: "Similar Pods",
  social_links: "Social Links",
};

function SeedStep1Config({
  episodes,
  selectedEpisodeGuid,
  onSelectEpisode,
  transcript,
  onTranscriptChange,
  prompts,
  promptsLoading,
  onLoadPrompts,
  onSavePrompt,
  editedPrompts,
  onEditedPromptsChange,
  selectedTasks,
  onToggleTask,
  zeitgeistEnabled,
  onZeitgeistToggle,
  categorySections,
  onCategorySectionToggle,
  postAsDlogos,
  onPostAsDlogosChange,
}: {
  episodes: RssEpisode[];
  selectedEpisodeGuid: string;
  onSelectEpisode: (guid: string) => void;
  transcript: string;
  onTranscriptChange: (text: string) => void;
  prompts: SeedPrompts | null;
  promptsLoading: boolean;
  onLoadPrompts: () => void;
  onSavePrompt: (id: string, prompt: string) => void;
  editedPrompts: Record<string, string>;
  onEditedPromptsChange: (id: string, value: string) => void;
  selectedTasks: Set<string>;
  onToggleTask: (taskId: string) => void;
  zeitgeistEnabled: boolean;
  onZeitgeistToggle: () => void;
  categorySections: Set<string>;
  onCategorySectionToggle: (section: string) => void;
  postAsDlogos: boolean;
  onPostAsDlogosChange: (value: boolean) => void;
}) {
  const [expandedPrompt, setExpandedPrompt] = useState<string | null>(null);
  const [savingPromptId, setSavingPromptId] = useState<string | null>(null);
  const [episodeOpen, setEpisodeOpen] = useState(false);
  const [episodeSearch, setEpisodeSearch] = useState("");

  // Load prompts when a task prompt is first expanded
  useEffect(() => {
    if (expandedPrompt && !prompts && !promptsLoading) onLoadPrompts();
  }, [expandedPrompt, prompts, promptsLoading, onLoadPrompts]);

  // The loaded prompts, with what was saved in this session on top.
  const [savedEdits, setSavedEdits] = useState<Record<string, string>>({});
  const savedBaseline: Record<string, string> = { ...(prompts ?? {}), ...savedEdits };

  const handleSavePrompt = async (id: string) => {
    setSavingPromptId(id);
    await onSavePrompt(id, editedPrompts[id] || "");
    setSavedEdits((prev) => ({ ...prev, [id]: editedPrompts[id] || "" }));
    setSavingPromptId(null);
  };

  const selectedEpisode = episodes.find((ep) => ep.guid === selectedEpisodeGuid);
  const filteredEpisodes = useMemo(() => {
    if (!episodeSearch.trim()) return episodes;
    const q = episodeSearch.toLowerCase();
    return episodes.filter((ep) => ep.title.toLowerCase().includes(q));
  }, [episodes, episodeSearch]);

  const taskIds = Object.keys(PROMPT_LABELS);

  const episodeBreakdownSelected = selectedTasks.has("episode_breakdown");

  return (
    <div className="space-y-5 overflow-hidden min-w-0">
      <PostAsDlogosToggle
        value={postAsDlogos}
        onChange={onPostAsDlogosChange}
        label="Post authored sections as @dlogosxyz"
      />
      {/* Task selection list with per-task prompt editors */}
      <div className="space-y-1">
        <Label className="mb-2 block">Seeding Tasks</Label>
        <div className="rounded-lg border divide-y">
          {taskIds.map((id) => {
            const label = PROMPT_LABELS[id];
            const description = TASK_DESCRIPTIONS[id];
            const isZeitgeist = id === "zeitgeist";
            const isSelected = selectedTasks.has(id);
            const isExpanded = expandedPrompt === id;
            const contextVars = SECTION_CONTEXT_VARS[id] || [];
            const guide = SECTION_GUIDE[id];
            const isEpisodeBreakdown = id === "episode_breakdown";

            return (
              <div key={id}>
                <div className={`flex items-center gap-3 px-4 py-3 ${isZeitgeist && !zeitgeistEnabled ? "opacity-60" : ""}`}>
                  {/* Checkbox or zeitgeist toggle */}
                  {isZeitgeist ? (
                    <button
                      type="button"
                      onClick={onZeitgeistToggle}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${zeitgeistEnabled ? "bg-emerald-500" : "bg-muted-foreground/30"}`}
                    >
                      <span className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${zeitgeistEnabled ? "translate-x-4" : "translate-x-0.5"}`} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleTask(id)}
                      className={`w-4 h-4 rounded border shrink-0 flex items-center justify-center transition-colors ${
                        isSelected
                          ? "border-foreground bg-foreground"
                          : "border-muted-foreground/30 hover:border-muted-foreground/60"
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 text-background" strokeWidth={3} />}
                    </button>
                  )}

                  {/* Label + description */}
                  <div className="flex-1 min-w-0">
                    <span className={`text-sm font-medium ${!isSelected && !isZeitgeist ? "text-muted-foreground" : ""}`}>
                      {label}
                    </span>
                    {description && (
                      <p className="text-xs text-muted-foreground/70 mt-0.5">
                        {isZeitgeist && !zeitgeistEnabled ? "Zeitgeist disabled — faster seeding" : description}
                      </p>
                    )}
                  </div>

                  {/* Edit Prompt button — hidden for zeitgeist when disabled */}
                  {!(isZeitgeist && !zeitgeistEnabled) && (
                    <button
                      type="button"
                      onClick={() => setExpandedPrompt(isExpanded ? null : id)}
                      className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border transition-colors shrink-0 ${
                        isExpanded
                          ? "border-foreground/20 bg-accent text-foreground"
                          : "border-border text-muted-foreground hover:text-foreground hover:border-foreground/30"
                      }`}
                    >
                      <Pencil className="w-3 h-3" />
                      Edit Prompt
                    </button>
                  )}
                </div>

                {/* Expanded prompt editor — for episode_breakdown it sits above the episode inputs */}
                {isExpanded && (
                  <div className="px-4 pb-4 space-y-2 bg-muted/30 border-t border-border/30">
                    {guide && (
                      <p className="text-xs text-muted-foreground/80 leading-relaxed pt-1">{guide}</p>
                    )}
                    {contextVars.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {contextVars.map((v) => (
                          <span key={v} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono bg-muted text-muted-foreground border border-border/60">{v}</span>
                        ))}
                      </div>
                    )}
                    {promptsLoading ? (
                      <div className="flex items-center justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
                    ) : (
                      <>
                        <Textarea
                          value={editedPrompts[id] || ""}
                          onChange={(e) => onEditedPromptsChange(id, e.target.value)}
                          className="font-mono text-sm"
                          hideScrollbar
                          autoResize
                        />
                        <div className="flex justify-end">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSavePrompt(id)}
                            disabled={savingPromptId === id || editedPrompts[id] === savedBaseline[id]}
                          >
                            {savingPromptId === id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            <span className="ml-1">Save</span>
                          </Button>
                        </div>
                      </>
                    )}
                    {/* Separator before episode inputs when this is episode_breakdown */}
                    {isEpisodeBreakdown && isSelected && <Separator />}
                  </div>
                )}

                {/* Category sub-task checkboxes — shown inline when category_similar is checked */}
                {id === "category_similar" && isSelected && (
                  <div className="px-4 pb-3 bg-muted/20 border-t border-border/30">
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2.5">
                      {ALL_CATEGORY_SECTIONS.map((section) => {
                        const sectionSelected = categorySections.has(section);
                        return (
                          <button
                            key={section}
                            type="button"
                            onClick={() => onCategorySectionToggle(section)}
                            className="flex items-center gap-1.5"
                          >
                            <div className={`w-3.5 h-3.5 rounded border shrink-0 flex items-center justify-center transition-colors ${
                              sectionSelected ? "border-foreground bg-foreground" : "border-muted-foreground/30"
                            }`}>
                              {sectionSelected && <Check className="w-2.5 h-2.5 text-background" strokeWidth={3} />}
                            </div>
                            <span className={`text-xs ${sectionSelected ? "text-foreground" : "text-muted-foreground"}`}>
                              {CATEGORY_SUB_TASK_LABELS[section]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Episode selector + transcript — shown inline when episode_breakdown is checked */}
                {isEpisodeBreakdown && isSelected && (
                  <div className={`px-4 pb-4 space-y-4 bg-muted/20 ${!isExpanded ? "border-t border-border/30" : ""}`}>
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-y-2 min-w-0 w-full pt-3">
                      <Label>Featured Episode</Label>
                      <div className="min-w-0 overflow-hidden [contain:inline-size]">
                        <Popover open={episodeOpen} onOpenChange={setEpisodeOpen}>
                          <PopoverTrigger asChild>
                            <Button variant="outline" role="combobox" aria-expanded={episodeOpen} className="flex w-full min-w-0 max-w-full justify-between font-normal h-10 overflow-hidden text-left">
                              <span className="flex-1 min-w-0 truncate">{selectedEpisode ? selectedEpisode.title : "Select an episode..."}</span>
                              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-[var(--radix-popover-trigger-width)] max-w-[min(var(--radix-popover-trigger-width),42rem)] p-0" align="start">
                            <div className="flex items-center border-b px-3 py-2">
                              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                              <input
                                value={episodeSearch}
                                onChange={(e) => setEpisodeSearch(e.target.value)}
                                placeholder="Search episodes..."
                                className="flex h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                              />
                            </div>
                            <ScrollArea className="h-[280px]">
                              {filteredEpisodes.length === 0 ? (
                                <p className="py-6 text-center text-sm text-muted-foreground">No episodes found.</p>
                              ) : (
                                <div className="p-1 grid grid-cols-[minmax(0,1fr)] gap-0 min-w-0 [contain:inline-size]">
                                  {filteredEpisodes.map((ep) => (
                                    <button
                                      key={ep.guid}
                                      onClick={() => { onSelectEpisode(ep.guid); setEpisodeOpen(false); setEpisodeSearch(""); }}
                                      className="relative flex w-full min-w-0 max-w-full items-center rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground cursor-pointer overflow-hidden"
                                    >
                                      {ep.guid === selectedEpisodeGuid && <Check className="mr-2 h-4 w-4 shrink-0 text-emerald-500" />}
                                      <span className={`flex-1 min-w-0 truncate text-left ${ep.guid !== selectedEpisodeGuid ? "ml-6" : ""}`}>{ep.title}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </ScrollArea>
                          </PopoverContent>
                        </Popover>
                      </div>
                      <p className="text-xs text-muted-foreground">Pick an episode to generate spotlight insights from its transcript.</p>
                    </div>

                    <div className="space-y-2">
                      <Label>Episode Transcript</Label>
                      <Textarea value={transcript} onChange={(e) => onTranscriptChange(e.target.value)} placeholder="Paste the episode transcript here..." rows={4} className="font-mono text-sm resize-y" hideScrollbar />
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {transcript.length.toLocaleString()} characters
                        {transcript.length > 0 && transcript.length < 100 && <span className="text-amber-500"> (minimum 100)</span>}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SeedStep1Footer({ onCancel, onStart }: { onCancel: () => void; onStart: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      <div className="flex items-center gap-2">
        <Button onClick={onStart}>Seed All</Button>
      </div>
    </div>
  );
}

function SeedStep2Progress({ tasks, allDone, onRetry }: { tasks: SeedTask[]; allDone: boolean; onRetry: (taskId: string) => void }) {
  return (
    <div className="space-y-5">
      <style jsx global>{`
        @keyframes seed-skeleton-shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        .seed-skeleton-text {
          background: linear-gradient(90deg, currentColor 0%, currentColor 30%, rgba(255, 255, 255, 0.5) 45%, rgba(255, 255, 255, 0.8) 50%, rgba(255, 255, 255, 0.5) 55%, currentColor 70%, currentColor 100%);
          background-size: 300% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: seed-skeleton-shimmer 4.5s linear infinite;
        }
      `}</style>
      <div className="space-y-1">
        {tasks.map((task) => (
          <div key={task.id} className={`flex items-center gap-3 px-3 py-3 rounded-lg transition-colors ${task.status === "running" ? "bg-accent/50" : ""}`}>
            <TaskStatusIcon status={task.status} />
            <span className={`text-sm font-medium shrink-0 ${task.status === "idle" ? "text-muted-foreground/40" : task.status === "error" ? "text-destructive" : task.status === "skipped" ? "text-muted-foreground/70" : "text-foreground"}`}>
              {task.label}
            </span>
            <div className="flex-1 flex items-center justify-end gap-3 min-w-0">
              <span className="text-right flex justify-end min-w-[11rem]">
                <StatusText taskId={task.id} status={task.status} elapsedMs={task.elapsedMs} />
              </span>
              {task.status === "done" && task.tokenUsage && (
                <TooltipProvider delayDuration={0}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground/60 tabular-nums shrink-0">
                        <Coins className="w-3 h-3" />{formatTokens(task.tokenUsage.total_tokens)}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="left" align="end" sideOffset={8} collisionPadding={16} className="text-xs">
                      <p>Prompt: {formatTokens(task.tokenUsage.prompt_tokens)}</p>
                      <p>Completion: {formatTokens(task.tokenUsage.completion_tokens)}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {task.status === "error" && <ErrorActions error={task.error} taskId={task.id} onRetry={onRetry} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SeedStep2Footer({ tasks, allDone, onSeedInBackground, onNext }: { tasks: SeedTask[]; allDone: boolean; onSeedInBackground: () => void; onNext: () => void }) {
  const isRunning = tasks.some((t) => t.status === "running");
  const hasError = tasks.some((t) => t.status === "error");
  const successCount = tasks.filter((t) => t.status === "done").length;
  const totalTokens = tasks.reduce((sum, t) => sum + (t.tokenUsage?.total_tokens || 0), 0);

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-4">
        {isRunning && !hasError && (
          <Button variant="ghost" onClick={onSeedInBackground}>Seed in Background</Button>
        )}
        <span className="text-sm text-muted-foreground">{successCount}/{tasks.length} completed</span>
        {totalTokens > 0 && (
          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <Coins className="w-3.5 h-3.5" />{formatTokens(totalTokens)} tokens
          </span>
        )}
      </div>
      <Button onClick={onNext} disabled={!allDone}>Review Results</Button>
    </div>
  );
}

function SeedStep3Review({ results, onResultsChange }: { results: SeedResults; onResultsChange: (results: SeedResults) => void }) {
  const update = (partial: Partial<SeedResults>) => onResultsChange({ ...results, ...partial });
  const [editingCard, setEditingCard] = useState<string | null>(null);
  const isEditing = useCallback((key: string) => editingCard === key, [editingCard]);
  const setEditing = useCallback((key: string | null) => setEditingCard(key), []);
  const handleDone = useCallback((e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setEditingCard(null); }, []);
  const handleDoneMouseDown = useCallback((e: React.MouseEvent) => { e.stopPropagation(); }, []);
  const handleRemoveAndClose = useCallback((removeFn: () => void) => { setEditingCard(null); removeFn(); }, []);

  const cardClassName = "rounded-xl border border-border/80 bg-muted/30 shadow-sm overflow-hidden transition-shadow hover:shadow-md";
  const catCount = results.categories?.length || 0;
  const simCount = results.similar_pods?.length || 0;
  const socialCount = results.social_links?.length || 0;
  const insightCount = (results.spotlight_data?.insights?.length || 0) + (results.spotlight_data?.unansweredQuestions?.length || 0);
  const clipCount = results.clips?.length || 0;
  const linkCount = results.deep_dives?.length || 0;

  return (
    <div className="space-y-3">
      <ReviewCard icon={Tag} title="Categories & Description" count={catCount} disabled={catCount === 0 && !results.description}>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Categories</Label>
            <div className="flex flex-wrap items-center gap-2">
              {(results.categories || []).map((cat, i) => (
                <Badge key={i} variant="secondary" className="gap-1 pr-1">
                  {cat}
                  <button onClick={() => update({ categories: results.categories?.filter((_, j) => j !== i) })} className="ml-1 rounded-full hover:bg-foreground/10 p-0.5 transition-colors">
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
              <CategoryAdder onAdd={(cat) => update({ categories: [...(results.categories || []), cat] })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <AutoTextarea value={results.description || ""} onChange={(v) => update({ description: v })} placeholder="Podcast description..." />
          </div>
        </div>
      </ReviewCard>

      <ReviewCard icon={Users} title="Similar Pods" count={simCount} disabled={simCount === 0}>
        <div className="flex flex-col gap-3">
          {(results.similar_pods || []).map((pod, i) => {
            const cardKey = `sim-${pod.slug}`;
            const editing = isEditing(cardKey);
            return (
              <div key={cardKey} className={cardClassName}>
                {editing ? (
                  <div className="p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      {pod.image_url && <Image src={imageUrlOr(pod.image_url, "/images/podcast_banner.png")} alt="" width={48} height={48} className="h-12 w-12 rounded-lg object-cover shrink-0" />}
                      <div className="flex-1 space-y-2">
                        <Input value={pod.name} onChange={(e) => { const updated = [...(results.similar_pods || [])]; updated[i] = { ...pod, name: e.target.value }; update({ similar_pods: updated }); }} placeholder="Name" className="h-8" />
                        <Input value={pod.host} onChange={(e) => { const updated = [...(results.similar_pods || [])]; updated[i] = { ...pod, host: e.target.value }; update({ similar_pods: updated }); }} placeholder="Host" className="h-8" />
                      </div>
                    </div>
                    <AutoTextarea value={pod.description} onChange={(v) => { const updated = [...(results.similar_pods || [])]; updated[i] = { ...pod, description: v }; update({ similar_pods: updated }); }} placeholder="Description..." />
                    <div className="flex justify-end gap-1">
                      <Button type="button" variant="ghost" size="sm" onClick={handleDone} onMouseDown={handleDoneMouseDown}><Check className="w-4 h-4 mr-1" /> Done</Button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ similar_pods: results.similar_pods?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10" title="Remove">
                        <X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="group flex items-start gap-3 p-4">
                    {pod.image_url ? <Image src={imageUrlOr(pod.image_url, "/images/podcast_banner.png")} alt={pod.name} width={48} height={48} className="h-12 w-12 rounded-lg object-cover shrink-0" /> : <div className="h-12 w-12 rounded-lg bg-muted shrink-0 flex items-center justify-center"><Play className="w-5 h-5 text-muted-foreground/50" /></div>}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{pod.name}</p>
                      {pod.host && <p className="text-xs text-muted-foreground truncate">{pod.host}</p>}
                      {pod.description && <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{pod.description}</p>}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                        <a href={`/podcasts/${pod.slug}`} target="_blank" rel="noopener noreferrer" title="Open in new tab"><ExternalLink className="w-3.5 h-3.5" /></a>
                      </Button>
                      <button type="button" onClick={() => setEditing(cardKey)} className="p-1.5 rounded hover:bg-accent transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ similar_pods: results.similar_pods?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10 transition-colors" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ReviewCard>

      <ReviewCard icon={Globe} title="Social Links" count={socialCount} disabled={socialCount === 0}>
        <div className="flex flex-col gap-3">
          {(results.social_links || []).map((link, i) => {
            const cardKey = `social-${i}-${link.name}`;
            const editing = isEditing(cardKey);
            return (
              <div key={cardKey} className={cardClassName}>
                {editing ? (
                  <div className="p-4 space-y-3">
                    <Input value={link.name} onChange={(e) => { const updated = [...(results.social_links || [])]; updated[i] = { ...link, name: e.target.value }; update({ social_links: updated }); }} placeholder="Platform name" className="h-8" />
                    <div className="flex items-center gap-2">
                      <Input value={link.url} onChange={(e) => { const updated = [...(results.social_links || [])]; updated[i] = { ...link, url: e.target.value }; update({ social_links: updated }); }} placeholder="https://..." className="flex-1" />
                      {link.url && <Button variant="ghost" size="icon" className="shrink-0" asChild><a href={link.url} target="_blank" rel="noopener noreferrer" title="Open"><ExternalLink className="w-4 h-4" /></a></Button>}
                    </div>
                    <div className="flex justify-end gap-1">
                      <Button type="button" variant="ghost" size="sm" onClick={handleDone} onMouseDown={handleDoneMouseDown}><Check className="w-4 h-4 mr-1" /> Done</Button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ social_links: results.social_links?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                ) : (
                  <div className="group flex items-center gap-3 p-4">
                    <Globe className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{link.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{link.url}</p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      {link.url && <Button variant="ghost" size="icon" className="h-8 w-8" asChild><a href={link.url} target="_blank" rel="noopener noreferrer" title="Open"><ExternalLink className="w-3.5 h-3.5" /></a></Button>}
                      <button type="button" onClick={() => setEditing(cardKey)} className="p-1.5 rounded hover:bg-accent transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ social_links: results.social_links?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10 transition-colors" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ReviewCard>

      <ReviewCard icon={Lightbulb} title="Insights & Questions" count={insightCount} disabled={insightCount === 0}>
        <div className="space-y-4">
          {(results.spotlight_data?.insights?.length ?? 0) > 0 && (
            <div className="space-y-3">
              <Label>Key Takeaways</Label>
              {(results.spotlight_data?.insights || []).map((insight, i) => {
                const cardKey = `insight-${i}`;
                const editing = isEditing(cardKey);
                return (
                  <div key={`insight-${i}`} className={cardClassName}>
                    {editing ? (
                      <div className="p-4 space-y-3">
                        <AutoTextarea value={insight.text} onChange={(v) => { const insights = [...(results.spotlight_data?.insights || [])]; insights[i] = { ...insight, text: v }; update({ spotlight_data: { ...results.spotlight_data!, insights } }); }} />
                        <div className="space-y-2">
                          <Label className="text-xs text-muted-foreground">Tags</Label>
                          <div className="flex flex-wrap items-center gap-2">
                            {(insight.tags || []).map((tag, j) => (
                              <Badge key={j} variant="outline" className="text-xs gap-1 pr-1">
                                {tag}
                                <button type="button" onClick={() => { const insights = [...(results.spotlight_data?.insights || [])]; insights[i] = { ...insight, tags: insight.tags.filter((_, k) => k !== j) }; update({ spotlight_data: { ...results.spotlight_data!, insights } }); }} className="rounded-full hover:bg-foreground/10 p-0.5 transition-colors"><X className="w-3 h-3" /></button>
                              </Badge>
                            ))}
                            <CategoryAdder onAdd={(tag) => { const insights = [...(results.spotlight_data?.insights || [])]; insights[i] = { ...insight, tags: [...(insight.tags || []), tag] }; update({ spotlight_data: { ...results.spotlight_data!, insights } }); }} />
                          </div>
                        </div>
                        <div className="flex justify-end gap-1">
                          <Button type="button" variant="ghost" size="sm" onClick={handleDone} onMouseDown={handleDoneMouseDown}><Check className="w-4 h-4 mr-1" /> Done</Button>
                          <button type="button" onClick={() => handleRemoveAndClose(() => { const insights = results.spotlight_data?.insights?.filter((_, j) => j !== i) || []; update({ spotlight_data: { ...results.spotlight_data!, insights } }); })} className="p-1.5 rounded hover:bg-destructive/10" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex items-start gap-2 p-4">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm">{insight.text}</p>
                          {((insight.tags || []).length > 0) && <div className="flex gap-1.5 flex-wrap mt-2">{(insight.tags || []).map((tag, j) => <Badge key={j} variant="outline" className="text-xs">{tag}</Badge>)}</div>}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button type="button" onClick={() => setEditing(cardKey)} className="p-1.5 rounded hover:bg-accent transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
                          <button type="button" onClick={() => handleRemoveAndClose(() => { const insights = results.spotlight_data?.insights?.filter((_, j) => j !== i) || []; update({ spotlight_data: { ...results.spotlight_data!, insights } }); })} className="p-1.5 rounded hover:bg-destructive/10 transition-colors" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {(results.spotlight_data?.unansweredQuestions?.length ?? 0) > 0 && (
            <div className="space-y-3">
              <Label>Unanswered Questions</Label>
              {(results.spotlight_data?.unansweredQuestions || []).map((q, i) => {
                const cardKey = `question-${i}`;
                const editing = isEditing(cardKey);
                return (
                  <div key={cardKey} className={cardClassName}>
                    {editing ? (
                      <div className="p-4 space-y-3">
                        <AutoTextarea value={q.text} onChange={(v) => { const questions = [...(results.spotlight_data?.unansweredQuestions || [])]; questions[i] = { text: v }; update({ spotlight_data: { ...results.spotlight_data!, unansweredQuestions: questions } }); }} />
                        <div className="flex justify-end gap-1">
                          <Button type="button" variant="ghost" size="sm" onClick={handleDone} onMouseDown={handleDoneMouseDown}><Check className="w-4 h-4 mr-1" /> Done</Button>
                          <button type="button" onClick={() => handleRemoveAndClose(() => { const questions = results.spotlight_data?.unansweredQuestions?.filter((_, j) => j !== i) || []; update({ spotlight_data: { ...results.spotlight_data!, unansweredQuestions: questions } }); })} className="p-1.5 rounded hover:bg-destructive/10" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                        </div>
                      </div>
                    ) : (
                      <div className="group flex items-start gap-2 p-4">
                        <span className="text-sm text-amber-500 shrink-0 font-medium">?</span>
                        <p className="flex-1 text-sm">{q.text}</p>
                        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button type="button" onClick={() => setEditing(cardKey)} className="p-1.5 rounded hover:bg-accent transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
                          <button type="button" onClick={() => handleRemoveAndClose(() => { const questions = results.spotlight_data?.unansweredQuestions?.filter((_, j) => j !== i) || []; update({ spotlight_data: { ...results.spotlight_data!, unansweredQuestions: questions } }); })} className="p-1.5 rounded hover:bg-destructive/10 transition-colors" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ReviewCard>

      <ReviewCard icon={Play} title="Community Clips" count={clipCount} disabled={clipCount === 0}>
        <div className="flex flex-col gap-3">
          {(results.clips || []).map((clip, i) => {
            const cardKey = `clip-${i}-${clip.url || clip.title || ""}`;
            const editing = isEditing(cardKey);
            return (
              <div key={cardKey} className={cardClassName}>
                {editing ? (
                  <div className="p-4 space-y-3">
                    <Input value={clip.title} onChange={(e) => { const updated = [...(results.clips || [])]; updated[i] = { ...clip, title: e.target.value }; update({ clips: updated }); }} placeholder="Clip title" className="h-8" />
                    <AutoTextarea value={clip.description} onChange={(v) => { const updated = [...(results.clips || [])]; updated[i] = { ...clip, description: v }; update({ clips: updated }); }} placeholder="Description..." />
                    <div className="flex items-center gap-2">
                      <Input value={clip.url} onChange={(e) => { const updated = [...(results.clips || [])]; updated[i] = { ...clip, url: e.target.value }; update({ clips: updated }); }} placeholder="https://..." className="flex-1" />
                      {clip.url && <Button variant="ghost" size="icon" className="shrink-0" asChild><a href={clip.url} target="_blank" rel="noopener noreferrer" title="Open in new tab"><ExternalLink className="w-4 h-4" /></a></Button>}
                    </div>
                    {clip.platform && <p className="text-xs text-muted-foreground">{clip.platform}</p>}
                    <div className="flex justify-end gap-1">
                      <Button type="button" variant="ghost" size="sm" onClick={handleDone} onMouseDown={handleDoneMouseDown}><Check className="w-4 h-4 mr-1" /> Done</Button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ clips: results.clips?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                ) : (
                  <div className="group flex gap-3 p-4">
                    {imageUrlOr(clip.thumbnail, "") ? <Image src={imageUrlOr(clip.thumbnail, "")} alt={clip.title} width={80} height={56} className="h-14 w-20 rounded-lg object-cover shrink-0" /> : <div className="h-14 w-20 rounded-lg bg-muted shrink-0 flex items-center justify-center"><Play className="w-6 h-6 text-muted-foreground/50" /></div>}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{clip.title || "Untitled"}</p>
                      {clip.description && <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{clip.description}</p>}
                      {clip.platform && <p className="text-xs text-muted-foreground mt-0.5">{clip.platform}</p>}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      {clip.url && <Button variant="ghost" size="icon" className="h-8 w-8" asChild><a href={clip.url} target="_blank" rel="noopener noreferrer" title="Open in new tab"><ExternalLink className="w-3.5 h-3.5" /></a></Button>}
                      <button type="button" onClick={() => setEditing(cardKey)} className="p-1.5 rounded hover:bg-accent transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ clips: results.clips?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10 transition-colors" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ReviewCard>

      <ReviewCard icon={BookOpen} title="Deep Dive Links" count={linkCount} disabled={linkCount === 0}>
        <div className="flex flex-col gap-3">
          {(results.deep_dives || []).map((link, i) => {
            const cardKey = `deep-${i}-${link.url || ""}`;
            const editing = isEditing(cardKey);
            return (
              <div key={cardKey} className={cardClassName}>
                {editing ? (
                  <div className="p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Input value={link.url} onChange={(e) => { const updated = [...(results.deep_dives || [])]; updated[i] = { ...link, url: e.target.value }; update({ deep_dives: updated }); }} placeholder="https://..." className="flex-1" />
                      {link.url && <Button variant="ghost" size="icon" className="shrink-0" asChild><a href={link.url} target="_blank" rel="noopener noreferrer" title="Open in new tab"><ExternalLink className="w-4 h-4" /></a></Button>}
                    </div>
                    <AutoTextarea value={link.description} onChange={(v) => { const updated = [...(results.deep_dives || [])]; updated[i] = { ...link, description: v }; update({ deep_dives: updated }); }} placeholder="Description..." />
                    <div className="flex justify-end gap-1">
                      <Button type="button" variant="ghost" size="sm" onClick={handleDone} onMouseDown={handleDoneMouseDown}><Check className="w-4 h-4 mr-1" /> Done</Button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ deep_dives: results.deep_dives?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                ) : (
                  <div className="group flex gap-3 p-4">
                    <div className="h-10 w-10 rounded-lg bg-muted shrink-0 flex items-center justify-center"><BookOpen className="w-4 h-4 text-muted-foreground/50" /></div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-muted-foreground truncate">{link.url || "No URL"}</p>
                      {link.description && <p className="text-sm mt-0.5 line-clamp-2">{link.description}</p>}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      {link.url && <Button variant="ghost" size="icon" className="h-8 w-8" asChild><a href={link.url} target="_blank" rel="noopener noreferrer" title="Open in new tab"><ExternalLink className="w-3.5 h-3.5" /></a></Button>}
                      <button type="button" onClick={() => setEditing(cardKey)} className="p-1.5 rounded hover:bg-accent transition-colors" title="Edit"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
                      <button type="button" onClick={() => handleRemoveAndClose(() => update({ deep_dives: results.deep_dives?.filter((_, j) => j !== i) }))} className="p-1.5 rounded hover:bg-destructive/10 transition-colors" title="Remove"><X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" /></button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ReviewCard>
    </div>
  );
}

function SeedStep3Footer({ onCancel, onSave, saving, saveError, onClearError }: { onCancel: () => void; onSave: () => void; saving: boolean; saveError?: string | null; onClearError?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        {saveError && (
          <TooltipProvider delayDuration={0}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" className="shrink-0 p-1 rounded hover:bg-destructive/10 transition-colors" onClick={onClearError}>
                  <AlertCircle className="w-4 h-4 text-destructive" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="left" align="start" sideOffset={8} collisionPadding={16} className="max-w-sm bg-red-950 text-red-200 border-red-900">
                <p className="text-sm leading-relaxed break-words">{saveError}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button onClick={onSave} disabled={saving}>
          {saving ? <><Loader2 className="w-4 h-4 animate-spin mr-1.5" />Saving...</> : "Save All"}
        </Button>
      </div>
    </div>
  );
}

export function SeedPageModal({
  open,
  onOpenChange,
  podcastId,
  podcastName,
  feedUrl,
  currentPageConfig,
  onSuccess,
  podcastCategories,
}: SeedPageModalProps) {
  const { accessToken } = useAccessToken();
  const { mutate: swrMutate } = useSWRConfig();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [postAsDlogos, setPostAsDlogos] = useState(true);

  const { episodes } = useRssEpisodes({
    podcastId,
    feedUrl: feedUrl ?? undefined,
    limit: 50,
    enabled: !!feedUrl,
  });

  const {
    step,
    setStep,
    prompts,
    promptsLoading,
    editedPrompts,
    setEditedPrompts,
    loadPrompts,
    savePrompt,
    tasks,
    results,
    setResults,
    selectedEpisodeGuid,
    setSelectedEpisodeGuid,
    transcript,
    setTranscript,
    selectedTasks,
    toggleTask,
    zeitgeistEnabled,
    setZeitgeistEnabled,
    categorySections,
    setCategorySections,
    runSeeding,
    runSeedingWithoutEpisode,
    retryTask,
    allTasksDone,
    reset,
  } = useSeedPage(podcastId, accessToken, podcastCategories);

  useEffect(() => {
    if (open && step === 1 && !prompts && !promptsLoading && accessToken) loadPrompts();
  }, [open, step, prompts, promptsLoading, accessToken, loadPrompts]);

  // Closing clears this modal's own state while rendering the close; the flow's state (and its
  // timers ref) is reset after it.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setSaving(false);
      setSaveError(null);
      setMinimized(false);
    }
  }
  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const handleSave = useCallback(async () => {
    if (!accessToken) return;
    setSaving(true);
    setSaveError(null);

    try {
      const defaultHero = { show_stats: true, show_top_nominees: false, show_activity_feed: true };
      const defaultSections: PodcastPageConfig["sections"] = [
        { id: "guest_suggestions",    visible: true, order: 1 },
        { id: "topics_questions",     visible: true, order: 2 },
        { id: "community_highlights", visible: true, order: 3 },
        { id: "spotlight",            visible: true, order: 4 },
        { id: "latest_episodes",      visible: true, order: 5 },
        { id: "top_fans",             visible: true, order: 6 },
        { id: "dive_deeper",          visible: true, order: 7 },
      ];
      // Resolve the selected episode object so we can snapshot it alongside the guid
      const selectedEpisodeObj = selectedEpisodeGuid
        ? (episodes ?? []).find((ep) => ep.guid === selectedEpisodeGuid)
        : undefined;

      const newPageConfig: PodcastPageConfig = {
        hero: defaultHero,
        sections: defaultSections,
        ...currentPageConfig,
        page_variant: "v3",
        spotlight_data: results.spotlight_data,
        similar_pods: results.similar_pods,
        // Persist the chosen episode as the featured one so the spotlight section
        // can display it without relying on a limited RSS fetch
        ...(selectedEpisodeGuid && {
          featured_episode_guids: [selectedEpisodeGuid],
          featured_episode_snapshot:
            selectedEpisodeObj ?? currentPageConfig?.featured_episode_snapshot,
        }),
      };

      const patchBody: Record<string, any> = { page_config: newPageConfig };
      if (results.categories?.length) patchBody.categories = results.categories;
      if (results.description) {
        patchBody.description = results.description;
        // Also set hero_description so V3 hero displays the seeded description
        // (V3 shows hero_description ?? description, so hero_description takes priority)
        patchBody.hero_description = results.description;
      }
      if (results.social_links?.length) patchBody.social_links = results.social_links;

      const podcastRes = await fetch(`/api/v2/admin/podcasts?id=${podcastId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(patchBody),
      });

      if (!podcastRes.ok) {
        const data = await podcastRes.json();
        throw new Error(data.error || "Failed to update podcast");
      }

      if (results.clips?.length) {
        for (const clip of results.clips) {
          try {
            await fetch("/api/v2/embedded-media", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
              body: JSON.stringify({
                podcast_id: podcastId, asset_url: clip.url, description: clip.title || clip.description,
                asset_type: "media", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
                post_as_dlogos: postAsDlogos,
              }),
            });
          } catch (err) { console.error("Failed to create clip media:", err); }
        }
      }

      if (results.deep_dives?.length) {
        for (const link of results.deep_dives) {
          try {
            await fetch("/api/v2/embedded-media", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
              body: JSON.stringify({
                podcast_id: podcastId, asset_url: link.url, description: link.description,
                asset_type: "link", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
                post_as_dlogos: postAsDlogos,
              }),
            });
          } catch (err) { console.error("Failed to create deep dive link:", err); }
        }
      }

      // Invalidate embedded-media SWR caches so clips & deep dives appear immediately
      if (results.clips?.length || results.deep_dives?.length) {
        await swrMutate(
          (key: unknown) =>
            typeof key === "string" &&
            key.includes("/api/v2/embedded-media") &&
            key.includes(podcastId),
          undefined,
          { revalidate: true },
        );
      }

      toast({ title: "Page seeded successfully" });
      onSuccess({ config: newPageConfig, categories: results.categories, description: results.description, social_links: results.social_links });
      onOpenChange(false);
    } catch (error) {
      console.error("[SeedPageModal] Save error:", error);
      const raw = error instanceof Error ? error.message : "Unknown error";
      setSaveError(simplifyErrorMessage(raw));
    } finally {
      setSaving(false);
    }
  }, [accessToken, podcastId, results, currentPageConfig, selectedEpisodeGuid, episodes, onSuccess, onOpenChange]);

  const isRunning = step === 2 && tasks.some((t) => t.status === "running");
  const hasError = step === 2 && tasks.some((t) => t.status === "error") && !isRunning;

  return (
    <>
      <SeedModalShell
        open={open}
        minimized={minimized}
        onMinimize={() => setMinimized(true)}
        className="w-full max-w-2xl max-h-[85vh]"
      >
        <div className="px-5 pt-4 pb-3 border-b border-border/50 shrink-0">
          <StepperHeader currentStep={step} podcastName={podcastName} />
        </div>

        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden custom-scrollbar">
          <div className="px-5 py-4 min-w-0 w-full max-w-full">
            {step === 1 && (
              <SeedStep1Config
                episodes={episodes || []}
                selectedEpisodeGuid={selectedEpisodeGuid}
                onSelectEpisode={setSelectedEpisodeGuid}
                transcript={transcript}
                onTranscriptChange={setTranscript}
                prompts={prompts}
                promptsLoading={promptsLoading}
                onLoadPrompts={loadPrompts}
                onSavePrompt={savePrompt}
                editedPrompts={editedPrompts}
                onEditedPromptsChange={(id, value) => setEditedPrompts((prev) => ({ ...prev, [id]: value }))}
                selectedTasks={selectedTasks}
                onToggleTask={toggleTask}
                zeitgeistEnabled={zeitgeistEnabled}
                onZeitgeistToggle={() => setZeitgeistEnabled((v) => !v)}
                categorySections={categorySections}
                onCategorySectionToggle={(section) => setCategorySections((prev) => {
                  const next = new Set(prev);
                  if (next.has(section)) next.delete(section);
                  else next.add(section);
                  return next;
                })}
                postAsDlogos={postAsDlogos}
                onPostAsDlogosChange={setPostAsDlogos}
              />
            )}
            {step === 2 && (
              <SeedStep2Progress
                tasks={tasks}
                allDone={allTasksDone}
                onRetry={retryTask}
              />
            )}
            {step === 3 && (
              <SeedStep3Review
                results={results}
                onResultsChange={setResults}
              />
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-border/50 shrink-0">
          {step === 1 && (
            <SeedStep1Footer
              onCancel={() => onOpenChange(false)}
              onStart={runSeeding}
            />
          )}
          {step === 2 && (
            <SeedStep2Footer
              tasks={tasks}
              allDone={allTasksDone}
              onSeedInBackground={() => setMinimized(true)}
              onNext={() => setStep(3)}
            />
          )}
          {step === 3 && (
            <SeedStep3Footer
              onCancel={() => onOpenChange(false)}
              onSave={handleSave}
              saving={saving}
              saveError={saveError}
              onClearError={() => setSaveError(null)}
            />
          )}
        </div>
      </SeedModalShell>

      {open && minimized && (
        <SeedingFloatingButton
          title="Seed Page"
          subtitle={podcastName}
          isRunning={isRunning}
          hasError={hasError}
          onClick={() => setMinimized(false)}
        />
      )}
    </>
  );
}