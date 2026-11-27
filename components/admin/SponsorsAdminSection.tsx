"use client";

import { useState, useCallback, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Loader2, Search, Crown } from "lucide-react";
import { ManageSponsorsModal } from "@/components/nomination/ManageSponsorsModal";

interface NomResult {
  id: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url: string | null;
  x_handle: string;
  speaker_name: string;
  speaker_image_url: string | null;
}

/**
 * Admin → Sponsors. Search for a nomination (podcast × guest), then open the
 * shared ManageSponsorsModal to add/edit its sponsors. Uses the public
 * nomination search; the editor itself is admin-gated.
 */
export function SponsorsAdminSection() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<NomResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<NomResult | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback((value: string) => {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/v2/search/nominations?q=${encodeURIComponent(value.trim())}&limit=10`,
        );
        const json = await res.json().catch(() => ({}));
        // Sponsor placements are handle-keyed — X-less nominations
        // (x_handle null) can't be targeted here yet, so drop them.
        const rows: NomResult[] = Array.isArray(json?.data?.nominations)
          ? json.data.nominations
          : [];
        setResults(rows.filter((n) => n.x_handle));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Sponsors</h3>
        <p className="text-sm text-muted-foreground">
          Search a nomination, then add or edit its sponsors (Gold / Silver / Bronze).
        </p>
      </div>

      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="Search by podcast name or @speaker…"
          className="pl-9"
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      <div className="max-w-xl space-y-2">
        {!loading && q.trim().length >= 2 && results.length === 0 && (
          <p className="py-4 text-sm text-muted-foreground">No nominations found.</p>
        )}
        {results.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => {
              setSelected(n);
              setOpen(true);
            }}
            className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-3 text-left transition hover:border-amber-400/60 hover:bg-amber-50/40 dark:border-gray-700 dark:hover:bg-white/[0.03]"
          >
            {n.speaker_image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={n.speaker_image_url}
                alt={n.speaker_name}
                className="h-9 w-9 rounded-full object-cover ring-1 ring-black/10"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300">
                {(n.speaker_name || "?")[0]?.toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate font-semibold text-slate-900 dark:text-white">{n.speaker_name}</div>
              <div className="truncate text-sm text-muted-foreground">
                on {n.podcast_name} · {n.x_handle}
              </div>
            </div>
            <Crown className="ml-auto h-4 w-4 shrink-0 text-amber-500" />
          </button>
        ))}
      </div>

      {selected && (
        <ManageSponsorsModal
          open={open}
          onOpenChange={setOpen}
          podcastId={selected.podcast_id}
          xHandle={selected.x_handle}
        />
      )}
    </div>
  );
}
