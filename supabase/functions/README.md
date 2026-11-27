# Supabase edge functions

These functions and the pipeline that calls them (DB trigger or `pg_cron` → SQL function →
`net.http_post` → edge function) are being retired. pg_net keeps every response in
`net._http_response`, and its TTL delete took 17.6% of database time.

## Rules

- **No new side effect on this pipeline.** A side effect of a user action (email, Slack, in-app,
  enrichment) runs in the Server Action's `effects` or an ops-runner job
  ([actions.md](../../docs/playbooks/actions.md) §5, [ops-runner](../../docs/features/ops-runner/playbook.md)).
  No new trigger, SQL function or edge function for it.
- **Every function directory has a `[functions.<name>]` entry in `supabase/config.toml`.** A missing
  entry deploys with the platform default (`verify_jwt = true`) and a pg_net caller gets 401.
- **`verify_jwt = false` only for a caller that cannot send a JWT,** with the reason on the entry.
  A function with no caller left is `true`.
- **A `supabase/config.toml` change alone deploys nothing.** The deploy workflows redeploy only the
  functions whose files changed ([CI.md](../../CI.md)), so a `verify_jwt` change reaches a deployed
  function at its next deploy: `supabase functions deploy <name> --project-ref <ref>`, by hand.
- Retired functions and their SQL functions stay deployed, by decision; they are not deleted.

## JWT status

| Function | `verify_jwt` | Caller | Why |
|---|---|---|---|
| `petitions-schedule-trigger`, `petitions-sign-trigger` | true | none (triggers on `petitions`, `petition_signatures` dropped in `20261030100100`) | no caller |
| `signatures-slack-notifier`, `signatures-email-sender` | true | none (triggers on `petition_signatures` dropped) | no caller |
| `email-sender` | true | none (`email_sending_job` cron unscheduled; it drained `email_queue`, which only the petitions functions filled) | no caller |
| `podcast-moments-slack-notifier`, `podcast-moments-email-sender` | true | none (triggers on `podcast_moments` dropped) | no caller |
| `kol-moments-slack-notifier`, `kol-moments-email-sender` | true | none (triggers on `kol_moments` dropped) | no caller |
| `campaign-signatures-email-sender` | true | none (trigger on `campaign_signatures` dropped) | no caller |
| `nomination-media-slack-notifier`, `nomination-media-email-sender` | true | none (`nomination_media_notification_hook` dropped) | no caller |
| `nomination-signatures-email-sender` | true (`enabled = false`) | none (left the vote trigger in `20260625120000`) | no caller |
| `nomination-milestone-email-sender` | true | none | no caller |
| `image-generator-caller` | true | none (triggers on `podcast_nomination_votes`, `profiles` dropped; share cards replace it) | no caller |
| `polls-generate-trigger`, `milestone-dispatch`, `pledge-communications-drainer`, `share-reminder-email-sender`, `episode-video-sweep-trigger` | false | `pg_cron` via pg_net | pg_net sends no JWT; the cron work waits on BLD-2598 |
| `nomination-signatures-slack-notifier`, `nomination-milestone-inapp-fanout` | true | none (`nomination_signatures_notification_hook` dropped in `20261030110000`; the `vote.recorded` side effect in ops-runner) | no caller |
| `x-profile-fetcher` | true | none (`handle_x_profile_lookup()` lost its pg_net call in `20261030110100`; the `profile.xHandleSet` side effect in ops-runner) | no caller |
| `deep-login-email-sender` | true | none (the `profiles_deep_login_*` triggers dropped in `20261030120000`; `services/auth` sends the welcome email) | no caller |
| `auth-send-email` | false | Supabase Auth Send Email hook | the hook signs with a webhook secret, not a JWT; flips to true once the hook is switched off |

## Owed: deploy the 19 `true` entries

`config.toml` says `verify_jwt = true` for the 19 functions above, but the deployed copies keep their
old setting until each is deployed again (the workflows deploy only changed functions). After the
release reaches each project (staging, then production), the engineer runs once per project:

```bash
for f in petitions-schedule-trigger petitions-sign-trigger signatures-slack-notifier   signatures-email-sender email-sender podcast-moments-slack-notifier podcast-moments-email-sender   kol-moments-slack-notifier kol-moments-email-sender campaign-signatures-email-sender   nomination-media-slack-notifier nomination-media-email-sender nomination-signatures-email-sender   nomination-milestone-email-sender image-generator-caller nomination-signatures-slack-notifier   nomination-milestone-inapp-fanout x-profile-fetcher deep-login-email-sender; do
  supabase functions deploy "$f" --project-ref <ref>
done
```

Check: an unauthenticated `POST https://<ref>.supabase.co/functions/v1/<name>` answers 401.
