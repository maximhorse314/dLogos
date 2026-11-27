"use client";

import { useState, useMemo } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Copy, Check } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";
import { parseClaudePaste } from "./parseClaudePaste";

interface PasteFromClaudeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  xHandle: string;
  nomineeName: string;
  podcastName: string;
  onSaved?: (data: { whyThisMatters: string; sources: { title: string; url: string }[] }) => void;
}

const PROMPT_TEMPLATE = `=== OUTPUT CONTRACT (STRICT) ===

Return ONLY a single JSON object matching the schema below. No preamble,
no commentary, no markdown prose, no code fences. The first character of
your response must be "{" and the last must be "}".


--- Schema ---

{
  "why_this_matters": "<plain text — paragraphs separated by \\n\\n>",
  "sources": [
    { "title": "<short source title>", "url": "<https URL>" }
  ]
}


--- Rules ---

- "why_this_matters" must be a non-empty string.
- "sources" must be an array (may be empty); each source must have a string
  "title" and an https URL.
- Do not wrap the response in code fences.
- Do not add fields beyond "why_this_matters" and "sources".


=== CONTEXT ===

Guest:   {{nominee_name}} ({{x_handle}})
Podcast: {{podcast_name}}


=== PROMPT ===

[Write your own prompt below this line — describe what "why_this_matters"
should say, which sources to include, tone, length, etc. Claude will
respond with the JSON object as defined in the OUTPUT CONTRACT above.]
`;

function buildPrompt(opts: {
  nomineeName: string; xHandle: string; podcastName: string;
}): string {
  const handle = opts.xHandle.startsWith("@") ? opts.xHandle : `@${opts.xHandle}`;
  return PROMPT_TEMPLATE
    .replace(/\{\{nominee_name\}\}/g, opts.nomineeName)
    .replace(/\{\{x_handle\}\}/g, handle)
    .replace(/\{\{podcast_name\}\}/g, opts.podcastName);
}

type Step = "paste" | "preview";

export function PasteFromClaudeModal({
  open, onOpenChange,
  podcastId, xHandle, nomineeName, podcastName,
  onSaved,
}: PasteFromClaudeModalProps) {
  const { accessToken } = useAccessToken();
  const [step, setStep] = useState<Step>("paste");
  const [pasted, setPasted] = useState("");
  const [parsed, setParsed] = useState<ReturnType<typeof parseClaudePaste> | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const prompt = useMemo(
    () => buildPrompt({ nomineeName, xHandle, podcastName }),
    [nomineeName, xHandle, podcastName],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast({ title: "Copy failed", description: "Select & copy manually.", variant: "destructive" });
    }
  };

  const handleParse = () => {
    const result = parseClaudePaste(pasted);
    setParsed(result);
    if (!result.error) {
      setStep("preview");
    } else {
      toast({ title: "Parse error", description: result.error, variant: "destructive" });
    }
  };

  const handleSave = async () => {
    if (!parsed || parsed.error) return;
    setIsSaving(true);
    try {
      const handle = xHandle.replace(/^@/, "").toLowerCase();
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${handle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            why_this_matters: parsed.whyThisMatters,
            sources: parsed.sources,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Save failed");
      }
      toast({ title: "Saved" });
      onSaved?.({ whyThisMatters: parsed.whyThisMatters, sources: parsed.sources });
      // Reset and close
      setStep("paste");
      setPasted("");
      setParsed(null);
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = () => setStep("paste");
  const handleCancel = () => {
    setStep("paste");
    setPasted("");
    setParsed(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Paste from Claude — Why This Matters</DialogTitle>
        </DialogHeader>

        {step === "paste" && (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">1. Copy this prompt and run it in Claude</Label>
                <Button size="sm" variant="outline" onClick={handleCopy}>
                  {copied ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <Textarea
                value={prompt}
                readOnly
                rows={20}
                className="font-mono text-xs whitespace-pre"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium">2. Paste Claude&apos;s JSON response</Label>
              <Textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={10}
                placeholder='{"why_this_matters": "...", "sources": [...]}'
                className="font-mono text-xs"
              />
            </div>
          </div>
        )}

        {step === "preview" && parsed && !parsed.error && (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <div>
              <Label className="text-sm font-medium">Why this matters</Label>
              <div className="mt-2 p-3 border rounded text-sm whitespace-pre-wrap">
                {parsed.whyThisMatters}
              </div>
            </div>
            <div>
              <Label className="text-sm font-medium">Sources ({parsed.sources.length})</Label>
              <ul className="mt-2 space-y-1 list-disc pl-6 text-sm">
                {parsed.sources.map((src, i) => (
                  <li key={i}>
                    <a href={src.url} target="_blank" rel="noopener noreferrer" className="underline">
                      {src.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-4 border-t">
          {step === "paste" && (
            <>
              <Button variant="outline" onClick={handleCancel}>Cancel</Button>
              <Button onClick={handleParse} disabled={!pasted.trim()}>Parse → Preview</Button>
            </>
          )}
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={handleBack} disabled={isSaving}>Back</Button>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Save
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
