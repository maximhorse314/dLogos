import { useEffect, useRef, useState } from "react";
import type { Topic } from "@/interfaces/podcast";

export interface AutoSeedSuggestion {
  text: string;
  type: "topic" | "question";
}

export interface AutoSeedResult {
  suggestions: AutoSeedSuggestion[];
  /**
   * "New content should now exist — refetch your list." That is how consumers read it
   * (ShapeDiscussionSection and StepShape revalidate on it; AskStepContent reports
   * topic engagement), so it now arrives on the DELAYED re-notify rather than on the
   * initial response, because generation is asynchronous. It is false on the initial
   * response of a queued generation, since nothing has been written yet at that point.
   */
  seeded: boolean;
  /** True when AI topics already existed and came back in `suggestions`. */
  alreadySeeded: boolean;
  /** True when generation was accepted and is running in the background. Content will
   *  appear on a later revalidate, which this hook schedules itself. */
  queued: boolean;
}

interface UseAutoSeedMissingInfoOptions {
  /** Absent for the speaker-only scope (no podcast pairing at all) — see `profileId`. */
  podcastId?: string;
  /**
   * The speaker's profile id, for the speaker-only scope: no `podcastId`, no topics
   * (there's no standalone-speaker topics concept), just "does this profile have a
   * category and a tag yet". When `podcastId` is present this is unused — the
   * nomination scope resolves its own profile id server-side from `speakerXHandle`.
   */
  profileId?: string;
  speakerXHandle?: string | null;
  podcastName?: string;
  guestName?: string;
  hook?: string;
  whyThisMatters?: string;
  /** Topics already loaded for this podcast/speaker — used to skip the API
   *  call entirely when an AI-source topic is already present. Combine
   *  statements + questions and pass the merged array. */
  existingTopics: Pick<Topic, "source" | "speaker_x_handle">[];
  /** Block the seed call until the existing-topics fetch has completed —
   *  otherwise an empty initial array would falsely look "no AI topics yet". */
  isLoadingExisting: boolean;
  /**
   * The caller's own read on whether this podcast/speaker/nomination already has at
   * least one category and one tag, computed from data it already has in props (no
   * extra fetch). Defaults to `true` ("nothing to check, don't bother calling") so
   * callers that don't care about taxonomy (StepShape, AskStepContent) are unaffected.
   * When `false`, the hook fires even if an AI topic already exists — the server does
   * its own authoritative check and only asks ops-runner to seed what's actually
   * missing, so this is purely an optimization to avoid a wasted request once a page
   * already knows there's nothing left to do.
   */
  taxonomyLikelySatisfied?: boolean;
  /** Called after the API responds successfully. `seeded` and `alreadySeeded`
   *  let the caller decide whether to revalidate its list. */
  onResolved?: (result: AutoSeedResult) => void;
  /** Disable the hook entirely (e.g. wait for a parent flag). Default: true. */
  enabled?: boolean;
}

const MAX_RETRIES = 3; // user requirement: at most 3 retries on failure
const RETRY_BASE_DELAY_MS = 1000; // 1s, 2s, 4s

// When generation is queued, re-notify the caller at these offsets so its list
// refetches as the rows land. Spread wide enough to cover a slow multi-section
// generation without hammering: a section is one LLM call plus a write.
const REVALIDATE_DELAYS_MS = [4000, 12000, 25000];

function normalizeHandle(h?: string | null): string | null {
  if (!h) return null;
  return h.startsWith("@") ? h.toLowerCase() : `@${h.toLowerCase()}`;
}

export interface UseAutoSeedMissingInfoReturn {
  /** True while the seed network request is in flight (including retries).
   *  False once the API resolves OR when the hook decides not to fire because
   *  everything it checked for already exists. Useful for skeleton UI. */
  isSeeding: boolean;
}

/**
 * Fires POST /api/v2/autoseed exactly once per component instance (enforced via ref,
 * so React strict mode and rapid re-renders cannot double-fire), but only when there's
 * a reason to believe something required is missing: no AI-source topic yet for this
 * (podcast, speaker) pair, OR `taxonomyLikelySatisfied` is false. On failure it retries
 * up to MAX_RETRIES times with exponential backoff.
 *
 * Generalized from the topics-only useAiTopicSeed: the server (app/api/v2/autoseed)
 * decides authoritatively what's actually missing (topics, categories, tags) and seeds
 * only that, in one combined request — this hook's job is just the client-side "is it
 * worth calling at all" optimization, using data callers already have.
 */
export function useAutoSeedMissingInfo({
  podcastId,
  profileId,
  speakerXHandle,
  podcastName,
  guestName,
  hook,
  whyThisMatters,
  existingTopics,
  isLoadingExisting,
  taxonomyLikelySatisfied = true,
  onResolved,
  enabled = true,
}: UseAutoSeedMissingInfoOptions): UseAutoSeedMissingInfoReturn {
  // Tracks the in-flight (or completed) seed promise. While this ref is
  // populated we never fire again - If every
  // retry fails we clear the ref so a future remount can try again.
  const seedPromiseRef = useRef<Promise<void> | null>(null);
  // Pending revalidation timers from a queued generation. Held in a ref so unmount can
  // clear them: they fire onResolved, which typically calls an SWR mutate, and firing
  // that after the consumer has gone is a wasted request at best.
  const revalidateTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [isSeeding, setIsSeeding] = useState(false);

  // Latest onResolved callback — captured in a ref so we don't re-fire the
  // effect every time the parent passes a new function reference.
  const onResolvedRef = useRef(onResolved);
  useEffect(() => {
    onResolvedRef.current = onResolved;
  }, [onResolved]);

  useEffect(() => {
    if (!enabled) return;
    if (!podcastId && !profileId) return;
    if (isLoadingExisting) return;
    if (seedPromiseRef.current) return;

    const normalized = normalizeHandle(speakerXHandle);
    // Topics only apply when there's a podcast pairing — the speaker-only scope
    // (podcastId absent) has no standalone-speaker topics concept, so it's never
    // "missing" a topic; taxonomy is the only thing that can gate it.
    const topicsApplicable = !!podcastId;
    const hasAiTopic =
      topicsApplicable &&
      existingTopics.some((t) => {
        if (t.source !== "ai") return false;
        const topicHandle = (t.speaker_x_handle || "").toLowerCase() || null;
        return normalized ? topicHandle === normalized : topicHandle === null;
      });

    if ((!topicsApplicable || hasAiTopic) && taxonomyLikelySatisfied) {
      // Nothing this hook checks for looks missing — record a resolved promise so we
      // never re-check for the life of this component instance.
      seedPromiseRef.current = Promise.resolve();
      return;
    }

    const seed = async (): Promise<void> => {
      let lastError: unknown = null;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          const res = await fetch("/api/v2/autoseed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              podcastId,
              profileId,
              speakerXHandle: normalized ?? undefined,
              podcastName,
              guestName,
              hook,
              whyThisMatters,
            }),
          });

          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          if (!json?.success) throw new Error(json?.error || "Seed failed");

          const data = json.data ?? {};
          const resolved: AutoSeedResult = {
            suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
            seeded: !!data.seeded,
            alreadySeeded: !!data.alreadySeeded,
            queued: !!data.queued,
          };
          onResolvedRef.current?.(resolved);

          // Generation is asynchronous now, so the content does not exist yet when this
          // resolves. Re-notify on a backoff so the caller's revalidation picks it up
          // as it lands. Deliberately a few fixed checks rather than polling a job
          // endpoint: the caller already knows how to refetch its own list, and a page
          // view should not hold a connection open waiting on an LLM.
          if (resolved.queued) {
            for (const delay of REVALIDATE_DELAYS_MS) {
              const timer = setTimeout(() => {
                // seeded:true is the signal consumers act on — it is what makes them
                // refetch. Emitting the original (false) here would leave every surface
                // showing nothing new until some unrelated revalidation happened to run,
                // which is the whole behaviour this hook exists to drive.
                onResolvedRef.current?.({ suggestions: [], seeded: true, alreadySeeded: false, queued: false });
              }, delay);
              revalidateTimersRef.current.push(timer);
            }
          }
          return;
        } catch (err) {
          lastError = err;
          if (attempt < MAX_RETRIES) {
            const delay = RETRY_BASE_DELAY_MS * 2 ** attempt;
            await new Promise((r) => setTimeout(r, delay));
          }
        }
      }
      throw lastError instanceof Error ? lastError : new Error("Seed failed");
    };

    setIsSeeding(true);
    seedPromiseRef.current = seed()
      .catch(() => {
        // All retries exhausted — clear the ref so a future remount can retry.
        seedPromiseRef.current = null;
      })
      .finally(() => {
        setIsSeeding(false);
      });

    return () => {
      // Drop any queued revalidations. setTimeout (not rAF) is deliberate: a background
      // tab throttles timers but still fires them, whereas rAF would never run and the
      // content would silently never appear (see the g50 family of bugs).
      revalidateTimersRef.current.forEach(clearTimeout);
      revalidateTimersRef.current = [];
    };
    // existingTopics intentionally omitted from deps — its identity churns on
    // every parent render and we already snapshot the relevant condition above
    // before setting the ref. Re-running the effect would only repeat the same
    // ref-guarded check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    enabled,
    podcastId,
    profileId,
    speakerXHandle,
    podcastName,
    guestName,
    hook,
    whyThisMatters,
    isLoadingExisting,
    taxonomyLikelySatisfied,
  ]);

  return { isSeeding };
}
