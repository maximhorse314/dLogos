// Post-processing for `drizzle-kit pull` output (scripts/db-schema.mjs). Only what drizzle-kit 0.31
// still gets wrong on our schema, each one checked against its raw output (2026-10-15, draft PR #2505).
// Drop a fix-up once drizzle-kit fixes its bug (re-check on every drizzle-kit upgrade).
//
// 1. Foreign keys to Supabase's auth.users reference `users` without defining it, because only the
//    public schema is pulled (drizzle-orm#5979, open): they point at drizzle-orm's own `authUsers`
//    (drizzle-orm/supabase) under the name relations.ts expects.
// 2. Tables whose foreign keys reference each other (podcast_pledges <-> podcast_pledge_consents)
//    do not type-check (TS7022/TS7024; drizzle-orm#2993, fixed only in the v1 release candidate):
//    only the tables in such a cycle get an explicit return type on their constraints callback.
// 3. Index operator classes come back attached to the wrong columns, differently on each run
//    (drizzle-orm#5869, open; e.g. a uuid column with `text_ops`), which also breaks demo mode's
//    DDL. Every one we use is the type's default, so none is kept.

const TABLE = /^export const (\w+) = pgTable\(/;

/** The tables that sit on a foreign-key cycle (two or more tables referencing each other). */
function tablesOnCycles(blocks) {
  const refs = new Map();
  for (const block of blocks) {
    const name = block.match(TABLE)?.[1];
    if (!name) continue;
    const targets = new Set([...block.matchAll(/foreignColumns: \[(\w+)\./g)].map((m) => m[1]).filter((t) => t !== name && t !== "table"));
    refs.set(name, targets);
  }
  const onCycle = new Set();
  for (const start of refs.keys()) {
    const seen = new Set();
    const stack = [...(refs.get(start) ?? [])];
    while (stack.length) {
      const next = stack.pop();
      if (next === start) {
        onCycle.add(start);
        break;
      }
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(...(refs.get(next) ?? []));
    }
  }
  return onCycle;
}

export function fixSchema(text) {
  let out = text;

  // 1. auth.users -> drizzle-orm's authUsers.
  if (/foreignColumns: \[users\./.test(out) && !/\busersInAuth = authUsers\b/.test(out)) {
    out = out.replace(
      /^(import \{ sql \} from "drizzle-orm"\n)/m,
      "$1import { authUsers } from \"drizzle-orm/supabase\"\n\n/** Supabase Auth's users, as drizzle-orm defines them; the name relations.ts expects. */\nexport const usersInAuth = authUsers;\nconst users = authUsers;\n",
    );
  }

  // 2. An explicit constraints return type, only on tables in a foreign-key cycle.
  const blocks = out.split(/(?=^export const \w+ = pgTable\()/m);
  const cyclic = tablesOnCycles(blocks);
  if (cyclic.size) {
    out = blocks
      .map((block) => (cyclic.has(block.match(TABLE)?.[1]) ? block.replace("}, (table) => [", "}, (table): PgTableExtraConfigValue[] => [") : block))
      .join("");
    out = out.replace(/^(import \{[^}]*)\} from "drizzle-orm\/pg-core"/m, (all, head) =>
      head.includes("PgTableExtraConfigValue") ? all : `${head}, type PgTableExtraConfigValue } from "drizzle-orm/pg-core"`,
    );
  }

  // 3. No operator classes (all defaults).
  out = out.replace(/\.op\("\w+_ops"\)/g, "");
  return out;
}
