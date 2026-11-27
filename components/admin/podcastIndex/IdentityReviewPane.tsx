// components/admin/podcastIndex/IdentityReviewPane.tsx
// Review: identities. The web search confirmed a real person who matches the
// episode, but dLogos profiles already carry that exact name: pick one, or
// create a separate profile.
import { toast } from "sonner";
import { useIdentityAction, useIdentityReview } from "@/hooks/queries/usePodcastIndexReview";
import type { IdentityAction } from "@/schemas/podcastIndexReview";
import { PaneState } from "./PodcastIndexAdminSection";

export function IdentityReviewPane() {
  const review = useIdentityReview();
  const act = useIdentityAction();
  const decide = (rowId: string, action: IdentityAction) =>
    act.mutate({ rowId, action }, { onSuccess: (env) => toast.success(env.message ?? "Saved."), onError: (e) => toast.error(e instanceof Error ? e.message : "That did not go through.") });
  const groups = review.data ?? [];
  return (
    <div className="space-y-3">
      <PaneState isLoading={review.isLoading} error={review.error} empty={groups.length === 0} emptyText="No identities to review." />
      {groups.map((g) => (
        <div key={g.row_id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <p className="font-medium">{g.name}</p>
          <p className="text-sm text-slate-500">
            {g.podcast_name}, {g.episode_title}
            {g.descriptor ? `. ${g.descriptor}` : ""}
          </p>
          {g.person && (
            <p className="mt-2 text-sm">
              Web search: {g.person.headline}{" "}
              {g.person.profiles.map((p) => (
                <a key={p.url} href={p.url} target="_blank" rel="noreferrer" className="ml-2 underline">
                  {p.platform}
                </a>
              ))}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {g.existing.map((c) => (
              <button key={c.profile_id} onClick={() => decide(g.row_id, { action: "link", profile_id: c.profile_id })} className="rounded-lg border px-3 py-1 text-sm">
                It is {c.name || c.slug}
              </button>
            ))}
            {g.person && (
              <button onClick={() => decide(g.row_id, { action: "create" })} className="rounded-lg border px-3 py-1 text-sm">
                Create a separate profile
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
