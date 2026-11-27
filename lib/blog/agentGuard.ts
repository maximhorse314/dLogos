/**
 * The blog agent's door (`.claude/skills/create-dlogos-blog`): a server-to-server caller proven by
 * its API key (`x-api-key`, env `BLOG_API_KEY`), so no origin, bot or CORS checks. Closes the
 * unauthenticated writes (tech debt S1, 2026-10-12).
 */
export const BLOG_AGENT = {
  auth: "apiKey" as const,
  apiKey: { header: "x-api-key", env: "BLOG_API_KEY" },
  cors: false as const,
  origin: false,
  bots: false,
};

/** The agent's HTML refusal, worded with each issue (the agent fixes the body from it). */
export function htmlIssues(details: Record<string, unknown> | undefined): string | undefined {
  const issues = Array.isArray(details?.issues) ? (details.issues as string[]) : [];
  return issues.length ? `Blog HTML contains disallowed content:\n${issues.map((i) => `• ${i}`).join("\n")}` : undefined;
}
