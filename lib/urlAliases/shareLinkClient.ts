// lib/urlAliases/shareLinkClient.ts
//
// ONE client-side cache of share links, read by `useShare` (the URL it shares)
// and seeded by the vote chokepoint. Module-level on purpose: the vote path
// runs outside React, so a React state copy would be a second copy of the same
// fact. Reads go through one batched Server Action (`getShareLinksAction`).

import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { getShareLinksAction } from "@/app/_shared/share/shareLinkActions";
import { shareLinkKey, type ShareLink } from "./shareLink";

/** A card grid asks at most once a minute. */
const TTL_MS = 60_000;
/** Long enough to gather every share button one render mounts. */
const BATCH_MS = 10;
const MAX_BATCH = 50;

interface Entry {
  at: number;
  link: ShareLink | null;
}

const store = new Map<string, Entry>();
const listeners = new Set<() => void>();
const pending = new Set<string>();
const inflight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function emit(): void {
  listeners.forEach((l) => l());
}

export function subscribeShareLinks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The cached link: null when known to have none, undefined when not known. */
export function readShareLink(key: string): ShareLink | null | undefined {
  return store.get(key)?.link;
}

function put(key: string, link: ShareLink | null): void {
  store.set(key, { at: Date.now(), link });
}

export function primeShareLink(ref: ShareEntityRef, link: ShareLink | null): void {
  const key = shareLinkKey(ref);
  if (!key) return;
  put(key, link);
  emit();
}

/** A link just changed: forget every cached answer. */
export function invalidateShareLinkCache(): void {
  store.clear();
  emit();
}

async function fetchBatch(keys: string[]): Promise<Record<string, ShareLink | null> | null> {
  try {
    const reply = await getShareLinksAction({ keys });
    return reply.success ? reply.data.links : null;
  } catch {
    return null;
  }
}

function flush(): void {
  timer = null;
  const keys = Array.from(pending);
  pending.clear();
  for (let i = 0; i < keys.length; i += MAX_BATCH) {
    const chunk = keys.slice(i, i + MAX_BATCH);
    chunk.forEach((k) => inflight.add(k));
    void fetchBatch(chunk).then((links) => {
      chunk.forEach((k) => inflight.delete(k));
      // A failed read caches nothing: the next render asks again.
      if (!links) return;
      chunk.forEach((k) => put(k, links[k] ?? null));
      emit();
    });
  }
}

/** Ask for a ref's link; coalesced with every other ask in the same tick. */
export function requestShareLink(ref: ShareEntityRef): void {
  if (typeof window === "undefined") return;
  const key = shareLinkKey(ref);
  if (!key || pending.has(key) || inflight.has(key)) return;
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return;
  pending.add(key);
  if (!timer) timer = setTimeout(flush, BATCH_MS);
}

/** Tests only: forget everything, including a scheduled batch. */
export function __resetShareLinkClient(): void {
  store.clear();
  pending.clear();
  inflight.clear();
  if (timer) clearTimeout(timer);
  timer = null;
}
