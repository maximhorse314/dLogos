import type { ReactPromise } from "react";
import type { Mark } from "./PickerStage";

/*
 * THE PICKER'S BROWSER READS, KEYED BY THEIR INPUTS (page.md §5: a small cache outside render).
 *
 * Each read is one Server Action call (`_lib/pickerActions.ts`), made once per key and kept (the
 * pair's live part until the picker unmounts, `forget`), so Back to a rail or a pair shows it
 * again with no request; or the page's own answer for its URL's pair, seeded under the same key
 * (`seed`, from `PublishPickerAnswer`), so it is never asked. The call starts on a
 * microtask, never inside a render (a Server Action dispatches to the router). A read never
 * rejects: a failed call answers its fallback. A settled read carries React's own thenable
 * fields, so `use()` reads it without suspending, and the picker re-renders on every settle
 * (`subscribe` / `version`) to read the ones it needs as values (a socket's mark).
 */

export type Read<T> = ReactPromise<T>;

const reads = new Map<string, Read<unknown>>();
const listeners = new Set<() => void>();
let settledCount = 0;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes whenever a read settles. */
export const version = () => settledCount;

export function read<T>(key: string, run: () => Promise<T>, fallback: T): Read<T> {
  let entry = reads.get(key) as Read<T> | undefined;
  if (!entry) {
    const started: Promise<T> = Promise.resolve()
      .then(run)
      .catch((error: unknown) => {
        console.error("[nominate] picker read failed", key, error);
        return fallback;
      })
      .then((value) => {
        Object.assign(started, { status: "fulfilled", value });
        settledCount += 1;
        listeners.forEach((listener) => listener());
        return value;
      });
    entry = started as Read<T>;
    reads.set(key, entry);
  }
  return entry;
}

/**
 * A read the server already answered (the page's holes for its URL, `PublishPickerAnswer`):
 * settled at once under `key`, replacing any read there, so nothing asks it again.
 */
export function seed<T>(key: string, value: T): void {
  const entry = Promise.resolve(value) as Read<T>;
  Object.assign(entry, { status: "fulfilled", value });
  reads.set(key, entry);
  settledCount += 1;
  listeners.forEach((listener) => listener());
}

/* The keys, one place for the picker's asks and the page's answer. A pair's reads (and the
   page's answer) share the `pair:` prefix, so they are dropped together when the picker unmounts. */
export const pairKey = (pairQuery: string) => `pair:${pairQuery}`;
export const marksKey = (guest: string | null, podcast: string | null) => `marks:${guest ?? ""}:${podcast ?? ""}`;
/** The page's own answer for the URL it was served for (null: its holes could not read it). */
export const servedKey = (pairQuery: string) => `pair:served:${pairQuery}`;

/** Drops the reads whose key starts with `prefix`: the next ask reads again. */
export function forget(prefix: string): void {
  for (const key of Array.from(reads.keys())) if (key.startsWith(prefix)) reads.delete(key);
}

/** A read already made under `key`, or undefined (never starts one). */
export const peek = <T>(key: string) => reads.get(key) as Read<T> | undefined;

/** The value of a settled read; undefined while it is on its way. */
export const valueOf = <T>(entry: Read<T> | null | undefined): T | undefined => (entry?.status === "fulfilled" ? entry.value : undefined);

/* The marks of the fan's own picks (a tapped tile, a search result, a web person, a Shuffle's
   landing), so the socket keeps them when the list they came from is gone (a cleared search, Back). */
const picked = new Map<string, Mark>();

export const rememberMark = (side: "speaker" | "show", mark: Mark, key = mark.key) => picked.set(`${side}:${key}`, mark);

export const recallMark = (side: "speaker" | "show", key: string) => picked.get(`${side}:${key}`);
