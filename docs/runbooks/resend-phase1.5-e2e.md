# Resend Phase 1.5 — E2E proof runbook

Goal: prove vote → contact → segments → automation → email end-to-end on **testnet**,
then (separate PR) retire the legacy vote email. Run the numbered steps in order.

Design: [`docs/archive/superpowers/specs/2026-06-25-resend-phase1.5-e2e-design.md`](../archive/superpowers/specs/2026-06-25-resend-phase1.5-e2e-design.md).

> **Resend key must be Full access.** Provisioning *creates* properties/segments/events, and
> the runtime sync (`recordSupporterEvent`) *creates* contacts/segments/properties + sends
> events — a **sending-only / restricted** key returns `401 "restricted to only send emails"`
> for all of these. Use a **Full access** key both here and for the testnet **app**'s
> `RESEND_API_KEY` (step 3).

## 1. Provision the testnet Resend workspace
With a **Full access** testnet Resend key and the **staging** Supabase service-role creds:

    RESEND_API_KEY=<testnet> SUPABASE_URL=<staging-url> SUPABASE_SERVICE_ROLE_KEY=<staging-service-role> \
      bash -c 'cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts'

Confirm the summary line reports 14 properties, 8 global segments, 1 event. Re-running is
safe (create-if-missing).

## 2. Build the test automation + email (Resend dashboard)
- Create ONE **automation** triggered on the custom event **`campaign.voted`** (the event
  the provisioning script defined).
- It sends ONE **email template** that is **deliberately distinct** from the existing
  edge-function vote email — e.g. subject prefixed `🧪 [Resend] …` and a body line "sent
  via Resend automation" — so the two are unmistakable during testing.
- Enable the automation.

## 3. Enable sync on testnet
Set `DEBUG_RESEND_SYNC=true` in the testnet app environment and redeploy/restart.

## 4. Cast a vote and verify
Vote on a nomination on testnet, then check in Resend + DB:
- [ ] A **contact** exists for the voter's email — created **without an audience** (global).
- [ ] The contact's properties are set (`last_campaign_supported`, `last_guest_supported`,
      `last_podcast_supported`, `last_activity_at`, plus `display_name`/`first_name`/
      `last_name`/`user_id` where applicable).
- [ ] The contact is in 4 segments: `All Voters`, `{Guest} {Podcast} Voters`,
      `{Podcast} Supporters`, `{Guest} Supporters`.
- [ ] `campaign.voted` appears in the Resend **Events** log.
- [ ] `resend_segments` (staging DB) has rows for the global + 3 dynamic segments.
- [ ] The **distinct** Resend automation email arrives (alongside the legacy edge-function
      email — both fire on testnet until PR B).

## 5. Audience-less create — decision point
If step 4 shows `contacts.create` failing because an audience is required, add a fallback
`audienceId` (`ART_OF_DIALOGOS_AUDIENCE_ID = "b2562ab7-670e-46cf-aa67-7a12f4a155fb"`) to the
`create` and `update` calls in `services/resend/contacts.ts`, redeploy, and re-run step 4.

## 6. On success → PR B
Only once the above is green, open the follow-up PR that disables the legacy email path
(recreate `call_nomination_signature_notifications()` minus the
`nomination-signatures-email-sender` `net.http_post`; keep Slack + in-app). See the Phase 1
spec component 5 for the exact surgical change.
