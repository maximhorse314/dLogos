/**
 * Minimal Server-Timing helper: mark phases inside a handler, then set the
 * header once. Shows up in browser devtools and `curl -D -`, so latency on a
 * deployed instance can be split per phase without any logging setup.
 */
export function createServerTiming() {
  const start = Date.now();
  let last = start;
  const parts: string[] = [];
  return {
    /** Records the time since the previous mark (or since creation). */
    mark(name: string) {
      const now = Date.now();
      parts.push(`${name};dur=${now - last}`);
      last = now;
    },
    /** Records a duration measured elsewhere (e.g. inside a service call). */
    add(name: string, ms: number | undefined) {
      if (typeof ms === "number") parts.push(`${name};dur=${Math.round(ms)}`);
    },
    header() {
      return [...parts, `total;dur=${Date.now() - start}`].join(", ");
    },
  };
}

export type ServerTiming = ReturnType<typeof createServerTiming>;
