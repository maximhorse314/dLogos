// components/admin/hub/useHubQueries.ts
"use client";
import { useEffect, useRef, useState } from "react";
import { peekResource, refreshResource, refreshWhere, setResource, useResource, type HubReadable } from "./data/hubResource";
import { useHubData } from "./HubDataSourceContext";
import type { HubCatalystInviteInput, HubCauseInput, HubManager, HubMilestoneView, HubPost } from "./types";

/**
 * The hub's reads and writes, over its data source (the Server Actions, `data/live.ts`; fixtures in
 * the mock): reads are `HubReadable`s from the hub's read cache (`data/hubResource.ts`), rendered by
 * `HubRead` (`use` inside `<Suspense>`); writes re-read what they changed. No client data library
 * (CLAUDE.md §3 rule 8).
 */

/**
 * When the hub re-reads the page after a post: TWICE, not once.
 *
 * Posting is queued: the action answers with a job id, and the worker writes the row a few seconds
 * later. Re-reading straight away would wipe the placeholder and read a history that does not carry
 * the post yet, so the admin would click Post and watch nothing happen. 6s is the common case; the
 * SECOND read exists because 6s is a guess about somebody else's machine (a busy worker, a slow media
 * upload to X, a cold droplet). Bounded at two on purpose: this is a placeholder-replacement nudge,
 * not a poll; a post the worker has not written by 20s has genuinely failed or is stuck, and the
 * history's own status column says so.
 */
const POST_SETTLE_MS = [6_000, 20_000];

const keyOf = (entityKey: string, what: string) => `${entityKey}:${what}`;

function useEntityRead<T>(what: string, load: () => Promise<T>): HubReadable<T> {
  const { entity } = useHubData();
  return useResource(keyOf(entity.key, what), load);
}

export function useHubOverview() {
  const { source, entity } = useHubData();
  return useEntityRead("overview", () => source.overview(entity));
}
export function useHubSeeding() {
  const { source, entity } = useHubData();
  return useEntityRead("seeding", () => source.seeding(entity));
}
export function useHubCards() {
  const { source, entity } = useHubData();
  return useEntityRead("cards", () => source.cards(entity));
}
export function useHubMilestones() {
  const { source, entity } = useHubData();
  return useEntityRead("milestones", () => source.milestones(entity));
}
export function useHubNotes() {
  const { source, entity } = useHubData();
  return useEntityRead("notes", () => source.notes(entity));
}
export function useHubLinks() {
  const { source, entity } = useHubData();
  return useEntityRead("links", () => source.links(entity));
}
export function useHubManagers() {
  const { source, entity } = useHubData();
  return useEntityRead("managers", () => source.managers(entity));
}
/** Nomination entities only: the section that reads it is hidden everywhere else (access.ts). */
export function useHubCauses() {
  const { source, entity } = useHubData();
  return useEntityRead("causes", () => source.causes(entity));
}
export function useHubCauseOrganizations() {
  const { source } = useHubData();
  return useResource("hub:causeOrganizations", () => source.causeOrganizations());
}
/** Nomination entities only: the section that reads it is hidden everywhere else (access.ts). */
export function useHubCatalysts() {
  const { source, entity } = useHubData();
  return useEntityRead("catalysts", () => source.catalysts(entity));
}

type WriteOptions<R> = { onSuccess?: (result: R) => unknown; onError?: (error: unknown) => unknown };

/** A write's call with its pending flag and argument; `settle` re-reads what it changed, success or failure. */
function useHubWrite<A, R>(run: (arg: A) => Promise<R>, settle: () => unknown, hooks: { before?: (arg: A) => Promise<() => void> | void } = {}) {
  const [inFlight, setInFlight] = useState(0);
  const [variables, setVariables] = useState<A | undefined>(undefined);
  const mutateAsync = async (arg: A): Promise<R> => {
    setInFlight((n) => n + 1);
    setVariables(arg);
    const rollback = await hooks.before?.(arg);
    try {
      return await run(arg);
    } catch (error) {
      rollback?.();
      throw error;
    } finally {
      setInFlight((n) => n - 1);
      void settle();
    }
  };
  const mutate = (arg: A, options: WriteOptions<R> = {}) => {
    mutateAsync(arg).then(options.onSuccess, options.onError);
  };
  return { mutate, mutateAsync, isPending: inFlight > 0, variables };
}

/**
 * Fill a slot, change a slot's Chosen by, or remove a cause. NOT optimistic, unlike the managers
 * list: the action decides the answers the list shows (frozen, eligible, which slot a replace landed
 * in), so a guessed row would claim what only the server knows. The list is re-read either way.
 */
export function useHubCauseMutation() {
  const { source, entity } = useHubData();
  return useHubWrite(
    (op: { kind: "save"; input: HubCauseInput } | { kind: "remove"; causeId: string }) =>
      op.kind === "save" ? source.saveCause(entity, op.input) : source.removeCause(entity, op.causeId),
    () => refreshResource(keyOf(entity.key, "causes")).catch(() => undefined),
  );
}

/**
 * Invite, mark as championing, or remove. NOT optimistic: the action decides what a row becomes (an
 * invite reads the post and may reuse an existing row). The list is re-read either way.
 */
export function useHubCatalystMutation() {
  const { source, entity } = useHubData();
  return useHubWrite(
    async (
      op:
        | { kind: "invite"; input: HubCatalystInviteInput }
        | { kind: "champion"; catalystId: string; champion: boolean }
        | { kind: "remove"; catalystId: string },
    ) => {
      if (op.kind === "invite") return { invite: await source.inviteCatalyst(entity, op.input), message: null };
      if (op.kind === "champion") return { invite: null, message: await source.setCatalystChampion(entity, op.catalystId, op.champion) };
      return { invite: null, message: await source.removeCatalyst(entity, op.catalystId) };
    },
    () => refreshResource(keyOf(entity.key, "catalysts")).catch(() => undefined),
  );
}

/**
 * Add or remove a manager, optimistic-first: the list changes at once, rolls back if the action
 * refuses, and is re-read either way. Resolves with the action's sentence for the toast.
 */
export function useHubManagerMutation(action: "add" | "remove") {
  const { source, entity } = useHubData();
  const key = keyOf(entity.key, "managers");
  return useHubWrite(
    (email: string) => (action === "add" ? source.addManager(entity, email) : source.removeManager(entity, email)),
    () => refreshResource(key).catch(() => undefined),
    {
      before: async (email: string) => {
        const old = (await peekResource<HubManager[]>(key)) ?? [];
        const normalized = email.trim().toLowerCase();
        setResource<HubManager[]>(
          key,
          action === "add"
            ? [...old, { id: `pending-${normalized}`, email: normalized, addedByEmail: "", createdAt: new Date().toISOString() }]
            : old.filter((m) => m.email !== normalized),
        );
        return () => setResource(key, old);
      },
    },
  );
}

/**
 * Put the row a post just queued at the top of the history, then re-read once (and again, later)
 * when the worker has had time to write the real one. The placeholder carries status `posting`,
 * which is what the worker itself writes first, so it claims nothing beyond "this is on its way".
 */
export function useHubPrependPost() {
  const { entity } = useHubData();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // A modal that closes must not leave a re-read armed against a page nobody is reading.
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  return (post: HubPost) => {
    const key = keyOf(entity.key, "milestones");
    void peekResource<HubMilestoneView>(key).then((old) => {
      if (old) setResource<HubMilestoneView>(key, { ...old, history: [post, ...old.history] });
    });
    for (const delay of POST_SETTLE_MS) {
      timers.current.push(setTimeout(() => void refreshWhere((k) => k.startsWith(`${entity.key}:`)), delay));
    }
  };
}

/** Re-read everything the hub holds for this entity (writes call this once they settle). */
export function useInvalidateHub() {
  const { entity } = useHubData();
  return () => refreshWhere((k) => k.startsWith(`${entity.key}:`));
}
