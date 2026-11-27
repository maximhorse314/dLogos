# Feedback, inquiries and suggestions

Status: active (services sweep, 2026-10-16).

Everything a visitor sends the team through the site lands as one `feedbacks` row: the shell's
Feedback dialog, the marketing inquiries (sponsor brief, podcast claim from `/for-hosts`, the claim
dialog and onboarding) and the browse pages' suggestions ("Suggest a podcast", "Add a speaker"). The
row is the operation; the message in the team's Slack feedback channel is its side effect.

## 1. Design pillars

1. **One writer, core + variants.** `recordFeedback` is the one insert; `recordInquiry` (top rating,
   `metadata.kind`), `recordPodcastSuggestion` / `recordSpeakerSuggestion` (an inquiry with the
   suggestion in `metadata.suggestion`) and `submitFeedback` (a rating, a comment, checked attachments)
   fix the policy.
2. **Slack is a side effect.** Every action posts in `after()` from its `effects`; a Slack failure is
   logged and never fails the submission. `slack.ts` is the only door to the webhook (demo mode never
   posts; visitor text is mrkdwn-escaped); `postToFeedbackChannel` serves other features (episodes'
   comment-report ping).
3. **Who sent it comes from the request.** `app/_shared/lib/inquiries.ts` `requestSender(guarded)`:
   the page (referer), the user agent, `guard`'s IP and identity-cookie viewer. Only the client's own IP
   is stored.

## 2. Core components

| Piece | File |
|---|---|
| Writes | `services/feedback/writes.ts` |
| Slack posts | `services/feedback/slack.ts` (`postFeedback`, `postInquiry`, `postPodcastSuggestion`, `postSpeakerSuggestion`, `postToFeedbackChannel`) |
| Types | `services/feedback/types.ts` (`InquiryKind`: `sponsor_brief`, `podcast_claim`, `podcast_suggestion`, `speaker_suggestion`) |
| Actions | `shellActions.ts` (`prepareFeedbackAttachments`, `sendFeedback`), `S/sponsors/_lib/actions.ts` `sendSponsorBrief`, `SH/islands/dialogs/claimActions.ts` `sendClaimInquiry`, `SH/onboarding/actions.ts` `sendOnboardingClaim`, `SH/sections/browse/actions.ts` `suggestPodcast` / `suggestSpeaker` |
| Dialog | `app/(app)/_components/shell/islands/FeedbackDialog.tsx`: idle → uploading (percent) → sending → done, or an inline error with the form kept |
| Attachments | [uploads](../uploads/architecture.md) |

```mermaid
flowchart LR
  D[FeedbackDialog] -->|files| P[prepareFeedbackAttachments] --> U[services/uploads mint]
  D -->|PUT| ST[(uploads-pending)]
  D --> SF[sendFeedback] --> W[submitFeedback]
  I[inquiry / suggestion actions] --> R[recordInquiry and variants]
  W --> F[(feedbacks)]
  R --> F
  SF -.after().-> S[slack.ts]
  I -.after().-> S
  SF -.after().-> PH[PostHog]
  I -.after().-> PH
```

Captures: `feedback_v1:submitted`, `sponsors_v1:brief_submitted`, `podcast:claim_submitted`,
`onboarding_v2:podcaster_claim`, `podcast_v1:suggestion_sent`, `speakers_v1:suggestion_sent`, all on
the server ([analytics-events.md](../../analytics-events.md)).

## 3. Trade-offs, strengths, weaknesses

- **Strength:** nothing is lost silently: a failed row is a failed action with its message; a Slack
  outage costs only the ping (the row is in the table).
- **Changed in the sweep:** the inquiries' "either the table or Slack took it" rule is gone (the row is
  the operation); suggestions now also store a row (before, Slack only).
- **Weakness:** the team reads Slack, not the table; there is no Admin Hub view of `feedbacks`.

## 4. Feedback & improvements

- An Admin Hub inbox over `feedbacks` (filter by `metadata.kind`) would make the table the reading
  surface and let attachments go private (see [uploads](../uploads/architecture.md) §3).
