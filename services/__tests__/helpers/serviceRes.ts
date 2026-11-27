import type { ServiceResult } from "@/lib/api/serviceResult";
import { HubEntityRefSchema, type HubEntityRef } from "@/schemas/adminHub";

/**
 * The tests that came over from the admin routes (retired 2026-10-15) assert on a response. This
 * gives a service's result the same three readers, so the cases read as they did against the route.
 */
export function resultOf(call: Promise<ServiceResult<unknown>>) {
  const res = {
    status: 0,
    body: undefined as unknown,
    _getStatusCode() {
      return res.status;
    },
    _getData() {
      return JSON.stringify(res.body);
    },
  };
  return {
    res,
    done: call.then((r) => {
      res.status = r.status;
      res.body = r.body;
    }),
  };
}

/** A page ref as the hub sends it (`?kind=&podcast=&profile=` or the body's own keys); throws on a bad one. */
export function refOf(raw: { kind?: unknown; podcast?: unknown; profile?: unknown; podcastId?: unknown; profileId?: unknown }): HubEntityRef {
  return HubEntityRefSchema.parse({
    kind: raw.kind,
    podcastId: raw.podcastId ?? raw.podcast ?? undefined,
    profileId: raw.profileId ?? raw.profile ?? undefined,
  });
}
