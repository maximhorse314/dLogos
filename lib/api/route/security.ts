import type { NextApiResponse } from "next";
import { withApiSecurity, withPublicReadApi, type SecurityConfig } from "@/utils/apiSecurity";
import { RouteApiResponse } from "./response";
import { toApiRequest } from "./request";

type Passed = Exclude<Awaited<ReturnType<typeof withApiSecurity>>, void | NextApiResponse>;
export type RouteSecurityResult =
  | { response: Response }
  | (Passed & { request: ReturnType<typeof toApiRequest>; headers: [string, string][] });

async function check(request: Request, config: Partial<SecurityConfig>, gate: typeof withApiSecurity): Promise<RouteSecurityResult> {
  const req = toApiRequest(request, Buffer.alloc(0));
  const res = new RouteApiResponse(req.headers);
  const result = await gate(req, res as unknown as NextApiResponse, config);
  if (res.finished || !result || !("success" in result)) return { response: res.toResponse() };
  return { ...result, request: req, headers: res.headerEntries() };
}

/**
 * `withApiSecurity` for route handlers: the same implementation (CORS, method guard, the
 * `<ip>:<path>` rate-limit bucket, origin and bot checks, auth, identity-cookie refresh). Either
 * the rejection to return, or the auth result, the request as the auth helpers read it, and the
 * headers (CORS, Set-Cookie) the reply must carry.
 */
export function routeSecurity(request: Request, config: Partial<SecurityConfig> = {}) {
  return check(request, config, withApiSecurity);
}

/** `withPublicReadApi` for route handlers. */
export function routePublicRead(request: Request, config: Partial<SecurityConfig> = {}) {
  return check(request, config, withPublicReadApi);
}
