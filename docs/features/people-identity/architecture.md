# People identity: architecture

Status: rule in force since 2026-10-16 (the engineer's rule); existing violations are S1 debt
([audit](audit.md), [tech-debt.md](../../tech-debt.md)). Rule: CLAUDE.md §3 rule 17.

A person (a fan, a speaker, a host, a catalyst; a `user` or a `reserved` profile) is one `profiles`
row. They are **identified by their profile id** and **referenced by their profile slug**. Their X
handle is an attribute: their X account, nothing more.

## Design pillars

1. **Id inside, slug outside.** Joins, foreign keys, service inputs, map and React keys, analytics
   person props: `profiles.id` (`nominee_profile_id`, `speaker_profile_id`, …). URLs, links, route
   segments, cache-key arguments that must read as a page: `profiles.slug`.
2. **`x_handle` is read and shown, never matched.** It may be displayed, linked to x.com and copied
   onto a row as data. A profile is looked up *by* handle only where the handle itself comes from X:
   - the X sign-in (`services/auth/flows.ts`: the OAuth session proves it);
   - a catalyst claim (`services/catalysts/claim.ts`: the claimer's X session proves it);
   - votes imported from X posts (`services/votes/import.ts`; `services/votes` `countVotesByHandle` for the
     earlier-votes capture once an X sign-in proves the handle);
   - finding or creating the profile of an X account from X data (`services/catalysts/profiles.ts`,
     ops-runner `people/profileResolver.ts`, catalyst research);
   - X posts stored by their author's handle (`kol_moments`, `campaign_social_moments`, `tweets`).
3. **`username` is a legacy alias of a user account.** Never written for reserved or catalyst
   people; read only where an old `/profiles/<username>` link resolves to its slug
   (`app/(app)/profiles/[slug]/_lib/loaders.ts`, `services/profiles/address.ts`).
4. **Handles change, and many people have none.** A person who renames their X account, or an
   X-less nominee (`x_handle` NULL), must keep every vote, link and card. Only the id and the slug
   guarantee that.

## Roles

```mermaid
flowchart LR
  subgraph P["a profiles row"]
    ID[id<br/>identity]
    SLUG[slug<br/>reference]
    XH[x_handle<br/>X account attribute]
    UN[username<br/>legacy user alias]
  end
  ID --> J[joins, FKs, service inputs,<br/>map and React keys, analytics]
  SLUG --> U[URLs, links, route segments,<br/>cache-key arguments]
  XH --> D[display, x.com links]
  XH -. lookup only when the handle<br/>comes from X .-> X[X sign-in, catalyst claim,<br/>X vote import, X enrichment]
  UN -. read only .-> R[308 old /profiles/username<br/>to the slug]
```

## Core components

| Piece | File |
|---|---|
| The guard (`peopleByHandle`): queries matching on `x_handle` / `username`, `username` profile inserts | `scripts/boundaries.js` (`handleMatches`, `peopleScope`), ESLint `dlogos-boundaries/boundaries` (`eslint.config.mjs`) |
| Today's violations (shrink only) and the allowed lookups (each with its reason) | `eslint.allowlists.json` `peopleByHandle`, `peopleByHandleAllowed` |
| The test (stale entries, the full scan incl. ops-runner, the predicate) | `app/_shared/__tests__/boundaryAllowlists.test.ts` |
| Everything else the rule covers (URLs, keys, maps, analytics, schema) | [audit.md](audit.md) |

## Trade-offs, strengths, weaknesses

- **Strength:** the query half is build-enforced in both the app and ops-runner (ESLint does not lint
  ops-runner; the jest scan does), and the list only shrinks.
- **Weakness:** the guard is a text predicate. It sees supabase-js filters, PostgREST strings,
  Drizzle operators and raw SQL, not a handle carried through a variable into a URL, a map or an
  analytics prop; those are reviewed against the audit. A `username` written through a row built far
  from its insert is caught only when the file also inserts profiles.
- **Weakness:** the allow-list is per file, so a file with an allowed X-sourced lookup and a violation
  stays on the violation list until split.
- **Schema debt first:** several tables are keyed by `x_handle` with no profile id column, and the
  `update_profiles_username` trigger writes `username` for every new profile; their readers cannot
  convert before the migrations ([audit](audit.md) Table 4).

## Feedback and improvements

- Open decisions (D1 legacy handle URLs, D2 search, D3 the trigger): [audit.md](audit.md).
- When a file in `peopleByHandle` is converted, delete its entry in the same change (the test fails
  otherwise) and its rows in the audit.
