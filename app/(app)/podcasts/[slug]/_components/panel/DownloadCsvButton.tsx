"use client";

import { useState, useTransition } from "react";
import { Download, Loader2 } from "lucide-react";
import { exportEventResponsesCsv } from "./responsesActions";

/**
 * The responses page's "Download CSV": asks `exportEventResponsesCsv` for the file's text (the
 * same access rule as the page) and saves it from a Blob. A refusal shows the action's sentence
 * under the button.
 */
export function DownloadCsvButton({ slug, path }: { slug: string; path: string }) {
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);

  const download = () =>
    startTransition(async () => {
      setFailure(null);
      const result = await exportEventResponsesCsv({ slug, path }).catch(() => null);
      if (!result?.success) {
        setFailure(result?.message ?? "Couldn't prepare the download. Try again.");
        return;
      }
      const url = URL.createObjectURL(new Blob([result.data.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = result.data.filename;
      link.click();
      URL.revokeObjectURL(url);
    });

  return (
    <div className="ml-auto flex flex-col items-end">
      <button
        type="button"
        onClick={download}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-full border border-dld-rule/20 px-4 py-1.5 text-[14px] text-dld-text hover:border-dld-violet/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet disabled:opacity-60"
      >
        {pending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />} Download CSV
      </button>
      {failure && (
        <p className="mt-1 text-[13px] text-red-600 dark:text-red-400" role="alert">
          {failure}
        </p>
      )}
    </div>
  );
}
