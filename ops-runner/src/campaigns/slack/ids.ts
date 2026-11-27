// Slack user ids @-mentioned on the shared seeding-channel notification.
//
// Sufyan (sufyan@dlogos.xyz) owns triaging seeding results, so the notification
// pings him rather than relying on someone happening to read #page-seeding.
// Verified live via the Slack MCP (2026-08-03): U0BGW5Y79GX resolves to
// sufyan@dlogos.xyz, and he joined the channel on 2026-07-15 — a mention only
// notifies a member, and Slack notifies on a real user id only (a literal
// "@sufyan" in message text pings nobody).
//
// Same pattern as ./posthog/ids.ts: a live-verified external id belongs in one
// named constant with the evidence next to it, not inline at the call site.
// Overridable per droplet via SLACK_SEEDING_MENTION_USER_IDS (comma-separated) so
// the roster can change without a deploy; an explicitly empty value mentions
// nobody.
export const SEEDING_MENTION_USER_IDS = ["U0BGW5Y79GX"];
