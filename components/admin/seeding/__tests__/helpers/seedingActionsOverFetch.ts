/**
 * A test double for `app/_shared/admin/seedingActions.ts`. The seeding tests fake the backend with
 * a `global.fetch` mock keyed by request (the wire the seed and manage routes spoke before they were
 * retired on 2026-10-15); each action here sends that same request to the fake, so a test's backend
 * keeps describing the job lifecycle (queued, running, succeeded, failed) in one place.
 *
 *   jest.mock("@/app/_shared/admin/seedingActions", () => require("<this file>"));
 */

type Envelope = { success: boolean; data?: unknown; message?: string; error?: string | null };

async function send(url: string, token: unknown, init: { method: "GET" | "POST" | "PUT"; body?: unknown } = { method: "GET" }): Promise<Envelope> {
  const res = await fetch(url, {
    method: init.method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${String(token)}` },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  try {
    return (await res.json()) as Envelope;
  } catch {
    return { success: false, error: `HTTP ${res.status}` };
  }
}

// The retired routes' bodies carried the verb (`action`); the split actions name it instead.
export const submitGenerateAction = (token: unknown, body: object) => send("/api/v2/admin/seed", token, { method: "POST", body: { action: "generate", ...body } });
export const seedJobStatusAction = (token: unknown, jobId: unknown) => send(`/api/v2/admin/seed?jobId=${encodeURIComponent(String(jobId))}`, token);
export const submitManageSaveAction = (token: unknown, body: object) => send("/api/v2/admin/manage", token, { method: "POST", body: { action: "save", ...body } });
export const manageJobStatusesAction = (token: unknown, jobIds: string[]) =>
  send(`/api/v2/admin/manage?${jobIds.map((id) => `jobIds=${encodeURIComponent(id)}`).join("&")}`, token);
export const adminPromptsAction = (token: unknown) => send("/api/v2/admin/ai-prompts", token);
export const saveAdminPromptAction = (token: unknown, key: string, patch: unknown) =>
  send(`/api/v2/admin/ai-prompts/${encodeURIComponent(key)}`, token, { method: "PUT", body: patch });
export const podcastCandidatesAction = (token: unknown, podcastId: string) =>
  send(`/api/v2/admin/podcast-candidates?podcast_id=${encodeURIComponent(podcastId)}`, token);
export const featuredEpisodesForEditAction = (token: unknown, podcastId: string) =>
  send(`/api/v2/admin/podcasts/${encodeURIComponent(podcastId)}/featured-episodes`, token);
