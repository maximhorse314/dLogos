"use client";

import { useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { reportComment } from "../../../_lib/actions";
import type { DialogProps } from "./types";

/**
 * Report a comment — the Pages row's inline report form (optional reason,
 * Cancel / Report), as a small dialog so a comment row stays server markup.
 * The route's own message is toasted on success and shown inline on failure;
 * `episode_v1:comment_reported` fires on success, as on the Pages route.
 */
export default function ReportCommentDialog({ data, onClose }: DialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      setError(null);
      const result = await reportComment({ commentId: data.commentId ?? "", reason });
      if (!result.success) {
        setError(result.message ?? "Couldn't submit the report — please try again.");
        return;
      }
      const { toast } = await import("sonner");
      if (result.message) toast.success(result.message);
      onClose();
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Report comment</DialogTitle>
        <DialogDescription>Tell us what&apos;s wrong with this comment. A reason is optional.</DialogDescription>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="Reason (optional)…"
          className="w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-white"
        />
        {error && <p className="text-[11px] text-gray-500">{error}</p>}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-gray-500 transition hover:text-gray-900 dark:hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-rose-600/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Flag className="h-3 w-3" />
            {pending ? "Reporting…" : "Report"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
