// components/admin/podcastIndex/PodcastIndexAdminSection.tsx
// Admin → Podcast index (spec §8.5). P3 carries the three review panes;
// health, tracked shows, appearances and settings arrive with their phases.
import { useState } from "react";
import { HostSuggestionsPane } from "./HostSuggestionsPane";
import { IdentityReviewPane } from "./IdentityReviewPane";
import { SpeakerReviewPane } from "./SpeakerReviewPane";

const PANES = [
  { id: "speakers", label: "Speakers" },
  { id: "identities", label: "Identities" },
  { id: "hosts", label: "Hosts" },
] as const;
type PaneId = (typeof PANES)[number]["id"];

export function PodcastIndexAdminSection() {
  const [pane, setPane] = useState<PaneId>("speakers");
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Podcast index review" className="flex gap-2">
        {PANES.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={pane === p.id}
            onClick={() => setPane(p.id)}
            className={`rounded-full px-4 py-2 text-sm font-medium ${pane === p.id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {pane === "speakers" && <SpeakerReviewPane />}
      {pane === "identities" && <IdentityReviewPane />}
      {pane === "hosts" && <HostSuggestionsPane />}
    </div>
  );
}

/** Loading, error and empty states shared by the panes. */
export function PaneState({ isLoading, error, empty, emptyText }: { isLoading: boolean; error: unknown; empty: boolean; emptyText: string }) {
  if (isLoading) return <p className="text-sm text-slate-500">Loading.</p>;
  if (error) return <p className="text-sm text-red-600">{error instanceof Error ? error.message : "That did not load."}</p>;
  if (empty) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return null;
}
