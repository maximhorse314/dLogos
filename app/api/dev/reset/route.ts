import { z } from "zod";
import { AppError } from "@/lib/errors";
import { guardRequest, ok, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { isDemoMode } from "@/mocks/demo/flags";
import { resetDemoData } from "@/services/demo";

/**
 * POST /api/dev/reset: demo mode's reset to the fixture baseline (engineers, `mocks/demo/verify`).
 * 404 for every method outside demo mode, so the route does not exist in real deployments; 405 for
 * anything but POST inside it.
 */
const CONFIG = { schema: z.unknown(), methods: ["POST"], cors: false, origin: false, bots: false };

async function reset(request: Request): Promise<Response> {
  try {
    if (!isDemoMode()) throw new AppError("not_found");
    await guardRequest(request, CONFIG);
    return toResponse(ok(await callService(resetDemoData, undefined, () => ({ message: "Demo data reset to fixture baseline" }))));
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}

export { reset as GET, reset as HEAD, reset as POST, reset as PUT, reset as PATCH, reset as DELETE, reset as OPTIONS };
