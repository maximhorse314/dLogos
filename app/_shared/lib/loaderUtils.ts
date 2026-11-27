import { timedQuery } from "./timing";

/**
 * A page's read wrapper: logs `{label, ms, bytes}` under the page's tag and
 * degrades a failed read to its empty shape (logged), so one failing section
 * renders empty, never a 500 (app-router-migration.md §6 failure posture).
 */
export function createDegrade(tag: string) {
  return function degrade<T>(label: string, promise: Promise<T>, empty: T): Promise<T> {
    return timedQuery(label, promise, { page: tag }).catch((error: unknown) => {
      console.error(`[${tag}] ${label} failed`, error);
      return empty;
    });
  };
}

/** Next's control-flow errors pass through every boundary; the helpers live in `lib/errors/next.ts`. */
export { isPrerenderAbort, rethrowNextErrors } from "@/lib/errors/next";

/** An exact, case-insensitive `ilike` pattern for a PostgREST filter: the wildcards and the escape are escaped. */
export function likeLiteral(value: string): string {
  return value.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
}
