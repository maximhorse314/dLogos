// components/admin/podcastIndex/HostSuggestionsPane.tsx
// Review: hosts. People who speak at length on most of a show's recent
// episodes but are not in podcast_hosts. Accepting adds them; nothing does it
// automatically, because hosts decide what counts as guest-hosting.
import { toast } from "sonner";
import { useAcceptHost, useHostSuggestions } from "@/hooks/queries/usePodcastIndexReview";
import { PaneState } from "./PodcastIndexAdminSection";

export function HostSuggestionsPane() {
  const list = useHostSuggestions();
  const accept = useAcceptHost();
  const rows = list.data ?? [];
  return (
    <div className="space-y-3">
      <PaneState isLoading={list.isLoading} error={list.error} empty={rows.length === 0} emptyText="No host suggestions." />
      {rows.map((h) => (
        <div key={`${h.podcast_id}:${h.profile_id}`} className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div>
            <p className="font-medium">{h.name}</p>
            <p className="text-sm text-slate-500">
              Spoke at length in {h.episodes_with} of the last {h.episodes_checked} episodes of {h.podcast_name}.
            </p>
          </div>
          <button
            onClick={() =>
              accept.mutate(
                { podcast_id: h.podcast_id, profile_id: h.profile_id },
                { onSuccess: (env) => toast.success(env.message ?? "Saved."), onError: (e) => toast.error(e instanceof Error ? e.message : "That did not go through.") },
              )
            }
            className="rounded-lg border px-3 py-1 text-sm"
          >
            Add as host
          </button>
        </div>
      ))}
    </div>
  );
}
