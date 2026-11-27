import dynamic from "next/dynamic";

/**
 * The one code-split entry point for NominateModal. Its own tree (flow
 * steps, Stripe, TanStack queries) only matters once a caller actually opens
 * it — every caller that mounts it conditionally on an interaction (a vote
 * trigger, a "start a nomination" CTA) should import this instead of
 * `NominateModal` directly, so the flow's chunk is fetched on that
 * interaction rather than shipping with whatever page renders the trigger.
 *
 * Kept as one shared wrapper rather than a `dynamic()` call per call site so
 * the two current callers (useNominateFlow, useEngageQuickVote) can't drift —
 * a caller that needs the modal rendered eagerly for some other reason should
 * import `./NominateModal` directly instead of "fixing" this one.
 */
export const NominateModal = dynamic(
  () => import("@/components/nominate/NominateModal").then((m) => m.NominateModal),
  { ssr: false, loading: () => null },
);
