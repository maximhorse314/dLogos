/**
 * NominationsTakingOff
 *
 * Surfaces which guest nominations are gaining momentum, with three modes:
 *   - velocity: most votes in the window
 *   - risers:   new nominations gaining fast
 *   - leaders:  all-time vote leaders
 *
 * Each row shows the nominee avatar, name + podcast, vote totals, a delta
 * chip, a 14-day sparkline, and a "Who shared" drill-down dialog.
 *
 * Task 19: built as part of the admin Metrics tab rebuild.
 */

import React, { useState } from "react";
import { ArrowUp, ArrowDown, Users } from "lucide-react";
import {
  LineChart,
  Line,
  ResponsiveContainer,
} from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { GoldRingAvatar } from "@/components/v3";
import { getFEAccessToken } from "@/utils/auth";
import {
  useNominationsMomentum,
  NominationItem,
} from "@/legacy/to-port/components/admin/metrics/useMetrics";

// ─── Types ────────────────────────────────────────────────────────────────────

type Mode = "velocity" | "risers" | "leaders";

interface Sharer {
  display_name?: string | null;
  sharer_email?: string | null;
  anon_id?: string | null;
  platforms?: string[];
  share_count?: number;
}

// ─── Sparkline ────────────────────────────────────────────────────────────────

interface SparklineProps {
  data: { date: string; value: number }[];
}

function Sparkline({ data }: SparklineProps) {
  // Recharts ResponsiveContainer needs a real DOM width. Wrap in a fixed-size
  // div so jsdom / narrow environments don't produce NaN layout errors.
  return (
    <div style={{ width: 100, height: 32, flexShrink: 0 }}>
      <ResponsiveContainer width={100} height={32}>
        <LineChart data={data}>
          <Line
            dataKey="value"
            dot={false}
            stroke="hsl(var(--primary))"
            strokeWidth={1.5}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── DeltaChip ────────────────────────────────────────────────────────────────

interface DeltaChipProps {
  votesWindow: number;
  pctChange: number | null;
}

function DeltaChip({ votesWindow, pctChange }: DeltaChipProps) {
  const isUp = pctChange == null || pctChange >= 0;
  const color = isUp ? "text-green-500" : "text-red-500";
  const ArrowIcon = isUp ? ArrowUp : ArrowDown;

  return (
    <span
      className={`inline-flex items-center gap-0.5 text-xs font-medium ${color}`}
    >
      <ArrowIcon className="w-3 h-3" />
      +{votesWindow.toLocaleString()}
      {pctChange != null && (
        <span className="ml-0.5 opacity-75">
          ({Math.abs(pctChange).toFixed(0)}%)
        </span>
      )}
    </span>
  );
}

// ─── WhoSharedDialog ──────────────────────────────────────────────────────────

interface WhoSharedDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  xHandle: string;
  nomineeName: string;
}

function WhoSharedDialog({
  open,
  onOpenChange,
  podcastId,
  xHandle,
  nomineeName,
}: WhoSharedDialogProps) {
  const [sharers, setSharers] = useState<Sharer[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Fetch when dialog opens. The sharers endpoint is admin-gated (it returns
  // PII), so send the admin's access token in the Authorization header.
  React.useEffect(() => {
    if (!open) return;
    setSharers(null);
    setFetchError(null);
    setLoading(true);

    let cancelled = false;
    (async () => {
      try {
        const token = await getFEAccessToken().catch(() => null);
        const res = await fetch(
          `/api/v2/nomination-shares/sharers?podcast_id=${encodeURIComponent(
            podcastId
          )}&x_handle=${encodeURIComponent(xHandle)}`,
          token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
        );
        const json = await res.json();
        if (cancelled) return;
        if (json.success) {
          setSharers(json.data?.sharers ?? []);
        } else {
          setFetchError(json.message ?? json.error ?? "Failed to load sharers");
        }
      } catch {
        if (!cancelled) setFetchError("Failed to fetch sharers");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, podcastId, xHandle]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Who shared {nomineeName}</DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="space-y-3 py-2">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        )}

        {fetchError && (
          <p className="text-red-500 text-sm py-2">{fetchError}</p>
        )}

        {!loading && !fetchError && sharers !== null && (
          <>
            {sharers.length === 0 ? (
              <p className="text-muted-foreground text-sm py-4 text-center">
                No shares recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {sharers.map((s, i) => {
                  const label =
                    s.display_name ||
                    s.sharer_email ||
                    `anon · ${(s.anon_id ?? "").slice(0, 8)}`;
                  return (
                    <li key={i} className="py-3 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{label}</p>
                        {s.platforms && s.platforms.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {s.platforms.map((p) => (
                              <span
                                key={p}
                                className="text-xs bg-muted text-muted-foreground rounded px-1.5 py-0.5"
                              >
                                {p}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      {s.share_count != null && (
                        <span className="text-xs text-muted-foreground flex-shrink-0">
                          {s.share_count}×
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── NominationRow ────────────────────────────────────────────────────────────

interface NominationRowProps {
  item: NominationItem;
}

function NominationRow({ item }: NominationRowProps) {
  const [sharerOpen, setSharerOpen] = useState(false);

  const {
    nomineeName,
    nomineeImageUrl,
    podcastName,
    nominationUrl,
    votesTotal,
    votesWindow,
    pctChange,
    sparkline,
    sharedCount,
    xHandle,
    podcastId,
  } = item;

  return (
    <div className="flex items-center gap-3 py-3 border-b border-border last:border-0">
      {/* Avatar */}
      <GoldRingAvatar name={nomineeName} imageUrl={nomineeImageUrl} size="sm" />

      {/* Name + Podcast */}
      <div className="flex-1 min-w-0">
        {nominationUrl ? (
          <a
            href={nominationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-sm hover:underline truncate block"
          >
            {nomineeName}
          </a>
        ) : (
          <p className="font-semibold text-sm truncate">{nomineeName}</p>
        )}
        <p className="text-xs text-muted-foreground truncate">{podcastName}</p>
      </div>

      {/* Vote total */}
      <div className="text-right flex-shrink-0">
        <p className="text-sm font-bold">{votesTotal.toLocaleString()}</p>
        <p className="text-xs text-muted-foreground">votes</p>
      </div>

      {/* Delta chip */}
      <div className="flex-shrink-0 w-20 text-right">
        <DeltaChip votesWindow={votesWindow} pctChange={pctChange} />
      </div>

      {/* Sparkline */}
      {sparkline && sparkline.length > 0 && <Sparkline data={sparkline} />}

      {/* Shares + Who shared */}
      <div className="flex-shrink-0 flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground">{sharedCount}</span>
        {xHandle ? (
          <button
            type="button"
            onClick={() => setSharerOpen(true)}
            className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80 underline"
            aria-label={`Who shared ${nomineeName}`}
          >
            <Users className="w-3 h-3" />
            Who shared
          </button>
        ) : null}
      </div>

      {/* Drill-down dialog */}
      {xHandle && (
        <WhoSharedDialog
          open={sharerOpen}
          onOpenChange={setSharerOpen}
          podcastId={podcastId}
          xHandle={xHandle}
          nomineeName={nomineeName}
        />
      )}
    </div>
  );
}

// ─── ItemList ────────────────────────────────────────────────────────────────

interface ItemListProps {
  mode: Mode;
  days: number;
}

function ItemList({ mode, days }: ItemListProps) {
  const { items, error, isLoading } = useNominationsMomentum(mode, days);

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(5)].map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-red-500 text-sm">
        {error instanceof Error ? error.message : "Failed to load nominations"}
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <p className="text-muted-foreground text-sm py-6 text-center">
        No nominations in this window yet.
      </p>
    );
  }

  return (
    <div>
      {items.map((item) => (
        <NominationRow
          key={`${item.podcastId}:${item.nomineeProfileId}`}
          item={item}
        />
      ))}
    </div>
  );
}

// ─── Tab metadata ─────────────────────────────────────────────────────────────

const TAB_META: Record<Mode, { label: string; caption: (days: number) => string }> = {
  velocity: {
    label: "Velocity",
    caption: (days) => `Most votes in the last ${days}d`,
  },
  risers: {
    label: "Risers",
    caption: () => "New nominations gaining fast",
  },
  leaders: {
    label: "Leaders",
    caption: () => "All-time vote leaders",
  },
};

const MODES: Mode[] = ["velocity", "risers", "leaders"];

// ─── NominationsTakingOff ─────────────────────────────────────────────────────

interface NominationsTakingOffProps {
  days: number;
}

export function NominationsTakingOff({ days }: NominationsTakingOffProps) {
  const [mode, setMode] = useState<Mode>("velocity");

  return (
    <section className="space-y-4">
      {/* Heading */}
      <div>
        <h2 className="text-lg font-semibold">Nominations Taking Off</h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          {TAB_META[mode].caption(days)}
        </p>
      </div>

      {/* Tabs */}
      <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
        <TabsList>
          {MODES.map((m) => (
            <TabsTrigger key={m} value={m}>
              {TAB_META[m].label}
            </TabsTrigger>
          ))}
        </TabsList>

        {MODES.map((m) => (
          <TabsContent key={m} value={m} className="mt-4">
            {/* Only the active tab mounts the SWR hook via ItemList */}
            {mode === m && <ItemList mode={m} days={days} />}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
