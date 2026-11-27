/**
 * An in-memory `resend_segments` for the Resend tests: the only table the segment cache reads and
 * writes (`select ... where key = ? limit 1`, `insert ... on conflict do nothing`). The SQL itself is
 * not under test here; the deprecated Resend module's queries are the ones `segments.ts` spells out.
 */
export function fakeSegmentsDb(seed: Record<string, string> = {}) {
  const state = new Map<string, string>(Object.entries(seed));
  let lastKey = "";
  const db = {
    state,
    select: () => ({
      from: () => ({
        where: (cond: unknown) => {
          lastKey = keyOf(cond);
          return { limit: async () => (state.has(lastKey) ? [{ id: state.get(lastKey) }] : []) };
        },
      }),
    }),
    insert: () => ({
      values: (row: { key: string; resendSegmentId: string }) => ({
        onConflictDoNothing: async () => {
          if (!state.has(row.key)) state.set(row.key, row.resendSegmentId);
        },
      }),
    }),
  };
  return db as typeof db & Record<string, never>;
}

/** The key a Drizzle `eq(resendSegments.key, value)` compares against (its bound parameter). */
function keyOf(cond: unknown): string {
  const chunks = (cond as { queryChunks?: unknown[] })?.queryChunks ?? [];
  const param = chunks.find((c) => c !== null && typeof c === "object" && "encoder" in c) as { value?: unknown } | undefined;
  return typeof param?.value === "string" ? param.value : "";
}
