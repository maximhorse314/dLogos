import { mintSessionToken } from "@/services/auth";
import { readServerIdentity } from "@/utils/serverIdentity";
import { jsonResponse, routeHandler, routeSecurity } from "@/lib/api/route";
import { errorResponse, successResponse } from "@/utils/apiHelpers";

// The browser's short-lived API token, signed only for the caller's verified identity cookie
// (`dlogos_user`); the request body is ignored. docs/features/auth/playbook.md
async function generateJwt(request: Request): Promise<Response> {
  const security = await routeSecurity(request, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Strict rate limiting
  });
  if ("response" in security) return security.response;

  const identity = readServerIdentity({ headers: { cookie: request.headers.get("cookie") ?? undefined } });
  if (!identity) return jsonResponse(request, errorResponse("not_signed_in", "Sign in to continue."), { status: 401, headers: security.headers });
  try {
    return jsonResponse(request, successResponse(mintSessionToken(identity)), { headers: security.headers });
  } catch (error) {
    console.error("JWT generation error:", error);
    return jsonResponse(request, errorResponse("jwt_generation_failed", "Couldn't generate an access token. Please try again."), { status: 500, headers: security.headers });
  }
}

export const { GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS } = routeHandler(generateJwt);
