"use client";

import React, { useState } from "react";
import { X, MessageSquare, Send, Image as ImageIcon, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UPLOAD_POLICIES } from "@/services/uploads/policies";
import { putSignedUpload } from "@/app/_shared/lib/putSignedUpload";
import { prepareFeedbackAttachments, sendFeedback } from "./shellActions";

const POLICY = UPLOAD_POLICIES.feedbackAttachment;
const MAX_MB = POLICY.maxBytes / (1024 * 1024);
const ACCEPT: readonly string[] = POLICY.types;

type Status =
  | { kind: "idle" }
  | { kind: "uploading"; percent: number }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "done"; message: string };

const FAILED = "Something went wrong while submitting your feedback. Please try again.";

/**
 * The chrome's Feedback dialog. Send: with attachments, `prepareFeedbackAttachments` mints one
 * signed URL per file and the browser PUTs the bytes straight to Storage (progress bar); then
 * `sendFeedback` checks the uploads and stores the row (docs/features/uploads). States: idle,
 * uploading (percent), sending, error (inline, the form kept), done. Mounted means open (`ChromeDialogs`).
 */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [feedback, setFeedback] = useState("");
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const busy = status.kind === "uploading" || status.kind === "sending";

  async function uploadAll(files: File[]): Promise<string[] | null> {
    const prepared = await prepareFeedbackAttachments({ files: files.map((f) => ({ size: f.size, type: f.type })) });
    if (!prepared.success) {
      setStatus({ kind: "error", message: prepared.message });
      return null;
    }
    const total = files.reduce((sum, f) => sum + f.size, 0);
    const loaded = files.map(() => 0);
    setStatus({ kind: "uploading", percent: 0 });
    await Promise.all(
      prepared.data.map((slot, i) =>
        putSignedUpload(slot.signedUrl, files[i], (bytes) => {
          loaded[i] = bytes;
          setStatus({ kind: "uploading", percent: Math.min(100, Math.round((loaded.reduce((a, b) => a + b, 0) / total) * 100)) });
        }),
      ),
    );
    return prepared.data.map((slot) => slot.path);
  }

  const handleSubmit = async () => {
    if (!feedback.trim()) {
      setStatus({ kind: "error", message: "Please provide feedback before submitting." });
      return;
    }
    try {
      const attachments = attachmentFiles.length ? await uploadAll(attachmentFiles) : [];
      if (!attachments) return;
      setStatus({ kind: "sending" });
      const result = await sendFeedback({ comment: feedback, attachments });
      setStatus(result.success ? { kind: "done", message: result.message ?? "Thanks for your feedback!" } : { kind: "error", message: result.message });
    } catch {
      // A PUT to Storage failed (network, or the bucket refused the file): nothing was stored.
      setStatus({ kind: "error", message: FAILED });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.some((f) => !ACCEPT.includes(f.type))) {
      setStatus({ kind: "error", message: "Attach images (PNG, JPEG, GIF, WebP) or PDFs only." });
      return;
    }
    const oversized = files.filter((f) => f.size > POLICY.maxBytes);
    if (oversized.length) {
      setStatus({ kind: "error", message: `${oversized.map((f) => f.name).join(", ")} exceeds ${MAX_MB}MB. Please compress or use a smaller file.` });
      return;
    }
    if (attachmentFiles.length + files.length > POLICY.maxFiles) {
      setStatus({ kind: "error", message: `Attach up to ${POLICY.maxFiles} files.` });
      return;
    }
    setStatus({ kind: "idle" });
    setAttachmentFiles((prev) => [...prev, ...files]);
  };

  const removeFile = (index: number) => {
    setAttachmentFiles((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={busy ? undefined : onClose} />

      {/* Modal */}
      <div className="relative flex items-center justify-center min-h-screen p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-dialog-title"
          className="w-full max-w-lg bg-background rounded-xl shadow-lg overflow-hidden animate-in slide-in-from-bottom-2 duration-300 font-author"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-border">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-500/20 rounded-lg">
                <MessageSquare className="w-5 h-5 text-purple-500" />
              </div>
              <h2 id="feedback-dialog-title" className="text-xl font-semibold text-foreground">
                Share your feedback
              </h2>
            </div>
            <button onClick={onClose} disabled={busy} aria-label="Close" className="p-2 hover:bg-muted rounded-lg transition-colors disabled:opacity-50">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>

          {status.kind === "done" ? (
            <div className="p-6 flex flex-col items-center text-center gap-4" role="status">
              <div className="p-3 bg-purple-500/20 rounded-full">
                <CheckCircle2 className="w-8 h-8 text-purple-500" />
              </div>
              <p className="text-base text-foreground">{status.message}</p>
              <Button onClick={onClose} className="w-full">
                Done
              </Button>
            </div>
          ) : (
            <div className="p-6">
              {/* Feedback Input */}
              <div className="mb-6">
                <label htmlFor="feedback-dialog-comment" className="block text-sm font-medium text-muted-foreground mb-3">
                  Help us improve
                </label>
                <textarea
                  id="feedback-dialog-comment"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  disabled={busy}
                  maxLength={1000}
                  placeholder="Tell us what was confusing, difficult, or what you&apos;d like to see improved."
                  className="w-full h-32 bg-background text-foreground placeholder:text-muted-foreground border border-border rounded-lg px-4 py-3 resize-none focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-colors disabled:opacity-60"
                />
              </div>

              {/* File Attachments */}
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <span className="block text-sm font-medium text-muted-foreground">Attachments (optional)</span>
                  <label className={busy ? "pointer-events-none opacity-50" : "cursor-pointer"}>
                    <input type="file" multiple accept={ACCEPT.join(",")} onChange={handleFileUpload} disabled={busy} className="sr-only peer" />
                    <span className="flex items-center gap-2 px-3 py-1.5 bg-background border border-border rounded-lg hover:bg-muted transition-colors text-sm text-muted-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-purple-500/50">
                      <ImageIcon className="w-4 h-4" />
                      Add File
                    </span>
                  </label>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  Images or PDFs, up to {POLICY.maxFiles} files, {MAX_MB}MB each.
                </p>

                {/* File List */}
                {attachmentFiles.length > 0 && (
                  <div className="space-y-2">
                    {attachmentFiles.map((file, index) => (
                      <div key={`${file.name}-${index}`} className="flex items-center justify-between p-3 bg-muted rounded-lg border border-border">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-purple-500/20 rounded-lg flex items-center justify-center">
                            <ImageIcon className="w-4 h-4 text-purple-500" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-foreground truncate max-w-[200px]">{file.name}</p>
                            <p className="text-xs text-muted-foreground tabular-nums">{(file.size / 1024).toFixed(1)} KB</p>
                          </div>
                        </div>
                        <button
                          onClick={() => removeFile(index)}
                          disabled={busy}
                          aria-label={`Remove ${file.name}`}
                          className="p-1 hover:bg-background rounded transition-colors disabled:opacity-50"
                        >
                          <X className="w-4 h-4 text-muted-foreground" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {status.kind === "uploading" && (
                  <div className="mt-3" role="progressbar" aria-label="Uploading attachments" aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent}>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-purple-500 transition-[width] duration-200" style={{ width: `${status.percent}%` }} />
                    </div>
                  </div>
                )}
              </div>

              {status.kind === "error" && (
                <p role="alert" className="mb-6 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {status.message}
                </p>
              )}

              {/* Actions */}
              <div className="flex gap-3">
                <Button variant="outline" onClick={onClose} className="flex-1" disabled={busy}>
                  Cancel
                </Button>
                <Button onClick={handleSubmit} disabled={!feedback.trim() || busy} className="flex-1 disabled:opacity-50 disabled:cursor-not-allowed">
                  <Send className="w-4 h-4 mr-2" />
                  {status.kind === "uploading" ? <span className="tabular-nums">Uploading {status.percent}%</span> : status.kind === "sending" ? "Sending..." : "Send"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
