/**
 * HTML escaping for the money templates.
 *
 * Lifted from PR #1682's `lib/pledging/emails/escape.ts`, which got this part right, with
 * one thing fixed on the way in: that PR ALSO hand-rolled a second escaper inside
 * `supabase/functions/pledge-reminder-sender/index.ts` and a third inside a PL/pgSQL
 * trigger, each with its own entity list, each self-documented as needing to stay in sync
 * with the others. There is exactly one escaper here because there is exactly one renderer
 * (the Next app at enqueue time); Deno and SQL send what the row already holds and never
 * compose a sentence.
 *
 * Five entities, and `'` is included deliberately even though the templates use double
 * quotes for attributes today: an escaper whose correctness depends on the caller's quoting
 * style is one refactor away from being wrong.
 *
 * Applied to `html` only. The plaintext twin must NOT be escaped, or a fan reads
 * `Ben &amp; Jerry&#39;s` in their mail client.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
