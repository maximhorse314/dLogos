import { defineConfig } from "drizzle-kit";

/**
 * Introspection only: `npm run db:schema` pulls the migrated database into `db/schema.ts`.
 * Supabase SQL migrations own the schema; never `drizzle-kit generate`, `migrate` or `push`
 * (docs/playbooks/services.md §3).
 */
export default defineConfig({
  dialect: "postgresql",
  out: "./db/.introspect",
  schemaFilter: ["public"],
  introspect: { casing: "camel" },
  dbCredentials: {
    url: process.env.DRIZZLE_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  },
});
