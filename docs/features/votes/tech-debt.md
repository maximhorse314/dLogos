# Votes: tech debt

## [S4][cleanup] `addVoteAsAdmin` has no caller (2026-10-30)

What: the hub's bulk tool still runs the legacy `/admin` "add voters" (`legacy/to-port/api/v2/add-voters.ts`
over `admin-legacy/lib/voteProcessing.ts`: supabase-js and an RPC), so `services/votes` `addVoteAsAdmin`
is used only by tests. Since the trigger went, the legacy path sends its own `vote.recorded` (source
`admin`). Fix: port "add voters" onto `addVoteAsAdmin` / `importVote`, with its `effects` sending
`vote.recorded`, then retire the legacy path.

## [S3][cleanup] The vote RPCs have no callers left (2026-10-16)

What: since ops-runner's campaign vote moved onto `services/votes` (`castPublicVote`), nothing calls
`create_nomination_signature` / `generate_nomination_invite_code` (the demo handlers and a legacy test
remain). Fix: drop both in a migration (preview branch first) with their demo handlers in
`mocks/demo/supabase/rpcs/`.

## [S4][cleanup] The X callback's email step is unreachable (2026-10-16)

What: when X shares no email, the resumed vote is the account's (`castVoteAction`, the identity
cookie): a shallow session going deep signs in under its own address and the vote resumes at once.
The email step remains only for a session with no address, which the deep X sign-in already
refuses ("X handle and email are required"); if reached, a vote that cannot be cast shows the
action's message and the pending vote is kept. Fix: delete the email step and its form.
