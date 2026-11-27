import { parseApiBody, readRawBody } from "./request";
import { RouteApiResponse } from "./response";

/**
 * The request body, parsed as a Pages API route received it (`parseApiBody`), or the plain-text
 * 400/413 reply the Pages runtime sent before the handler ran.
 */
export async function readApiBody(request: Request, sizeLimit?: string | number): Promise<{ body: unknown } | { response: Response }> {
  const parsed = parseApiBody(request.headers.get("content-type") ?? undefined, await readRawBody(request), sizeLimit);
  if ("status" in parsed) return { response: new RouteApiResponse().sendError(parsed.status, parsed.message).toResponse() };
  return parsed;
}

/**
 * A native route handler for every method, under the Pages API runtime's contract: the body is
 * parsed first (400/413 before the handler runs), the handler answers every method itself (its
 * own 405), and an uncaught error is the plain-text 500. Spread into the route's method exports.
 */
export function routeHandler(handler: (request: Request, body: unknown) => Promise<Response>, options: { sizeLimit?: string | number } = {}) {
  const run = async (request: Request): Promise<Response> => {
    const parsed = await readApiBody(request, options.sizeLimit);
    if ("response" in parsed) return parsed.response;
    try {
      return await handler(request, parsed.body);
    } catch (err) {
      console.error(err);
      return new RouteApiResponse().sendError(500, "Internal Server Error").toResponse();
    }
  };
  return { GET: run, HEAD: run, POST: run, PUT: run, PATCH: run, DELETE: run, OPTIONS: run };
}
