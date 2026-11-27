// components/admin/podcastIndex/SpeakerReviewPane.tsx
// Review: speakers. Ambiguous rows show their candidates side by side;
// unmatched names are grouped by show and name. Every decision applies to the
// whole group and, for a link, teaches an alias so it is not asked again.
import { useState } from "react";
import { toast } from "sonner";
import { useSpeakerAction, useSpeakerReview } from "@/hooks/queries/usePodcastIndexReview";
import type { SpeakerAction } from "@/schemas/podcastIndexReview";
import { PaneState } from "./PodcastIndexAdminSection";

const minutes = (ms: number | null) => (ms ? `${Math.round(ms / 60_000)} min` : "");

export function SpeakerReviewPane() {
  const review = useSpeakerReview();
  const act = useSpeakerAction();
  const [refs, setRefs] = useState<Record<string, string>>({});
  const decide = (rowId: string, action: SpeakerAction) =>
    act.mutate({ rowId, action }, { onSuccess: (env) => toast.success(env.message ?? "Saved."), onError: (e) => toast.error(e instanceof Error ? e.message : "That did not go through.") });

  const data = review.data;
  const empty = !data || (data.ambiguous.length === 0 && data.unmatched.length === 0);
  return (
    <div className="space-y-8">
      <PaneState isLoading={review.isLoading} error={review.error} empty={empty} emptyText="Nothing to review." />
      {data && data.ambiguous.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Too close to call</h3>
          {data.ambiguous.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="font-medium">{r.name}</p>
              <p className="text-sm text-slate-500">
                {r.role} on {r.podcast_name}, {r.episode_title} {minutes(r.speaking_ms)}
              </p>
              {r.evidence && <p className="mt-2 text-sm italic">“{r.evidence}”</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.candidates.map((c) => (
                  <button key={c.profile_id} onClick={() => decide(r.id, { action: "link", profile: c.profile_id })} className="rounded-lg border px-3 py-1 text-sm">
                    {c.name || c.slug} ({c.score.toFixed(2)})
                  </button>
                ))}
                <button onClick={() => decide(r.id, { action: "ignore" })} className="rounded-lg px-3 py-1 text-sm text-slate-500">
                  Neither
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {data && data.unmatched.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Names without a profile</h3>
          {data.unmatched.map((g) => (
            <div key={g.row_id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="font-medium">{g.name}</p>
              <p className="text-sm text-slate-500">
                {g.rows} {g.rows === 1 ? "episode" : "episodes"} on {g.podcast_name}
                {g.resolution === "not_found" ? ". The web search found nobody who fits." : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Profile for ${g.name}`}
                  placeholder="slug, profile link or id"
                  value={refs[g.row_id] ?? ""}
                  onChange={(e) => setRefs((m) => ({ ...m, [g.row_id]: e.target.value }))}
                  className="rounded-lg border px-3 py-1 text-sm"
                />
                <button disabled={!(refs[g.row_id] ?? "").trim()} onClick={() => decide(g.row_id, { action: "link", profile: (refs[g.row_id] ?? "").trim() })} className="rounded-lg border px-3 py-1 text-sm">
                  Link
                </button>
                <button onClick={() => decide(g.row_id, { action: "identify" })} className="rounded-lg border px-3 py-1 text-sm">
                  Identify
                </button>
                <button onClick={() => decide(g.row_id, { action: "not_a_person" })} className="rounded-lg px-3 py-1 text-sm text-slate-500">
                  Not a person
                </button>
                <button onClick={() => decide(g.row_id, { action: "ignore" })} className="rounded-lg px-3 py-1 text-sm text-slate-500">
                  Ignore
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
