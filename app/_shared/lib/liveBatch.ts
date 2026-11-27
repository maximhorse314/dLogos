import { cache } from "react";

/**
 * A request-scoped batcher for live holes (a DataLoader without the dependency). Every card on a
 * page has its own hole for its count, and the holes resume together; each asks for its key, and
 * the keys asked in the same tick become one read. `cache()` scopes the queue to the request, so
 * nothing is shared between visitors. The holes carry only their own key, never the page's list
 * (a list per hole would be serialized into every postponed hole).
 */
export function liveBatch<K, V>(keyOf: (key: K) => string, read: (keys: K[]) => Promise<Map<string, V>>) {
  const queue = cache(() => ({ pending: new Map<string, K>(), run: null as Promise<Map<string, V>> | null }));
  return async (key: K): Promise<V | undefined> => {
    const state = queue();
    state.pending.set(keyOf(key), key);
    const run = (state.run ??= new Promise<Map<string, V>>((resolve, reject) => {
      setTimeout(() => {
        const keys = Array.from(state.pending.values());
        state.pending = new Map();
        state.run = null;
        read(keys).then(resolve, reject);
      }, 0);
    }));
    return (await run).get(keyOf(key));
  };
}
