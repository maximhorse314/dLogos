import { headers } from "next/headers";
import { rateLimit } from "@/utils/apiSecurity";

/**
 * The route's limiter for a Server Action that calls a service in-process
 * instead of the `/api/v2/*` route: same key shape (`<client ip>:<route path>`)
 * and limits, so a fan shares one budget across both routers. A Server Action
 * receives the fan's own request, so the IP is theirs — unlike a server-to-self
 * HTTP call, where every viewer shared the server's.
 */

const RATE_WINDOW_MS = 60_000;

export { RATE_LIMITED } from "./rateLimited";

export async function overLimit(routePath: string, maxRequests: number): Promise<boolean> {
  const h = await headers();
  const ip = h.get("x-forwarded-for") || h.get("x-real-ip") || "unknown";
  return !(await rateLimit(ip, maxRequests, RATE_WINDOW_MS, routePath));
}
