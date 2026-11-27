import { connection } from "next/server";
import { rethrowNextErrors } from "./loaderUtils";
import { timedQuery } from "./timing";

/**
 * A page built at deploy: its reads land in the static HTML until the next deploy, so a read that
 * fails while building must not bake an empty section in. `read` is a `"use cache"` read whose body
 * is `nullOnFailure` (`./loaderUtils`): a failure comes back as `null` held for seconds, which the
 * build leaves as a per-request hole (the section's skeleton) instead of failing the page; at
 * request time `null` is the empty shape. A read that still throws logs, then `connection()` makes
 * the section a per-request hole that reads again; a second failure is the empty shape.
 */
export function createDeployRead(tag: string) {
  return async function deployRead<T>(label: string, read: () => Promise<T | null>, empty: T): Promise<T> {
    try {
      return (await timedQuery(label, read(), { page: tag })) ?? empty;
    } catch (error) {
      rethrowNextErrors(error);
      console.error(`[${tag}] ${label} failed; reading per request`, error);
    }
    await connection();
    try {
      return (await timedQuery(`${label}:retry`, read(), { page: tag })) ?? empty;
    } catch (error) {
      rethrowNextErrors(error);
      console.error(`[${tag}] ${label} failed`, error);
      return empty;
    }
  };
}
