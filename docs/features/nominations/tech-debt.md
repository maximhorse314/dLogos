# Nominations: tech debt

## [S3][refactor] The page's supporter lists are a second signature list (2026-10-16)

What: `services/nominations/sections.ts` `signatureSlice` (the sections bundle's supporters and
`listSupporters`, the Supporters tabs) lists a pair's signatures beside `services/votes` `listSignatures`,
the one list core. It stays because its rows carry the private signer's id for the money flags and the
bundle's JSON shape. Fix: give `listSignatures` the flags (the signer id kept server-side, never in the
projection) and make both supporter reads its variants.

## [S3][perf] Two cache entries for the same read behind a swap (2026-10-16)

What: `actionsUseGuard.test.ts` sees `callService` only in the action's own file, so the `/podcasts`
grid swap (`(index)/_lib/sectionActions.tsx` `swapPool`) and the trending slides
(`recentVotesActions.tsx`) cache their read beside the page's (`(index)/_lib/loaders.ts`,
`gapLoaders.ts`): the same query fills twice per lifetime, and a swap can show a newer snapshot than the
first paint. Fix: let the test follow an imported cached read, then call the page's one.

## [S3][bug] Trending nominees can show a hidden pair (2026-10-16)

What: `listRecentlyVotedNominations` (the nomination page's carousel) groups the newest signatures without
`notHidden`, as the supabase-js read it replaced did. Fix: filter the scan with `notHidden`.

## [S3][cleanup] Hidden pairs still post-filtered for RPC and search reads (2026-10-16)

What: `app/_shared/lib/hiddenNominations.ts` (over `nominations.listHiddenPairs`, matching by profile id or
slug) still drops hidden pairs after the frozen pledge reads and Spin's built pool, which SQL cannot filter.
Fix: delete it once those reads are Drizzle (`notHidden`), with the money PR's pledge reads.

## [S4][cleanup] Legacy social-feed context reads the deprecated RPC (2026-10-16)

What: `lib/social-feed/{buildMomentContext,momentCards}.ts` (reached only from the to-port admin
`social-feed/draft`) read `get_podcast_nomination_votes`. Fix: move them to `legacy/to-port` with their
admin route, or onto `nominations.getNominationCounts` when the hub ports it.
