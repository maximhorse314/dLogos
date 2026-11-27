import React, { useCallback, useState, useEffect, useMemo, useRef } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Coins,
  ChevronsUpDown,
  HelpCircle,
  Lightbulb,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { SeedModalShell, SeedingFloatingButton } from "@/components/admin/SeedModalShell";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAccessToken } from "@/hooks/useAccessToken";
import { useRssEpisodes } from "@/hooks/useRssEpisodes";
import { toast } from "@/components/ui/use-toast";
import { CATEGORIES_BY_DOMAIN } from "@/constants/categories";
import type { PodcastPageConfig, RssEpisode } from "@/interfaces/podcast";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type PickerStep = 1 | 2 | 3;
type PickerMode = "episode-only" | "insights-only" | "ai-seed";

interface Insight {
  text: string;
  tags: string[];
}

interface UnansweredQuestion {
  text: string;
}

// ---------------------------------------------------------------------------
// Shared sub-components (mirrors SeedPageModal style)
// ---------------------------------------------------------------------------

function AutoTextarea({
  value,
  onChange,
  placeholder,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <Textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoResize
      className={className}
    />
  );
}

function CategoryTagCombobox({
  selected,
  onAdd,
}: {
  selected: string[];
  onAdd: (label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const result: Record<string, Array<{ slug: string; label: string }>> = {};
    for (const [domain, cats] of Object.entries(CATEGORIES_BY_DOMAIN)) {
      const matches = q
        ? cats.filter((c) => c.label.toLowerCase().includes(q))
        : cats;
      if (matches.length > 0) result[domain] = matches;
    }
    return result;
  }, [search]);

  const handleSelect = (label: string) => {
    if (!selected.includes(label)) onAdd(label);
    setOpen(false);
    setSearch("");
  };

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSearch(""); }}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 gap-1">
          <Plus className="w-3.5 h-3.5" /> Add Tag
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        {/* Search */}
        <div className="flex items-center border-b px-3 py-2">
          <Search className="mr-2 h-3.5 w-3.5 shrink-0 opacity-50" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search categories..."
            className="flex h-7 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            autoFocus
          />
        </div>
        <ScrollArea className="h-64">
          {Object.keys(filtered).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No categories found.</p>
          ) : (
            <div className="p-1">
              {Object.entries(filtered).map(([domain, cats]) => (
                <div key={domain}>
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">
                    {domain}
                  </p>
                  {cats.map((cat) => {
                    const isSelected = selected.includes(cat.label);
                    return (
                      <button
                        key={cat.slug}
                        onClick={() => handleSelect(cat.label)}
                        disabled={isSelected}
                        className="relative flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <span className="w-4 mr-2 shrink-0">
                          {isSelected && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                        </span>
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

function ReviewCard({
  icon: Icon,
  title,
  count,
  defaultOpen = true,
  children,
  showPrompt,
  onTogglePrompt,
  prompt,
  onPromptChange,
}: {
  icon: React.ElementType;
  title: string;
  count: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
  showPrompt?: boolean;
  onTogglePrompt?: () => void;
  prompt?: string;
  onPromptChange?: (v: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="rounded-lg border">
        <div className="flex items-center gap-3 px-4 py-3">
          <CollapsibleTrigger className="flex flex-1 items-center gap-3 text-left hover:bg-accent/50 transition-colors rounded-sm">
            <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-sm font-medium flex-1">{title}</span>
            {count > 0 && <Badge variant="secondary" className="text-xs tabular-nums">{count}</Badge>}
            {!onTogglePrompt && (
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
            )}
          </CollapsibleTrigger>
          {onTogglePrompt && (
            <button
              type="button"
              onClick={onTogglePrompt}
              className={`flex items-center gap-1 text-xs transition-colors shrink-0 ${
                showPrompt ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Pencil className="w-3 h-3" />
              Edit Prompt
            </button>
          )}
        </div>
        <CollapsibleContent>
          {showPrompt && onPromptChange && (
            <div className="px-4 pt-1 pb-3 space-y-2 border-t">
              <div className="flex items-center justify-between pt-2">
                <Label className="text-xs font-medium text-muted-foreground">Prompt Override</Label>
                <button
                  type="button"
                  onClick={onTogglePrompt}
                  className="p-0.5 rounded hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <Textarea
                value={prompt || ""}
                onChange={(e) => onPromptChange(e.target.value)}
                placeholder="Custom prompt override..."
                className="font-mono text-xs"
                autoResize
              />
            </div>
          )}
          <Separator />
          <div className="px-4 py-3">{children}</div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

// ---------------------------------------------------------------------------
// Stepper header
// ---------------------------------------------------------------------------

const STEPS = ["Select", "Method", "Insights"] as const;

function StepperHeader({
  currentStep,
  episodeTitle,
}: {
  currentStep: PickerStep;
  episodeTitle?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <DialogTitle className="text-sm font-medium text-foreground leading-tight">
          Featured Episode
        </DialogTitle>
        {episodeTitle && currentStep === 2 && (
          <p className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">
            {episodeTitle}
          </p>
        )}
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        {STEPS.map((label, i) => {
          const num = (i + 1) as PickerStep;
          const isDone = num < currentStep;
          const isActive = num === currentStep;
          return (
            <React.Fragment key={num}>
              <div
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                  isDone
                    ? "text-emerald-600 dark:text-emerald-400"
                    : isActive
                    ? "text-foreground bg-gray-100 dark:bg-white/[0.06]"
                    : "text-muted-foreground/40"
                }`}
              >
                {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : <span>{num}</span>}
                <span className="hidden sm:inline">{label}</span>
              </div>
              {i < STEPS.length - 1 && (
                <div className={`w-3 h-px ${isDone ? "bg-emerald-500/40" : "bg-border"}`} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 1 — episode list
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Step 2 — insights & questions editor
// ---------------------------------------------------------------------------

const CARD_CLS =
  "rounded-xl border border-border/80 bg-muted/30 shadow-sm overflow-hidden transition-shadow hover:shadow-md";

function InsightsEditor({
  insights,
  onChange,
}: {
  insights: Insight[];
  onChange: (v: Insight[]) => void;
}) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [prompt, setPrompt] = useState("");

  const handleDone = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingIndex(null);
  }, []);

  const handleDoneMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
  }, []);

  const updateText = (i: number, text: string) =>
    onChange(insights.map((item, j) => (j === i ? { ...item, text } : item)));

  const addTag = (i: number, tag: string) =>
    onChange(insights.map((item, j) => (j === i ? { ...item, tags: [...(item.tags || []), tag] } : item)));

  const removeTag = (i: number, k: number) =>
    onChange(insights.map((item, j) => (j === i ? { ...item, tags: item.tags.filter((_, l) => l !== k) } : item)));

  const remove = (i: number) => {
    setEditingIndex(null);
    onChange(insights.filter((_, j) => j !== i));
  };

  return (
    <ReviewCard
      icon={Lightbulb}
      title="Key Insights"
      count={insights.length}
      showPrompt={showPrompt}
      onTogglePrompt={() => setShowPrompt((p) => !p)}
      prompt={prompt}
      onPromptChange={setPrompt}
    >
      <div className="space-y-3">
        {insights.map((insight, i) => (
          <div key={i} className={CARD_CLS}>
            {editingIndex === i ? (
              <div className="p-4 space-y-3">
                <AutoTextarea
                  value={insight.text}
                  onChange={(v) => updateText(i, v)}
                  placeholder="Insight text..."
                />
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Tags</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {(insight.tags || []).map((tag, k) => (
                      <Badge key={k} variant="outline" className="text-xs gap-1 pr-1">
                        {tag}
                        <button
                          type="button"
                          onClick={() => removeTag(i, k)}
                          className="rounded-full hover:bg-foreground/10 p-0.5 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </Badge>
                    ))}
                    <CategoryTagCombobox
                      selected={insight.tags || []}
                      onAdd={(tag) => addTag(i, tag)}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleDone}
                    onMouseDown={handleDoneMouseDown}
                  >
                    <Check className="w-4 h-4 mr-1" /> Done
                  </Button>
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="p-1.5 rounded hover:bg-destructive/10"
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="group flex items-start gap-2 p-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{insight.text || <span className="text-muted-foreground italic">Empty insight</span>}</p>
                  {(insight.tags?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {insight.tags.map((tag, k) => (
                        <Badge key={k} variant="outline" className="text-xs">{tag}</Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => setEditingIndex(i)}
                    className="p-1.5 rounded hover:bg-accent transition-colors"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="p-1.5 rounded hover:bg-destructive/10 transition-colors"
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const newIndex = insights.length;
            onChange([...insights, { text: "", tags: [] }]);
            setEditingIndex(newIndex);
          }}
          className="gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> Add Insight
        </Button>
      </div>
    </ReviewCard>
  );
}

function QuestionsEditor({
  questions,
  onChange,
}: {
  questions: UnansweredQuestion[];
  onChange: (v: UnansweredQuestion[]) => void;
}) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [prompt, setPrompt] = useState("");

  const handleDone = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingIndex(null);
  }, []);

  const handleDoneMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
  }, []);

  const updateText = (i: number, text: string) =>
    onChange(questions.map((item, j) => (j === i ? { text } : item)));

  const remove = (i: number) => {
    setEditingIndex(null);
    onChange(questions.filter((_, j) => j !== i));
  };

  return (
    <ReviewCard
      icon={HelpCircle}
      title="Unanswered Questions"
      count={questions.length}
      showPrompt={showPrompt}
      onTogglePrompt={() => setShowPrompt((p) => !p)}
      prompt={prompt}
      onPromptChange={setPrompt}
    >
      <div className="space-y-3">
        {questions.map((q, i) => (
          <div key={i} className={CARD_CLS}>
            {editingIndex === i ? (
              <div className="p-4 space-y-3">
                <AutoTextarea
                  value={q.text}
                  onChange={(v) => updateText(i, v)}
                  placeholder="Question text..."
                />
                <div className="flex justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleDone}
                    onMouseDown={handleDoneMouseDown}
                  >
                    <Check className="w-4 h-4 mr-1" /> Done
                  </Button>
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="p-1.5 rounded hover:bg-destructive/10"
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="group flex items-start gap-2 p-4">
                <span className="text-sm text-amber-500 shrink-0 font-medium">?</span>
                <p className="flex-1 text-sm">{q.text || <span className="text-muted-foreground italic">Empty question</span>}</p>
                <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => setEditingIndex(i)}
                    className="p-1.5 rounded hover:bg-accent transition-colors"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="p-1.5 rounded hover:bg-destructive/10 transition-colors"
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const newIndex = questions.length;
            onChange([...questions, { text: "" }]);
            setEditingIndex(newIndex);
          }}
          className="gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> Add Question
        </Button>
      </div>
    </ReviewCard>
  );
}

// ---------------------------------------------------------------------------
// Step 2 — choose method (manual vs AI)
// ---------------------------------------------------------------------------

function Step2MethodChoice({
  onManual,
  onAiSeed,
}: {
  onManual: () => void;
  onAiSeed: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-8 px-4">
      <p className="text-sm text-muted-foreground text-center">How would you like to add insights?</p>
      <div className="grid grid-cols-2 gap-3 w-full max-w-sm">
        <button
          onClick={onManual}
          className="flex flex-col items-center gap-2 p-4 rounded-lg border hover:bg-accent/50 transition-colors"
        >
          <Pencil className="w-5 h-5 text-muted-foreground" />
          <span className="text-sm font-medium">Enter Manually</span>
          <span className="text-xs text-muted-foreground text-center">Type insights and questions by hand</span>
        </button>
        <button
          onClick={onAiSeed}
          className="flex flex-col items-center gap-2 p-4 rounded-lg border border-amber-200 dark:border-amber-700/40 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
        >
          <Sparkles className="w-5 h-5 text-amber-500" />
          <span className="text-sm font-medium">Seed with AI</span>
          <span className="text-xs text-muted-foreground text-center">Generate from episode transcript</span>
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AI Seed panel (within step 3)
// ---------------------------------------------------------------------------

function AiSeedPanel({
  podcastId,
  episodeGuid,
  podcastCategories,
  onGenerated,
}: {
  podcastId: string;
  episodeGuid: string;
  podcastCategories?: string[];
  onGenerated: (insights: Insight[], questions: UnansweredQuestion[]) => void;
}) {
  const { accessToken } = useAccessToken();
  const [transcript, setTranscript] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tokenUsage, setTokenUsage] = useState<{ total_tokens: number } | null>(null);
  const startRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const handleGenerate = useCallback(async () => {
    if (!accessToken || transcript.length < 100) return;
    setLoading(true);
    setError(null);
    setElapsedMs(0);
    setTokenUsage(null);
    startRef.current = Date.now();
    timerRef.current = setInterval(() => setElapsedMs(Date.now() - startRef.current), 100);

    try {
      // Fetch zeitgeist first
      const zeitRes = await fetch("/api/v2/admin/seed-page/zeitgeist", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({}),
      });
      const zeitData = await zeitRes.json();
      const zeitgeistContext = zeitData?.data?.zeitgeist_context || "";

      const body: Record<string, any> = {
        podcast_id: podcastId,
        episode_guid: episodeGuid,
        transcript,
        zeitgeist_context: zeitgeistContext,
      };
      if (prompt) body.prompt_override = prompt;
      if (podcastCategories?.length) body.podcast_categories = podcastCategories;

      const res = await fetch("/api/v2/admin/seed-page/episode-breakdown", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      clearInterval(timerRef.current);
      setElapsedMs(Date.now() - startRef.current);

      if (!res.ok || !data.success) throw new Error(data.message || data.error || "Generation failed");

      setTokenUsage(data.data?.token_usage || null);
      onGenerated(
        data.data.insights || [],
        data.data.unansweredQuestions || []
      );
    } catch (err) {
      clearInterval(timerRef.current);
      setElapsedMs(Date.now() - startRef.current);
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [accessToken, podcastId, episodeGuid, transcript, prompt, podcastCategories, onGenerated]);

  useEffect(() => () => clearInterval(timerRef.current), []);

  const formatElapsed = (ms: number) => {
    const seconds = Math.round(ms / 1000);
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  };

  return (
    <div className="space-y-4 pb-2">
      {showPrompt && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-medium text-muted-foreground">Prompt Override</Label>
            <button
              type="button"
              onClick={() => setShowPrompt(false)}
              className="p-0.5 rounded hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              title="Close prompt"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Custom quality criteria (leave blank for defaults)..."
            className="font-mono text-xs"
            autoResize
          />
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium">Episode Transcript</Label>
          {!showPrompt && (
            <button
              type="button"
              onClick={() => setShowPrompt(true)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              title="Edit prompt"
            >
              <Pencil className="w-3 h-3" />
              Edit Prompt
            </button>
          )}
        </div>
        <Textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Paste the episode transcript here..."
          rows={6}
          className="font-mono text-sm resize-y"
        />
        <p className="text-xs text-muted-foreground tabular-nums">
          {transcript.length.toLocaleString()} characters
          {transcript.length > 0 && transcript.length < 100 && (
            <span className="text-amber-500"> (minimum 100)</span>
          )}
        </p>
      </div>

      {loading && (
        <div className="flex flex-col items-center gap-2 py-4">
          <div className="w-8 h-8 rounded-full border-2 border-foreground/40 border-t-transparent animate-spin" />
          <p className="text-sm text-muted-foreground">Generating insights...</p>
          {elapsedMs > 0 && <span className="text-xs text-muted-foreground tabular-nums">{formatElapsed(elapsedMs)}</span>}
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {!loading && tokenUsage && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Coins className="w-3 h-3" />
          <span>{tokenUsage.total_tokens.toLocaleString()} tokens</span>
          {elapsedMs > 0 && <span>in {formatElapsed(elapsedMs)}</span>}
        </div>
      )}

      <div className="flex justify-end">
        <Button
          onClick={handleGenerate}
          disabled={loading || transcript.length < 100}
          className="gap-1.5"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Generate
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AI Seed config panel (step 1 — episode + transcript + prompt, no generation)
// ---------------------------------------------------------------------------

function AiSeedConfigPanel({
  episodes,
  selectedGuids,
  onToggle,
  episodeOpen,
  onEpisodeOpenChange,
  episodeSearch,
  onEpisodeSearchChange,
  pagination,
  onLoadMoreEpisodes,
  episodesLoading,
  onRetryEpisodes,
  transcript,
  onTranscriptChange,
  showPrompt,
  onShowPromptChange,
  prompt,
  onPromptChange,
}: {
  episodes: RssEpisode[];
  selectedGuids: Set<string>;
  onToggle: (id: string) => void;
  episodeOpen: boolean;
  onEpisodeOpenChange: (open: boolean) => void;
  episodeSearch: string;
  onEpisodeSearchChange: (s: string) => void;
  pagination: any;
  onLoadMoreEpisodes: () => void;
  episodesLoading: boolean;
  onRetryEpisodes: () => void;
  transcript: string;
  onTranscriptChange: (v: string) => void;
  showPrompt: boolean;
  onShowPromptChange: (v: boolean) => void;
  prompt: string;
  onPromptChange: (v: string) => void;
}) {
  return (
    <div className="space-y-4 pb-2">
      {showPrompt && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-medium text-muted-foreground">Prompt Override</Label>
            <button
              type="button"
              onClick={() => onShowPromptChange(false)}
              className="p-0.5 rounded hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              title="Close prompt"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <Textarea
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder="Custom quality criteria (leave blank for defaults)..."
            className="font-mono text-xs"
            autoResize
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-sm font-medium">Select Episode</Label>
        <div className="min-w-0 overflow-hidden [contain:inline-size]">
        <Popover open={episodeOpen} onOpenChange={onEpisodeOpenChange}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={episodeOpen}
              className="flex w-full min-w-0 max-w-full justify-between font-normal h-10 overflow-hidden text-left"
            >
              <span className="flex-1 min-w-0 truncate">
                {selectedGuids.size > 0
                  ? episodes.find((ep) => selectedGuids.has(ep.guid))?.title || "Select an episode..."
                  : "Select an episode..."}
              </span>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[var(--radix-popover-trigger-width)] max-w-[min(var(--radix-popover-trigger-width),42rem)] p-0" align="start">
            <div className="flex items-center border-b px-3 py-2">
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <input
                value={episodeSearch}
                onChange={(e) => onEpisodeSearchChange(e.target.value)}
                placeholder="Search episodes..."
                className="flex h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <ScrollArea className="h-[280px]">
              {episodes.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No episodes found.</p>
              ) : (
                <div className="p-1 grid grid-cols-[minmax(0,1fr)] gap-0 min-w-0">
                  {episodes
                    .filter((ep) =>
                      episodeSearch.trim() === ""
                        ? true
                        : ep.title.toLowerCase().includes(episodeSearch.toLowerCase())
                    )
                    .map((ep) => {
                      const isSelected = selectedGuids.has(ep.guid);
                      return (
                        <button
                          key={ep.guid}
                          onClick={() => { onToggle(ep.guid); onEpisodeOpenChange(false); onEpisodeSearchChange(""); }}
                          className="relative flex w-full min-w-0 max-w-full items-center rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground cursor-pointer overflow-hidden"
                        >
                          {isSelected && <Check className="mr-2 h-4 w-4 shrink-0" />}
                          <span className="flex-1 min-w-0 truncate text-left">{ep.title}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </ScrollArea>
          </PopoverContent>
        </Popover>
        </div>
        <p className="text-xs text-muted-foreground mt-1.5">
          {episodesLoading && episodes.length === 0 ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Loading episodes...
            </span>
          ) : (
            <>
              Displaying {episodes.length} latest episodes
              {episodes.length === 0 && (
                <button type="button" onClick={onRetryEpisodes} className="ml-1 underline hover:no-underline transition-all">
                  · Extract from RSS
                </button>
              )}
              {pagination?.has_more && (
                <button type="button" onClick={onLoadMoreEpisodes} className="ml-1 underline hover:no-underline transition-all">
                  · Tap to load more
                </button>
              )}
            </>
          )}
        </p>
      </div>

      <Separator />

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium">Episode Transcript</Label>
          {!showPrompt && (
            <button
              type="button"
              onClick={() => onShowPromptChange(true)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <Pencil className="w-3 h-3" />
              Edit Prompt
            </button>
          )}
        </div>
        <Textarea
          value={transcript}
          onChange={(e) => onTranscriptChange(e.target.value)}
          placeholder="Paste the episode transcript here..."
          rows={6}
          className="font-mono text-sm resize-y"
        />
        <p className="text-xs text-muted-foreground tabular-nums">
          {transcript.length.toLocaleString()} characters
          {transcript.length > 0 && transcript.length < 100 && (
            <span className="text-amber-500"> (minimum 100)</span>
          )}
          {selectedGuids.size === 0 && (
            <span className="text-amber-500 ml-2">· select an episode first</span>
          )}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AI Seed modal stepper header
// ---------------------------------------------------------------------------

const AI_SEED_STEPS = ["Configure", "Seeding", "Review"] as const;

function AiSeedStepperHeader({ currentStep }: { currentStep: 1 | 2 | 3 }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-md bg-gray-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
        </div>
        <p className="text-sm font-medium text-foreground leading-tight">Seed Featured Episode</p>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        {AI_SEED_STEPS.map((label, i) => {
          const num = (i + 1) as 1 | 2 | 3;
          const isDone = num < currentStep;
          const isActive = num === currentStep;
          return (
            <React.Fragment key={num}>
              <div
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                  isDone
                    ? "text-emerald-600 dark:text-emerald-400"
                    : isActive
                    ? "text-foreground bg-gray-100 dark:bg-white/[0.06]"
                    : "text-muted-foreground/40"
                }`}
              >
                {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : <span>{num}</span>}
                <span className="hidden sm:inline">{label}</span>
              </div>
              {i < AI_SEED_STEPS.length - 1 && (
                <div className={`w-3 h-px ${isDone ? "bg-emerald-500/40" : "bg-border"}`} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface FeaturedEpisodesPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feedUrl?: string;
  currentFeaturedGuids: string[];
  podcastId: string;
  currentPageConfig: PodcastPageConfig | null;
  onSuccess: (updatedConfig: PodcastPageConfig) => void;
  /** When true, only one episode can be selected at a time */
  singleSelect?: boolean;
  /** Podcast categories for priority tagging in AI seed */
  podcastCategories?: string[];
  /**
   * Controls which mode the picker opens in:
   * - "episode-only": just pick an episode and save
   * - "insights-only": jump straight to insights/questions editor
   * - "ai-seed": combined episode-picker + transcript AI generation
   * - undefined (default): full 3-step flow
   */
  mode?: PickerMode;
  /** When provided, Cancel becomes "Seed in Background" */
  onSeedInBackground?: () => void;
  /** External minimized control for ai-seed mode (for stacking in parent's container) */
  minimized?: boolean;
  onMinimizedChange?: (m: boolean) => void;
}

export function FeaturedEpisodesPicker({
  open,
  onOpenChange,
  feedUrl,
  currentFeaturedGuids,
  podcastId,
  currentPageConfig,
  onSuccess,
  singleSelect = false,
  podcastCategories,
  mode,
  onSeedInBackground,
  minimized: minimizedProp,
  onMinimizedChange,
}: FeaturedEpisodesPickerProps) {
  const { accessToken } = useAccessToken();
  const [step, setStep] = useState<PickerStep>(1);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedGuids, setSelectedGuids] = useState<Set<string>>(new Set());
  const [insights, setInsights] = useState<Insight[]>([]);
  const [questions, setQuestions] = useState<UnansweredQuestion[]>([]);
  const [aiSeedMode, setAiSeedMode] = useState(false);
  // for "ai-seed" mode: true after generation completes, showing the review editor
  const [aiSeedReviewMode, setAiSeedReviewMode] = useState(false);

  // ai-seed SeedModalShell step flow
  const [aiStep, setAiStep] = useState<1 | 2 | 3>(1);
  const [internalAiMinimized, setInternalAiMinimized] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiElapsedMs, setAiElapsedMs] = useState(0);
  const [aiTokenUsage, setAiTokenUsage] = useState<{ total_tokens: number } | null>(null);
  const [aiTranscript, setAiTranscript] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiShowPrompt, setAiShowPrompt] = useState(false);
  const aiTimerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const aiStartRef = useRef(0);

  const aiMinimized = minimizedProp !== undefined ? minimizedProp : internalAiMinimized;
  const setAiMinimized = (v: boolean) => {
    setInternalAiMinimized(v);
    onMinimizedChange?.(v);
  };

  // Episode fetching state
  const [episodePage, setEpisodePage] = useState(1);
  const [allEpisodes, setAllEpisodes] = useState<RssEpisode[]>([]);
  const [episodeOpen, setEpisodeOpen] = useState(false);
  const [episodeSearch, setEpisodeSearch] = useState("");
  const EPISODE_LIMIT = 50;

  const { episodes: pageEpisodes, pagination, isLoading: episodesLoading, mutate: mutateEpisodes } = useRssEpisodes({
    podcastId,
    feedUrl,
    page: episodePage,
    limit: EPISODE_LIMIT,
    enabled: !!feedUrl,
  });

  // Accumulate episodes as pages load
  useEffect(() => {
    if (pageEpisodes && pageEpisodes.length > 0) {
      setAllEpisodes((prev) => {
        // Avoid duplicates
        const existing = new Set(prev.map((ep) => ep.guid));
        const newEpisodes = pageEpisodes.filter((ep) => !existing.has(ep.guid));
        return [...prev, ...newEpisodes];
      });
    }
  }, [pageEpisodes]);

  const handleLoadMoreEpisodes = () => {
    setEpisodePage((p) => p + 1);
  };

  const handleRetryEpisodes = () => {
    setAllEpisodes([]);
    setEpisodePage(1);
    mutateEpisodes();
  };

  const selectedEpisode = allEpisodes.find((ep) => Array.from(selectedGuids).includes(ep.guid));

  const filteredEpisodes = useMemo(() => {
    if (!episodeSearch.trim()) return allEpisodes;
    const q = episodeSearch.toLowerCase();
    return allEpisodes.filter((ep) => ep.title.toLowerCase().includes(q));
  }, [allEpisodes, episodeSearch]);

  useEffect(() => {
    if (open) {
      setStep(1);
      setSelectedGuids(new Set(currentFeaturedGuids));
      setInsights(currentPageConfig?.spotlight_data?.insights ?? []);
      setQuestions(currentPageConfig?.spotlight_data?.unansweredQuestions ?? []);
      setAiSeedMode(false);
      setAiSeedReviewMode(false);
      setEpisodePage(1);
      // ai-seed step flow reset
      setAiStep(1);
      setInternalAiMinimized(false);
      onMinimizedChange?.(false);
      setAiLoading(false);
      setAiError(null);
      setAiElapsedMs(0);
      setAiTokenUsage(null);
      setAiTranscript("");
      setAiPrompt("");
      setAiShowPrompt(false);
      clearInterval(aiTimerRef.current);
    }
  }, [open, currentFeaturedGuids, currentPageConfig]);

  useEffect(() => () => clearInterval(aiTimerRef.current), []);

  const toggleGuid = (guid: string) => {
    setSelectedGuids((prev) => {
      if (singleSelect) {
        return prev.has(guid) ? new Set() : new Set([guid]);
      }
      const next = new Set(prev);
      if (next.has(guid)) next.delete(guid);
      else next.add(guid);
      return next;
    });
  };

  const handleSave = async () => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }

    // "insights-only" mode preserves the current featured episode guids unchanged
    const guids = mode === "insights-only" ? currentFeaturedGuids : Array.from(selectedGuids);
    const filteredInsights = insights.filter((i) => i.text.trim());
    const filteredQuestions = questions.filter((q) => q.text.trim());

    // Snapshot the selected episode so the display doesn't depend on a limited RSS fetch
    const featuredEpisodeSnapshot =
      mode !== "insights-only" && guids.length > 0
        ? allEpisodes.find((ep) => ep.guid === guids[0])
        : currentPageConfig?.featured_episode_snapshot;

    const updatedConfig: PodcastPageConfig = {
      hero: { show_stats: true, show_top_nominees: false, show_activity_feed: true },
      sections: [],
      ...currentPageConfig,
      featured_episode_guids: guids.length > 0 ? guids : undefined,
      featured_episode_snapshot: featuredEpisodeSnapshot ?? undefined,
      spotlight_data:
        filteredInsights.length > 0 || filteredQuestions.length > 0
          ? { insights: filteredInsights, unansweredQuestions: filteredQuestions }
          : undefined,
    };

    setIsSaving(true);
    try {
      const res = await fetch(`/api/v2/admin/podcasts?id=${podcastId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ page_config: updatedConfig }),
      });
      if (res.ok) {
        toast({ title: "Featured episode updated" });
        onSuccess(updatedConfig);
        onOpenChange(false);
      } else {
        const data = await res.json();
        toast({ variant: "destructive", title: data.error || "Failed to update" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to update featured episode" });
    } finally {
      setIsSaving(false);
    }
  };

  // ---- ai-seed generation ----
  const runAiGeneration = useCallback(async () => {
    if (!accessToken) return;
    setAiStep(2);
    setAiLoading(true);
    setAiError(null);
    setAiElapsedMs(0);
    setAiTokenUsage(null);
    aiStartRef.current = Date.now();
    aiTimerRef.current = setInterval(() => setAiElapsedMs(Date.now() - aiStartRef.current), 100);
    const episodeGuid = Array.from(selectedGuids)[0] || "";
    try {
      const zeitRes = await fetch("/api/v2/admin/seed-page/zeitgeist", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({}),
      });
      const zeitData = await zeitRes.json();
      const zeitgeistContext = zeitData?.data?.zeitgeist_context || "";
      const body: Record<string, any> = {
        podcast_id: podcastId,
        episode_guid: episodeGuid,
        transcript: aiTranscript,
        zeitgeist_context: zeitgeistContext,
      };
      if (aiPrompt) body.prompt_override = aiPrompt;
      if (podcastCategories?.length) body.podcast_categories = podcastCategories;
      const res = await fetch("/api/v2/admin/seed-page/episode-breakdown", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      clearInterval(aiTimerRef.current);
      setAiElapsedMs(Date.now() - aiStartRef.current);
      if (!res.ok || !data.success) throw new Error(data.message || data.error || "Generation failed");
      setAiTokenUsage(data.data?.token_usage || null);
      setInsights(data.data.insights || []);
      setQuestions(data.data.unansweredQuestions || []);
      setAiStep(3);
    } catch (err) {
      clearInterval(aiTimerRef.current);
      setAiElapsedMs(Date.now() - aiStartRef.current);
      setAiError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setAiLoading(false);
    }
  }, [accessToken, podcastId, selectedGuids, aiTranscript, aiPrompt, podcastCategories]);

  // ---- Mode-aware dialog title ----
  const dialogTitle =
    mode === "episode-only" ? "Set Featured Episode" :
    mode === "insights-only" ? "Insights & Questions" :
    mode === "ai-seed" ? "Seed with AI" :
    "Featured Episode";

  // ---- Mode-aware body + footer ----

  if (mode === "episode-only") {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
          <div className="px-6 pt-4 pb-3 border-b shrink-0">
            <DialogTitle className="text-sm font-medium">{dialogTitle}</DialogTitle>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <div className="h-full flex flex-col px-6 py-4 min-w-0">
              <div className="min-w-0 overflow-hidden [contain:inline-size]">
              <Popover open={episodeOpen} onOpenChange={setEpisodeOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={episodeOpen}
                    className="flex w-full min-w-0 max-w-full justify-between font-normal h-10 overflow-hidden text-left"
                  >
                    <span className="flex-1 min-w-0 truncate">
                      {selectedEpisode ? selectedEpisode.title : "Select an episode..."}
                    </span>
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
                      <div className="p-1 grid grid-cols-[minmax(0,1fr)] gap-0 min-w-0">
                        {filteredEpisodes.map((ep) => {
                          const isSelected = selectedGuids.has(ep.guid);
                          return (
                            <button
                              key={ep.guid}
                              onClick={() => {
                                toggleGuid(ep.guid);
                                setEpisodeOpen(false);
                                setEpisodeSearch("");
                              }}
                              className="relative flex w-full min-w-0 max-w-full items-center rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground cursor-pointer overflow-hidden"
                            >
                              {isSelected && <Check className="mr-2 h-4 w-4 shrink-0" />}
                              <span className="flex-1 min-w-0 truncate text-left">
                                {ep.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </ScrollArea>
                </PopoverContent>
              </Popover>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                {episodesLoading && allEpisodes.length === 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Loading episodes...
                  </span>
                ) : (
                  <>
                    Displaying {allEpisodes.length} latest episodes
                    {allEpisodes.length === 0 && (
                      <button type="button" onClick={handleRetryEpisodes} className="ml-1 underline hover:no-underline transition-all">
                        · Extract from RSS
                      </button>
                    )}
                    {pagination?.has_more && (
                      <button
                        type="button"
                        onClick={handleLoadMoreEpisodes}
                        className="ml-1 underline hover:no-underline transition-all"
                      >
                        · Tap to load more
                      </button>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="px-6 py-3 border-t shrink-0 flex items-center justify-between">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isSaving || selectedGuids.size === 0}>
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (mode === "insights-only") {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
          <div className="px-6 pt-4 pb-3 border-b shrink-0">
            <DialogTitle className="text-sm font-medium">{dialogTitle}</DialogTitle>
          </div>
          <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden custom-scrollbar">
            <div className="px-6 py-4 space-y-3">
              <InsightsEditor insights={insights} onChange={setInsights} />
              <QuestionsEditor questions={questions} onChange={setQuestions} />
            </div>
          </div>
          <div className="px-6 py-3 border-t shrink-0 flex items-center justify-between">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (mode === "ai-seed") {
    const canGenerate = selectedGuids.size > 0 && aiTranscript.length >= 100;
    const isRunning = aiStep === 2 && aiLoading;
    const hasError = aiStep === 2 && !!aiError && !aiLoading;
    const fmtElapsed = (ms: number) => {
      const s = Math.round(ms / 1000);
      return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
    };
    return (
      <>
        <SeedModalShell
          open={open}
          minimized={aiMinimized}
          onMinimize={aiStep === 2 ? () => setAiMinimized(true) : () => onOpenChange(false)}
          className="w-full max-w-lg max-h-[85vh]"
        >
          {/* Header */}
          <div className="px-5 pt-4 pb-3 border-b border-border/50 shrink-0">
            <AiSeedStepperHeader currentStep={aiStep} />
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden custom-scrollbar">
            <div className="px-5 py-4 w-full min-w-0">
              {aiStep === 1 && (
                <AiSeedConfigPanel
                  episodes={allEpisodes}
                  selectedGuids={selectedGuids}
                  onToggle={toggleGuid}
                  episodeOpen={episodeOpen}
                  onEpisodeOpenChange={setEpisodeOpen}
                  episodeSearch={episodeSearch}
                  onEpisodeSearchChange={setEpisodeSearch}
                  pagination={pagination}
                  onLoadMoreEpisodes={handleLoadMoreEpisodes}
                  episodesLoading={episodesLoading}
                  onRetryEpisodes={handleRetryEpisodes}
                  transcript={aiTranscript}
                  onTranscriptChange={setAiTranscript}
                  showPrompt={aiShowPrompt}
                  onShowPromptChange={setAiShowPrompt}
                  prompt={aiPrompt}
                  onPromptChange={setAiPrompt}
                />
              )}
              {aiStep === 2 && (
                <div className="flex flex-col items-center justify-center py-8 gap-4">
                  {aiLoading ? (
                    <>
                      <div className="w-10 h-10 rounded-full border-2 border-foreground/40 border-t-transparent animate-spin" />
                      <p className="text-sm text-muted-foreground">Generating insights...</p>
                    </>
                  ) : aiError ? (
                    <>
                      <div className="w-10 h-10 rounded-full bg-destructive flex items-center justify-center">
                        <AlertCircle className="w-5 h-5 text-white" />
                      </div>
                      <p className="text-sm text-destructive">{aiError}</p>
                    </>
                  ) : (
                    <>
                      <div className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center">
                        <Check className="w-5 h-5 text-white" strokeWidth={3} />
                      </div>
                      <p className="text-sm text-muted-foreground">Done!</p>
                    </>
                  )}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
                    {aiElapsedMs > 0 && <span>{fmtElapsed(aiElapsedMs)}</span>}
                    {aiTokenUsage && (
                      <span className="inline-flex items-center gap-1">
                        <Coins className="w-3 h-3" />
                        {aiTokenUsage.total_tokens.toLocaleString()} tokens
                      </span>
                    )}
                  </div>
                </div>
              )}
              {aiStep === 3 && (
                <div className="space-y-3">
                  <InsightsEditor insights={insights} onChange={setInsights} />
                  <QuestionsEditor questions={questions} onChange={setQuestions} />
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-border/50 shrink-0">
            {aiStep === 1 && (
              <div className="flex items-center justify-between">
                <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button onClick={runAiGeneration} disabled={!canGenerate} className="gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Seed with AI
                </Button>
              </div>
            )}
            {aiStep === 2 && (
              <div className="flex items-center justify-between">
                {aiLoading ? (
                  <Button variant="ghost" onClick={() => setAiMinimized(true)}>Seed in Background</Button>
                ) : (
                  <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
                )}
                <div className="flex items-center gap-2">
                  {aiError && <Button variant="outline" onClick={runAiGeneration}>Retry</Button>}
                  {!aiLoading && !aiError && <Button onClick={() => setAiStep(3)}>Review Results</Button>}
                </div>
              </div>
            )}
            {aiStep === 3 && (
              <div className="flex items-center justify-between">
                <Button variant="ghost" onClick={() => setAiStep(1)}>Back</Button>
                <Button onClick={handleSave} disabled={isSaving}>
                  {isSaving ? "Saving..." : "Save"}
                </Button>
              </div>
            )}
          </div>
        </SeedModalShell>

        {open && aiMinimized && !onMinimizedChange && (
          <SeedingFloatingButton
            title="Episode Setup"
            subtitle=""
            isRunning={isRunning}
            hasError={hasError}
            onClick={() => setAiMinimized(false)}
          />
        )}
      </>
    );
  }

  // ---- Default: full 3-step flow ----
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-4 pb-3 border-b shrink-0">
          <StepperHeader currentStep={step} episodeTitle={selectedEpisode?.title} />
        </div>

        {/* Body */}
        {step === 1 ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <div className="h-full flex flex-col px-6 py-4 min-w-0">
              <div className="min-w-0 overflow-hidden [contain:inline-size]">
              <Popover open={episodeOpen} onOpenChange={setEpisodeOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={episodeOpen}
                    className="flex w-full min-w-0 max-w-full justify-between font-normal h-10 overflow-hidden text-left"
                  >
                    <span className="flex-1 min-w-0 truncate">
                      {selectedEpisode ? selectedEpisode.title : "Select an episode..."}
                    </span>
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
                      <div className="p-1 grid grid-cols-[minmax(0,1fr)] gap-0 min-w-0">
                        {filteredEpisodes.map((ep) => {
                          const isSelected = selectedGuids.has(ep.guid);
                          return (
                            <button
                              key={ep.guid}
                              onClick={() => {
                                if (singleSelect || selectedGuids.size === 0) {
                                  setSelectedGuids(new Set([ep.guid]));
                                } else {
                                  toggleGuid(ep.guid);
                                }
                                setEpisodeOpen(false);
                                setEpisodeSearch("");
                              }}
                              className="relative flex w-full min-w-0 max-w-full items-center rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground cursor-pointer overflow-hidden"
                            >
                              {isSelected && <Check className="mr-2 h-4 w-4 shrink-0" />}
                              <span className="flex-1 min-w-0 truncate text-left">
                                {ep.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </ScrollArea>
                </PopoverContent>
              </Popover>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                {episodesLoading && allEpisodes.length === 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Loading episodes...
                  </span>
                ) : (
                  <>
                    Displaying {allEpisodes.length} latest episodes
                    {allEpisodes.length === 0 && (
                      <button type="button" onClick={handleRetryEpisodes} className="ml-1 underline hover:no-underline transition-all">
                        · Extract from RSS
                      </button>
                    )}
                    {pagination?.has_more && (
                      <button
                        type="button"
                        onClick={handleLoadMoreEpisodes}
                        className="ml-1 underline hover:no-underline transition-all"
                      >
                        · Tap to load more
                      </button>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>
        ) : step === 2 ? (
          <Step2MethodChoice
            onManual={() => {
              setAiSeedMode(false);
              setStep(3);
            }}
            onAiSeed={() => {
              setAiSeedMode(true);
              setStep(3);
            }}
          />
        ) : aiSeedMode && insights.length === 0 && questions.length === 0 ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <ScrollArea className="h-full" hideScrollbar>
              <div className="px-6 py-4">
                <AiSeedPanel
                  podcastId={podcastId}
                  episodeGuid={Array.from(selectedGuids)[0] || ""}
                  podcastCategories={podcastCategories}
                  onGenerated={(newInsights, newQuestions) => {
                    setInsights(newInsights);
                    setQuestions(newQuestions);
                    setAiSeedMode(false);
                  }}
                />
              </div>
            </ScrollArea>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-hidden">
            <ScrollArea className="h-full" hideScrollbar>
              <div className="px-6 py-4 space-y-3">
                <InsightsEditor insights={insights} onChange={setInsights} />
                <QuestionsEditor questions={questions} onChange={setQuestions} />
              </div>
            </ScrollArea>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-3 border-t shrink-0">
          {step === 1 ? (
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => setStep(2)} disabled={selectedGuids.size === 0}>
                Next — Add Insights
              </Button>
            </div>
          ) : step === 2 ? (
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
              <div />
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving ? "Saving..." : "Save"}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
