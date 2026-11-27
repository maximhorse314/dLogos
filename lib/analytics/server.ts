import type { PostHog } from "posthog-node";
import { after } from "next/server";
import { cookies } from "next/headers";
import { readServerIdentity } from "@/utils/serverIdentity";
import { isTestUser } from "@/utils/testUsers";

/**
 * Server-side PostHog capture, wrapped around a service call in a Server Action so the event
 * fires wherever the action runs and never inside business logic (CLAUDE.md §3 rule 13,
 * docs/features/analytics/playbook.md).
 */

let client: PostHog | null = null;

/** The client, made on the first capture: the SDK loads after a response, never at a page's boot. */
async function posthog(key: string): Promise<PostHog> {
  const { PostHog } = await import("posthog-node");
  client ??= new PostHog(key, {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
    flushAt: 1,
    flushInterval: 0,
  });
  return client;
}

type Viewer = { distinctId: string; props: Record<string, unknown> } | null;

/** The browser's PostHog id (posthog-js persists `localStorage+cookie`), else the profile id. */
async function viewer(): Promise<Viewer> {
  const jar = await cookies();
  const identity = readServerIdentity({ headers: { cookie: jar.toString() } });
  if (identity?.email && isTestUser(identity.email)) return null;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  let distinctId: string | null = null;
  const raw = key ? jar.get(`ph_${key}_posthog`)?.value : undefined;
  if (raw) {
    try {
      distinctId = (JSON.parse(decodeURIComponent(raw)) as { distinct_id?: string }).distinct_id ?? null;
    } catch {
      distinctId = null;
    }
  }
  distinctId ??= identity?.profile_id ?? null;
  if (!distinctId) return null;
  return {
    distinctId,
    props: identity ? { user_id: identity.profile_id, user_email: identity.email, user_x_handle: identity.x_handle } : {},
  };
}

/** Captures after the response is sent; best-effort, never throws into the action. */
export async function captureServerEvent(event: string, props: Record<string, unknown>): Promise<void> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return;
  const who = await viewer();
  if (!who) return;
  after(async () => {
    try {
      const ph = await posthog(key);
      ph.capture({ distinctId: who.distinctId, event, properties: { ...who.props, ...props, $lib_source: "server" } });
      await ph.flush();
    } catch (error) {
      console.error("[analytics] server capture failed", { event, error });
    }
  });
}

/**
 * Runs `run` (the action's service call) and captures `event` when it succeeds. `props` builds
 * the payload from the result; `when` narrows which results count.
 * @deprecated Capture in `callService`'s `effects`: `after(() => captureServerEvent(event, props))`
 * (docs/playbooks/actions.md §5). Kept working until the services sweep removes it.
 */
export async function withCapture<T extends { success: boolean }>(
  event: string,
  options: { props: (result: T) => Record<string, unknown>; when?: (result: T) => boolean },
  run: () => Promise<T>,
): Promise<T> {
  const result = await run();
  if (result.success && (options.when?.(result) ?? true)) {
    await captureServerEvent(event, options.props(result));
  }
  return result;
}
