import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Coins,
  Loader2,
  Pencil,
  Sparkles,
  X,
} from "lucide-react";
import { SeedModalShell, SeedingFloatingButton } from "@/components/admin/SeedModalShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type SectionSeedStep = 1 | 2 | 3;

interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface SectionSeedSubTask {
  id: string;
  label: string;
  defaultSelected?: boolean;
}

export interface SectionSeedDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  podcastId: string;
  podcastName: string;
  seedEndpoint: string;
  seedParams?: Record<string, any>;
  promptKey: string;
  renderReview: (data: any, onChange: (d: any) => void) => React.ReactNode;
  onSave: (data: any, postAsDlogos: boolean) => Promise<void>;
  onManualEdit?: () => void;
  manualEditLabel?: string;
  /** When provided, Cancel becomes "Seed in Background" and calls this with current state */
  onSeedInBackground?: (prompt: string, existingResults?: any) => void;
  /** Open the dialog starting at this step (default: 1) */
  initialStep?: SectionSeedStep;
  /** Pre-load results and open at step 3 for review */
  initialResults?: any;
  /** External minimized state control — parent manages the floating button */
  controlledMinimized?: boolean;
  onControlledMinimizedChange?: (m: boolean) => void;
  /** Callback reporting the current seeding status while minimized */
  onSeedStatusChange?: (status: "idle" | "seeding" | "complete" | "error") => void;
  /** Sub-task checkboxes for partial seeding (e.g. only "similar_pods" without categories) */
  subTasks?: SectionSeedSubTask[];
  /** Show the "Post as @dlogosxyz" toggle. Only enable for sections whose row has an author column. */
  showAuthorToggle?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatElapsed(ms?: number): string {
  if (!ms) return "";
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

// ---------------------------------------------------------------------------
// Stepper
// ---------------------------------------------------------------------------

const STEPS = ["Configure", "Seeding", "Review"] as const;

function StepperHeader({ currentStep, title }: { currentStep: number; title: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-md bg-gray-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground leading-tight">
            Seed {title}
          </p>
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
// Main component
// ---------------------------------------------------------------------------

export function SectionSeedDialog({
  open,
  onOpenChange,
  title,
  podcastId,
  podcastName,
  seedEndpoint,
  seedParams,
  promptKey,
  renderReview,
  onSave,
  onManualEdit,
  manualEditLabel = "Edit Manually",
  onSeedInBackground,
  initialStep,
  initialResults,
  controlledMinimized,
  onControlledMinimizedChange,
  onSeedStatusChange,
  subTasks,
  showAuthorToggle = false,
}: SectionSeedDialogProps) {
  const { accessToken } = useAccessToken();
  const [step, setStep] = useState<SectionSeedStep>(1);
  const [prompt, setPrompt] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [promptLoading, setPromptLoading] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tokenUsage, setTokenUsage] = useState<TokenUsage | null>(null);
  const [saving, setSaving] = useState(false);
  const [internalMinimized, setInternalMinimized] = useState(false);
  const [zeitgeistEnabled, setZeitgeistEnabled] = useState(true);
  const [postAsDlogos, setPostAsDlogos] = useState(true);
  const [selectedSubTasks, setSelectedSubTasks] = useState<Set<string>>(
    () => new Set((subTasks || []).filter((t) => t.defaultSelected !== false).map((t) => t.id))
  );

  const minimized = controlledMinimized !== undefined ? controlledMinimized : internalMinimized;
  const setMinimized = (v: boolean) => {
    setInternalMinimized(v);
    onControlledMinimizedChange?.(v);
  };
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const startRef = useRef(0);

  // Reset on open
  useEffect(() => {
    if (open) {
      const resolvedStep = initialStep ?? 1;
      setStep(resolvedStep);
      setPrompt("");
      setShowPrompt(false);
      setResults(initialResults ?? null);
      setLoading(false);
      setError(null);
      setElapsedMs(0);
      setTokenUsage(null);
      setSaving(false);
      setInternalMinimized(false);
      setZeitgeistEnabled(true);
      setPostAsDlogos(true);
      setSelectedSubTasks(new Set((subTasks || []).filter((t) => t.defaultSelected !== false).map((t) => t.id)));
      if (resolvedStep === 1) {
        loadPrompt();
      }
    } else {
      clearInterval(timerRef.current);
      setInternalMinimized(false);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadPrompt = useCallback(async () => {
    if (!accessToken) return;
    setPromptLoading(true);
    try {
      const res = await fetch("/api/v2/admin/seed-page/prompts", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (data.success && data.data[promptKey]) {
        setPrompt(data.data[promptKey]);
      }
    } catch (err) {
      console.error("Failed to load prompt:", err);
    } finally {
      setPromptLoading(false);
    }
  }, [accessToken, promptKey]);

  const runSeed = useCallback(async () => {
    if (!accessToken) return;
    setStep(2);
    setLoading(true);
    setError(null);
    setElapsedMs(0);
    setTokenUsage(null);
    startRef.current = Date.now();

    // Start elapsed timer
    timerRef.current = setInterval(() => {
      setElapsedMs(Date.now() - startRef.current);
    }, 100);

    try {
      // Step 1: Fetch zeitgeist (skip if disabled)
      let zeitgeistContext = "";
      if (zeitgeistEnabled) {
        const zeitRes = await fetch("/api/v2/admin/seed-page/zeitgeist", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({}),
        });
        const zeitData = await zeitRes.json();
        zeitgeistContext = zeitData?.data?.zeitgeist_context || "";
      }

      // Step 2: Call the section seed endpoint
      const body: Record<string, any> = {
        ...seedParams,
        podcast_id: podcastId,
        zeitgeist_context: zeitgeistContext,
        ...(prompt ? { prompt_override: prompt } : {}),
        ...(subTasks && selectedSubTasks.size > 0 ? { sections: Array.from(selectedSubTasks) } : {}),
        ...(showAuthorToggle ? { post_as_dlogos: postAsDlogos } : {}),
      };

      const res = await fetch(seedEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      clearInterval(timerRef.current);
      setElapsedMs(Date.now() - startRef.current);

      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || "Seeding failed");
      }

      setResults(data.data);
      setTokenUsage(data.data?.token_usage || null);
      setStep(3);
    } catch (err) {
      clearInterval(timerRef.current);
      setElapsedMs(Date.now() - startRef.current);
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [accessToken, podcastId, seedEndpoint, seedParams, prompt, zeitgeistEnabled, subTasks, selectedSubTasks, postAsDlogos, showAuthorToggle]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await onSave(results, postAsDlogos);
      toast({ title: `${title} saved` });
      onOpenChange(false);
    } catch (err) {
      toast({ variant: "destructive", title: err instanceof Error ? err.message : "Failed to save" });
    } finally {
      setSaving(false);
    }
  }, [results, onSave, title, onOpenChange, postAsDlogos]);

  const handleManualEdit = useCallback(() => {
    onOpenChange(false);
    onManualEdit?.();
  }, [onOpenChange, onManualEdit]);

  const isRunning = step === 2 && loading;
  const hasError = step === 2 && !!error && !loading;

  // Report seeding status to parent for floating button display
  useEffect(() => {
    if (!onSeedStatusChange) return;
    if (isRunning) onSeedStatusChange("seeding");
    else if (hasError) onSeedStatusChange("error");
    else if (step === 3) onSeedStatusChange("complete");
    else onSeedStatusChange("idle");
  }, [isRunning, hasError, step, onSeedStatusChange]);

  return (
    <>
      <SeedModalShell
        open={open}
        minimized={minimized}
        onMinimize={step === 2 ? () => setMinimized(true) : () => onOpenChange(false)}
        className="w-full max-w-2xl max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-border/50 shrink-0">
          <StepperHeader currentStep={step} title={title} />
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border">
          <div className="px-5 py-4">
            {step === 1 && (
              <div className="space-y-4">
                {showPrompt && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">Prompt Override</span>
                      <button
                        type="button"
                        onClick={() => setShowPrompt(false)}
                        className="p-0.5 rounded hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
                        title="Close prompt"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {promptLoading ? (
                      <div className="flex items-center justify-center py-6">
                        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                      </div>
                    ) : (
                      <Textarea
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="Quality criteria / instructions for the AI..."
                        className="font-mono text-sm"
                        autoResize
                        hideScrollbar
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Seed <span className="font-medium text-foreground">&ldquo;{title}&rdquo;</span> with AI.
                  </p>
                  {!showPrompt && (
                    <button
                      type="button"
                      onClick={() => setShowPrompt(true)}
                      className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 ml-3"
                      title="Edit prompt"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit Prompt
                    </button>
                  )}
                </div>

                {/* Zeitgeist toggle */}
                <div className={`flex items-center justify-between rounded-lg border px-4 py-3 ${!zeitgeistEnabled ? "opacity-60" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium">Include Zeitgeist Context</span>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {zeitgeistEnabled ? "Trending topics will inform AI output" : "Zeitgeist disabled — faster seeding"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setZeitgeistEnabled((v) => !v)}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${zeitgeistEnabled ? "bg-emerald-500" : "bg-muted-foreground/30"}`}
                  >
                    <span className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${zeitgeistEnabled ? "translate-x-4" : "translate-x-0.5"}`} />
                  </button>
                </div>

                {showAuthorToggle && (
                  <PostAsDlogosToggle value={postAsDlogos} onChange={setPostAsDlogos} />
                )}

                {/* Sub-task checkboxes */}
                {subTasks && subTasks.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Sections to seed</span>
                    <div className="rounded-lg border divide-y">
                      {subTasks.map((task) => {
                        const isSelected = selectedSubTasks.has(task.id);
                        return (
                          <div key={task.id} className="flex items-center gap-3 px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => setSelectedSubTasks((prev) => {
                                const next = new Set(prev);
                                if (next.has(task.id)) next.delete(task.id);
                                else next.add(task.id);
                                return next;
                              })}
                              className={`w-4 h-4 rounded border shrink-0 flex items-center justify-center transition-colors ${
                                isSelected
                                  ? "border-foreground bg-foreground"
                                  : "border-muted-foreground/30 hover:border-muted-foreground/60"
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 text-background" strokeWidth={3} />}
                            </button>
                            <span className={`text-sm ${isSelected ? "font-medium" : "text-muted-foreground"}`}>{task.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="flex flex-col items-center justify-center py-8 gap-4">
                  {loading ? (
                    <>
                      <div className="w-10 h-10 rounded-full border-2 border-foreground/40 border-t-transparent animate-spin" />
                      <p className="text-sm text-muted-foreground">Seeding {title}...</p>
                    </>
                  ) : error ? (
                    <>
                      <div className="w-10 h-10 rounded-full bg-destructive flex items-center justify-center">
                        <AlertCircle className="w-5 h-5 text-white" />
                      </div>
                      <p className="text-sm text-destructive">{error}</p>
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
                    {elapsedMs > 0 && <span>{formatElapsed(elapsedMs)}</span>}
                    {tokenUsage && (
                      <span className="inline-flex items-center gap-1">
                        <Coins className="w-3 h-3" />
                        {formatTokens(tokenUsage.total_tokens)} tokens
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && renderReview(results, setResults)}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border/50 shrink-0">
          {step === 1 && (
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={runSeed} className="gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Seed with AI
              </Button>
            </div>
          )}
          {step === 2 && (
            <div className="flex items-center justify-between">
              {loading ? (
                <Button variant="ghost" onClick={() => setMinimized(true)}>
                  Seed in Background
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
              )}
              <div className="flex items-center gap-2">
                {error && (
                  <Button variant="outline" onClick={runSeed}>
                    Retry
                  </Button>
                )}
                {!loading && !error && (
                  <Button onClick={() => setStep(3)}>
                    Review Results
                  </Button>
                )}
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    Saving...
                  </>
                ) : (
                  "Save"
                )}
              </Button>
            </div>
          )}
        </div>
      </SeedModalShell>

      {open && minimized && !onControlledMinimizedChange && (
        <SeedingFloatingButton
          title={title}
          subtitle={podcastName}
          isRunning={isRunning}
          hasError={hasError}
          onClick={() => setMinimized(false)}
        />
      )}
    </>
  );
}
