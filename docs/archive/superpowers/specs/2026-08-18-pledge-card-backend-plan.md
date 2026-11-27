# Pledge-card backend plan (2026-08-18)

Scope: what the approved PROPOSED comp in `prototypes/pledge-card-epic.html` (lines 1329–1497)
still needs from the server, after auditing what shipped this week. Frontend is being built
first against existing reads; this plan is only the residue.

Verified against: `lib/pledging/{beneficiary,enrichOrganization,copy,pledgingUi,gating}.ts`,
`pages/api/v2/podcasts/[id]/{beneficiary,pledge-stats,pledge-leaderboard,pledge-activity}.ts`,
`pages/api/v2/admin/pledges/organizations/[id]/{index,image}.ts`,
`components/nomination/useNominationPledgeData.ts`, `hooks/queries/useNominationPledgeActivity.ts`,
`supabase/migrations/20260818120000_verified_organization_editable_fields.sql`.

## Element-by-element audit of the comp

| Comp element | Server source | Verdict |
|---|---|---|
| Cause backdrop image | none | **GAP 1** |
| Org logo (`orgmark`) | `verified_organizations.image_url` via beneficiary read | covered |
| Org name / mission / about | `display_name \|\| name`, `display_description`, `long_description` | covered (shipped 2026-08-18) |
| Website + social links | `social_links` on the public beneficiary payload | covered |
| "Registered 501(c)(3) · EIN" | see §5 | covered by construction |
| "Chosen by dLogos" chip | `set_by_role` | covered |
| Pledged total | `stats.total_amount_cents` | covered |
| "of the $1,000 next goal", ladder rungs, "$460 to go" | see §3 | **DECISION**, then client-only |
| Backer hexes: initials, avatar, name, amount | leaderboard `display_name`/`avatar_url`/`total_amount_cents` | covered (raise `leaderboardLimit`; MAX_LIMIT is 50) |
| Private backer hex **with an amount** | none, and deliberately | **DECISION**, see §4 |
| "7 backers, one private" | `unique_backers` + `private_backer_count` | covered |
| Relative timestamps ("2d ago") | `first_pledged_at` / activity `created_at` | covered |
| Recent-supporter pulse line | see §2 | covered by merge; comments are **GAP 2b** |
| "Charged only if the episode is confirmed within 90 days" | `PLEDGE_EXPIRY_WINDOW_DAYS` in `lib/pledging/copy.ts` | covered |
| CTA + "How pledging works" | static copy | covered |

---

## 1. `backdrop_image_url` on `verified_organizations` — REAL GAP, size M

Per-org cause imagery. Default is NONE; the frontend paints a gradient. The comp's Unsplash URL
is a prototype prop only — we never hotlink, per the `image.ts` docblock ("WE HOST THE BYTES").

- **Migration** (additive): `ALTER TABLE public.verified_organizations ADD COLUMN IF NOT EXISTS
  backdrop_image_url TEXT;` plus a `COMMENT ON COLUMN` stating it is curated-only. No default,
  no backfill. Add it to `enrichOrganization`'s excluded set explicitly (the file already names
  columns enrichment may write; a blank backdrop must never be auto-filled from every.org).
- **Route change, not a new route.** `POST /api/v2/admin/pledges/organizations/[id]/image` gains
  an optional `slot: "logo" | "backdrop"` (default `"logo"`, so every existing caller is
  unchanged). `slot` selects the target column and the bucket path prefix. Same `requirePledgeAdmin`
  gate, same rate limit, same magic-byte check. Two differences for the backdrop slot: raise
  `MAX_BYTES` to ~6MB (it is a photograph by design, not a logo) and drop `image/svg+xml` from the
  accepted set for that slot. Reuse the `org-logos` bucket under a `backdrops/` prefix rather than
  minting a second bucket and a second storage policy.
- **Public read.** `pages/api/v2/podcasts/[id]/beneficiary.ts` adds
  `backdrop_image_url: beneficiary.organization.backdrop_image_url ?? null` to the payload, and
  `PublicBeneficiaryResponse` in `interfaces/pledge.ts` gains the optional field. `resolveBeneficiary`
  selects `*`, so no query change. Same absent-column tolerance the `display_name` line already
  documents. Still ungated by the kill-switches — it is a read.
- **Client seam.** `NominationBeneficiaryCard` via the existing beneficiary fetch; no new hook.
- **Admin seam.** `components/admin/pledges/OrganizationImageEditor.tsx` — its `onSave` signature
  grows the `slot` field and the component renders a second preview well. Same component, not a copy.
- **Degrades until it ships:** every card paints the gradient. Nothing is broken or empty-looking.
- **Tests:** extend `organizations/[id]/__tests__/image.test.ts` (slot routing writes the right
  column; default slot still writes `image_url`; SVG rejected on backdrop; oversize rejected) and
  `podcasts/[id]/__tests__/beneficiary.test.ts` (field travels, null when unset).

## 2. Recent-supporter pulse feed

**2a — the honest feed: COVERED, no backend work.** Both halves already exist and are already
nominee-scoped:
- pledge lines — `useNominationPledgeActivity` → `/pledge-activity` (name, amount, `created_at`,
  filtered through `pledge_on_leaderboard`, so private backers are ABSENT not anonymised).
- quote lines — `useNominationSignatures({ hasComment: true })` → the signatures list route, which
  returns `comment`, `display_name`, `is_public`, `created_at`.

The client merges the two arrays by timestamp and rotates. No new table, no new endpoint, no
merge route — an endpoint that joins them would be a third definition of "publishable".
**Constraint for the implementer:** the comp's `'A private backer pledged · 4d ago'` line CANNOT
be built. Private pledges are excluded from the activity RPC precisely because an anonymised row
still discloses that a pledge happened at that moment. Drop that entry from the rotation.

**2b — "comment on your pledge": FLAGGED-OPTIONAL, size L, recommend deferring.**
- Migration: `ALTER TABLE public.podcast_pledges ADD COLUMN IF NOT EXISTS comment TEXT` plus
  `comment_moderated_at TIMESTAMPTZ`. The column is presentation, not money — append-only applies
  to the money columns, and a fan must be able to retract their own words.
- Write seam: the pledge chokepoint (`lib/pledging/commitPledge.ts`) accepts it on create; a
  `PATCH /api/v2/pledges/[id]` field lets the owner edit or clear it. No new endpoint.
- Read seam: `get_public_pledge_activity` returns it only for `is_public = true` rows.
- **Consent and copy-register implications, which are why this is not small:** the consent
  preimage is hashed and snapshotted per pledge, so pledge-time comment capture sits inside the
  consent flow and the copy must say plainly that the comment is public and attached to a named
  pledge. A private backer who writes a comment must be told it will not appear. Moderation needs
  an admin surface (the signatures family already has `is_featured` + moderate routes to copy from).
  Recommend deferring: 2a already fills the pulse with real quotes today.

## 3. Milestone / next goal — DECISION FIRST, then size S

`getFOMOMilestone(count)` in `lib/nomination/fomoMilestone.ts` is a pure client function that
already returns exactly what the comp needs — pass `total_amount_cents / 100`, get the `$1,000`
rung, and `goal - pledged` is the "$460 to go". Zero backend. The ladder's rungs are the
`iconic` array in that file. It is currently used by vote surfaces only.

The blocker is not technical. `NominationPledgesSection`'s own docblock (P5-R5) deliberately
excludes a milestone ladder because "the prototype's four rungs are commitments about dLogos
conduct that nobody has agreed to make." A dollar goal implies something happens at $1,000.
**Ruling needed** (see §6). If approved as a pure FOMO device with no promise attached, it is a
client-side change with a unit test over the cents→rung mapping and no migration.

**D15 (admin-customizable per nomination): DEFER.** It needs a milestone registry table, a
crossing log to make `RESEND_EVENTS.MILESTONE_REACHED` fire once, and an admin pane — size L, and
it buys nothing the FOMO ladder does not until someone actually wants a custom rung. Revisit when
the first admin asks.

## 4. Private-backer count — COVERED

`pledge-stats` already returns `private_backer_count`, measured by
`get_public_podcast_pledge_stats` over `pledge_counts_publicly` rows (migration
`20260812100504`), and `derivePrivacyFigures` already exposes it plus `allBackersPrivate`.
"7 backers, one private" renders today with no backend work.

The comp's `'Private backer, $130'` tooltip is the exception: private pledge AMOUNTS are not on
any public read, and putting them there would leak the size of a pledge someone asked us not to
publish. See §6.

## 5. "Registered 501(c)(3) · EIN" — COVERED BY CONSTRUCTION

`is_501c3_verified` is not on the public beneficiary payload, and does not need to be:
`readEligibleOrganization` filters `is_active AND is_501c3_verified` on BOTH the assignment path
and the global-default path (S21). Any organization the read returns is verified. The frontend
renders the badge whenever the beneficiary read succeeds, and appends `· EIN <n>` only when `ein`
is non-null. Adding a flag would be a second, weaker copy of a rule already enforced upstream.

## 6. Decisions the orchestrator must rule on

1. **Does the money card get a goal ladder at all?** P5-R5 said no on the grounds that a rung is
   an unmade promise. The comp says yes. If yes, the implementation is client-only via
   `getFOMOMilestone` and the copy must read as a next marker, not as a commitment
   ("of the $1,000 next goal" is probably already fine; "$460 to go" is the line to watch).
2. **Private backer hexes: presence only, no amount.** Recommendation: the hex renders as an
   amountless dot with a "Private backer" tooltip, driven by `private_backer_count` alone. The
   comp's `$130` cannot be honoured without publishing a figure a backer withheld.

## 7. Ordering by user-visible value

1. §2a pulse feed merge — no backend, real quotes on the card immediately.
2. §1 `backdrop_image_url` — M, the largest visual lift the card is missing.
3. §3 FOMO ladder — S once ruled on.
4. §2b pledge comments — L, flagged-optional, recommend deferring.
5. D15 admin milestones — deferred with reason.

Laws respected: no new endpoints (§1 extends `image.ts`, §2a merges two existing reads),
admin writes stay behind `requirePledgeAdmin`, public reads stay ungated by the kill-switches
(a read gates nobody), all migrations additive, no money column touched, and the pledging UI
flag (`pledging-v1` via `usePledgingUiEnabled`) continues to gate every surface.
