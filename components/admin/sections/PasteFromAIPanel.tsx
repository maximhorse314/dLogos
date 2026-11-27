"use client";

// Per-section "Paste from AI" panel, shared by the SeedingModal review step, the
// ManageModal and the Admin Hub. The section card's footer button expands it inside
// the card (a popover would portal under the hub's dialog). The button's click
// COPIES the section's prompt (variables filled from the modal context) first — in
// the gesture, before the panel opens (`usePromptCopy`) — and toasts; the admin runs
// it in an external AI and pastes the JSON output back, which we parse into review
// rows. Closes after a successful Add. The admin always verifies + saves
// manually, so client-side variable hydration is fine here.

import React from "react";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { copyTextWhenReady } from "@/utils/clipboard";
import {
  formatPromptForClipboard,
  parseLLMOutput,
  type StoredPromptLike,
} from "@/components/admin/sections/promptPaste";
import { useAccessToken } from "@/hooks/useAccessToken";
import { podcastCandidatesAction } from "@/app/_shared/admin/seedingActions";
import type { ModalContext } from "@/components/admin/manage/types";

// DB-sourced vars the client can't derive from context alone. Today only the
// similar-podcasts prompt's {{candidate_podcasts}} list, read through its Server
// Action so the copied prompt is as grounded as the server generate path.
const CANDIDATE_TOKEN_RE = /\{\{\s*candidate_podcasts\s*\}\}/;

async function fetchServerVars(
  stored: StoredPromptLike,
  ctx: ModalContext,
  accessToken: string | null,
): Promise<Record<string, string>> {
  const text = `${stored.system_prompt ?? ""}\n${stored.user_prompt ?? ""}`;
  if (!CANDIDATE_TOKEN_RE.test(text) || !accessToken || !ctx.podcast_id) return {};
  try {
    const json = await podcastCandidatesAction(accessToken, ctx.podcast_id);
    const block = json?.data?.block;
    return typeof block === "string" && block ? { candidate_podcasts: block } : {};
  } catch {
    return {};
  }
}

interface PasteFromAIPanelProps {
  sectionId: string;
  sectionLabel: string;
  /** The outcome of the copy the opening click started (usePromptCopy). */
  copyState: CopyState;
  /** Copy the prompt again (the panel's own button), announcing the outcome. */
  onCopy: () => void;
  /** No prompt to copy yet / at all — disables "Copy prompt". */
  copyDisabled?: boolean;
  // Apply the parsed rows to this section's draft. The caller decides append (row
  // lists) vs replace (single-item sections like why_this_matters, which carries
  // its body + sources as one object).
  onApplyRows: (rows: unknown[]) => void;
  /** Close the panel (after a successful Add). */
  onDone: () => void;
  disabled?: boolean;
}

// What actually happened with the prompt, so the panel header tells the truth
// (the old static "Prompt copied —" lied whenever the prompt was missing or the
// clipboard write failed).
export type CopyState = "idle" | "copying" | "loading" | "no-prompt" | "copied" | "error";

/**
 * Copy a section's filled prompt. `copyPrompt` must be called straight from the
 * click: it starts the clipboard write synchronously (the click's user activation
 * is what lets Safari write), while any DB-sourced vars are still being fetched.
 */
export function usePromptCopy({
  ctx,
  promptKey,
  stored,
  promptsLoading,
}: {
  ctx: ModalContext;
  // Prompt registry key (e.g. "nomination.why_this_matters") — used to embed the
  // exact output JSON schema in the copied prompt.
  promptKey?: string;
  // Active prompt row for this section (from useAdminPromptsQuery byKey). Absent if
  // the section has no prompt configured OR prompts are still loading — told apart
  // via `promptsLoading` so the panel never claims a copy happened when it didn't.
  stored?: StoredPromptLike;
  promptsLoading?: boolean;
}) {
  const [copyState, setCopyState] = React.useState<CopyState>("idle");
  const { accessToken } = useAccessToken();

  // `announce` also toasts the failures (the explicit Copy button); success always toasts.
  const copyPrompt = (announce: boolean): void => {
    if (promptsLoading) {
      setCopyState("loading");
      if (announce) toast.message("Still loading this section’s prompt…");
      return;
    }
    if (!stored) {
      setCopyState("no-prompt");
      if (announce) toast.error("No prompt is configured for this section yet.");
      return;
    }
    setCopyState("copying");
    // DB-sourced vars (e.g. candidate_podcasts) keep the copied prompt as grounded as
    // the server generate path — never a dangling {{token}}.
    const text = fetchServerVars(stored, ctx, accessToken).then(
      (extraVars) => formatPromptForClipboard(stored, ctx, promptKey, extraVars) || "",
    );
    void Promise.all([copyTextWhenReady(text), text.catch(() => "")]).then(([ok, t]) => {
      if (!t) {
        setCopyState("no-prompt");
        if (announce) toast.error("No prompt is configured for this section yet.");
        return;
      }
      setCopyState(ok ? "copied" : "error");
      if (ok) toast.success("Prompt copied to clipboard");
      else if (announce) toast.error("Could not copy to clipboard");
    });
  };

  return { copyState, copyPrompt, copyDisabled: !stored || !!promptsLoading };
}

export function PasteFromAIPanel({
  sectionId,
  sectionLabel,
  copyState,
  onCopy,
  copyDisabled,
  onApplyRows,
  onDone,
  disabled,
}: PasteFromAIPanelProps) {
  const [pasted, setPasted] = React.useState("");
  // Honest header text — reflects the real outcome, never a blanket "copied".
  const headerText: Record<CopyState, string> = {
    idle: "Copy the prompt, run it in your LLM, then paste the JSON output below.",
    copying: "Copying the prompt…",
    loading: "Loading this section’s prompt…",
    "no-prompt": "No prompt is configured for this section yet — paste JSON output below, or add a prompt in Prompt Management.",
    error: "Couldn’t copy automatically — tap \"Copy prompt\", run it in your LLM, then paste the JSON output below.",
    copied: "Prompt copied — run it in your LLM, then paste the JSON output below.",
  };

  const handleAdd = () => {
    const res = parseLLMOutput(sectionId, pasted);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    onApplyRows(res.rows);
    setPasted("");
    onDone();
    toast.success(`Added ${res.rows.length} item${res.rows.length === 1 ? "" : "s"} to ${sectionLabel}`);
  };

  return (
    <div className="space-y-3">
      <p className={`text-xs ${copyState === "no-prompt" || copyState === "error" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}>
        {headerText[copyState]}
      </p>
      <Textarea
        value={pasted}
        onChange={(e) => setPasted(e.target.value)}
        placeholder="Paste the model's JSON output here…"
        disabled={disabled}
        autoFocus
        className="min-h-[150px] text-xs font-mono"
      />
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCopy}
          disabled={copyDisabled || disabled}
          className="gap-1.5 text-xs"
          title={copyDisabled ? "No prompt to copy yet" : "Copy the prompt again"}
        >
          <Copy className="h-3.5 w-3.5" />
          Copy prompt
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleAdd}
          disabled={disabled || !pasted.trim()}
          className="gap-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>
    </div>
  );
}
