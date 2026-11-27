# Resend maintainers guide (marketing / outreach)

## How dLogos drives Resend (read me first)
Contacts, their properties, the segments people land in, and the custom events (e.g.
`campaign.voted`) are all driven **automatically** by what people do on dLogos. These
definitions live in our code (a registry) and our backend creates them in Resend for you.
The backend is the source of truth — Resend mirrors it.

## Your job — automations & email templates
- You own the messaging layer. Create and edit **automations** and **email templates** in the
  dashboard freely.
- Trigger automations off our existing **events** and target our existing **segments** (e.g.
  "All Voters"). Use what's already there.

## The automations & email templates we expect you to build
One automation (with its email template) per supporter event. **Live today: every user-action event. Only `milestone.reached` (a system event, out of scope) is not yet live.**
The rest activate as each feature ships — we'll tell you when an event starts firing. (This list
mirrors `BASE_AUTOMATIONS` in our registry, the source of truth.)

| Automation | Triggers on event | What the email does |
|---|---|---|
| `campaign_voted_welcome` | `campaign.voted` *(live)* | Thank a supporter for voting; point them back to the nomination. |
| `campaign_boosted_thanks` | `campaign.boosted` *(live)* | Thank a supporter for boosting (crowdfunding); confirm their contribution. |
| `campaign_shared_thanks` | `campaign.shared` *(live)* | Thank a supporter for sharing; nudge them to invite others. |
| `comment_added_ack` | `comment.added` *(live)* | Acknowledge a comment; invite them back into the discussion. |
| `question_asked_ack` | `question.asked` *(live)* | Acknowledge a submitted question; note it may be asked on the show. |
| `topic_suggested_ack` | `topic.suggested` *(live)* | Acknowledge a suggested topic; encourage further input. |
| `newsletter_subscribed_welcome` | `newsletter.subscribed` *(live)* | Welcome a new subscriber; set expectations. |
| `milestone_reached_celebrate` | `milestone.reached` | Celebrate a campaign milestone with the supporters who reached it. |

## Never hand-create these — file an engineering ticket instead
- Do **not** manually create **contact properties, events, or segments — including global
  segments.** A manual one isn't in our registry, so the system won't know about it, it can
  diverge or break the sync, and it can cause duplicates.
- Need a new property, event, or segment for your automation/template? **File a ticket for
  engineering.** They add it to the registry; the system provisions it into Resend on the next
  deploy. Then you wire your automation/template to it.

## Duplicates (rare)
- Resend allows two segments to share a name, so a rare duplicate segment can appear from a
  deploy edge case. If you see two segments with the same name, **don't delete one blindly** —
  an automation or our sync may point at a specific one. **Flag engineering** to confirm which is
  the live one; they'll tell you which to keep and you remove the extra.

## In short
You build the emails and the flows; engineering (via the registry) owns the data shapes. When in
doubt about properties / events / segments — **ticket, don't click**.
