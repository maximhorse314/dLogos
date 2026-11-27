// Jest tests run no SQL. Every `getDb()` (the app's `@/db/client`, which `callService` and ops-runner's
// own `src/db.ts` both use) answers a database that throws on first use, so a test that reaches a
// query by accident fails loudly instead of connecting somewhere. Database code is tested on PGlite
// (`npm run test:pglite`, node:test), where `getDb()` is real.
jest.mock("@/db/client", () => {
  const QUERY = new Set(["select", "selectDistinct", "selectDistinctOn", "insert", "update", "delete", "execute", "transaction", "query", "with", "$count", "$with", "refreshMaterializedView"]);
  const noDatabase = new Proxy(
    {},
    {
      // Only the query surface throws: jest itself inspects values it compares or prints.
      get(_target, prop) {
        if (typeof prop === "string" && QUERY.has(prop)) {
          throw new Error(`jest tests run no SQL (db.${prop}): mock the service, or write a PGlite test`);
        }
        return undefined;
      },
    },
  );
  return { getDb: async () => noDatabase, dbSchema: {} };
});
