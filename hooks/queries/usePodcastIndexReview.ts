// hooks/queries/usePodcastIndexReview.ts
// The /admin "Podcast index" review panes' data, over the Server Actions in
// app/_shared/admin/podcastIndexActions.ts (admin-only, the admin's access token
// through hubAction). TanStack Query is /admin's own (its AdminProviders). Every
// decision removes its row from the cache at once and puts it back if the action
// refuses.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hubAction, type HubEnvelope } from "@/components/admin/hub/data/hubFetch";
import {
  acceptHostSuggestionAction,
  createSpeakerFromIdentityAction,
  linkSpeakerGroupAction,
  markSpeakerGroupAction,
  podcastIndexHostSuggestionsAction,
  podcastIndexIdentityReviewAction,
  podcastIndexSpeakerReviewAction,
  sendSpeakerToIdentifyAction,
} from "@/app/_shared/admin/podcastIndexActions";
import { podcastIndexKeys } from "@/lib/queryKeys";
import type { AcceptHost, IdentityAction, SpeakerAction } from "@/schemas/podcastIndexReview";
import type { HostSuggestion, IdentityGroup, SpeakerReview } from "@/services/podcastIndex";

const STALE_MS = 30_000;

export function withoutSpeakerRow(review: SpeakerReview, rowId: string): SpeakerReview {
  return { ambiguous: review.ambiguous.filter((r) => r.id !== rowId), unmatched: review.unmatched.filter((g) => g.row_id !== rowId) };
}
export const withoutIdentity = (groups: IdentityGroup[], rowId: string) => groups.filter((g) => g.row_id !== rowId);
export const withoutHost = (list: HostSuggestion[], podcastId: string, profileId: string) =>
  list.filter((h) => !(h.podcast_id === podcastId && h.profile_id === profileId));

/** A Speakers-pane decision as the action that makes it. */
export function speakerDecision(rowId: string, action: SpeakerAction): Promise<HubEnvelope<unknown>> {
  switch (action.action) {
    case "link":
      return hubAction((token) => linkSpeakerGroupAction(token, { rowId, profile: action.profile, surface: "speakers" }));
    case "identify":
      return hubAction((token) => sendSpeakerToIdentifyAction(token, { rowId }));
    default:
      return hubAction((token) => markSpeakerGroupAction(token, { rowId, mark: action.action }));
  }
}

/** An Identities-pane decision as the action that makes it. */
export function identityDecision(rowId: string, action: IdentityAction): Promise<HubEnvelope<unknown>> {
  return action.action === "link"
    ? hubAction((token) => linkSpeakerGroupAction(token, { rowId, profile: action.profile_id, surface: "identities" }))
    : hubAction((token) => createSpeakerFromIdentityAction(token, { rowId }));
}

export const useSpeakerReview = () =>
  useQuery({
    queryKey: podcastIndexKeys.speakers(),
    queryFn: async () => (await hubAction((token) => podcastIndexSpeakerReviewAction(token))).data,
    staleTime: STALE_MS,
  });
export const useIdentityReview = () =>
  useQuery({
    queryKey: podcastIndexKeys.identities(),
    queryFn: async () => (await hubAction((token) => podcastIndexIdentityReviewAction(token))).data,
    staleTime: STALE_MS,
  });
export const useHostSuggestions = () =>
  useQuery({
    queryKey: podcastIndexKeys.hosts(),
    queryFn: async () => (await hubAction((token) => podcastIndexHostSuggestionsAction(token))).data,
    staleTime: STALE_MS,
  });

export function useSpeakerAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rowId, action }: { rowId: string; action: SpeakerAction }) => speakerDecision(rowId, action),
    onMutate: async ({ rowId }) => {
      await qc.cancelQueries({ queryKey: podcastIndexKeys.speakers() });
      const previous = qc.getQueryData<SpeakerReview>(podcastIndexKeys.speakers());
      if (previous) qc.setQueryData(podcastIndexKeys.speakers(), withoutSpeakerRow(previous, rowId));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(podcastIndexKeys.speakers(), ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: podcastIndexKeys.all }),
  });
}

export function useIdentityAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rowId, action }: { rowId: string; action: IdentityAction }) => identityDecision(rowId, action),
    onMutate: async ({ rowId }) => {
      await qc.cancelQueries({ queryKey: podcastIndexKeys.identities() });
      const previous = qc.getQueryData<IdentityGroup[]>(podcastIndexKeys.identities());
      if (previous) qc.setQueryData(podcastIndexKeys.identities(), withoutIdentity(previous, rowId));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(podcastIndexKeys.identities(), ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: podcastIndexKeys.all }),
  });
}

export function useAcceptHost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AcceptHost) => hubAction((token) => acceptHostSuggestionAction(token, body)),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: podcastIndexKeys.hosts() });
      const previous = qc.getQueryData<HostSuggestion[]>(podcastIndexKeys.hosts());
      if (previous) qc.setQueryData(podcastIndexKeys.hosts(), withoutHost(previous, body.podcast_id, body.profile_id));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(podcastIndexKeys.hosts(), ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: podcastIndexKeys.hosts() }),
  });
}
