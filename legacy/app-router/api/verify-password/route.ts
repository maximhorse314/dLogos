import { serialize } from "cookie";
import { jsonResponse, routeHandler } from "@/lib/api/route";
import { SITE_ACCESS_COOKIE, SITE_ACCESS_GRANTED, SITE_PASSWORD, siteAccessCookieOptions } from "@/lib/auth/sitePassword";

const PASSWORD = SITE_PASSWORD;

async function verifyPassword(request: Request, body: unknown): Promise<Response> {
  // Only accept POST requests
  if (request.method !== "POST") {
    return jsonResponse(request, { success: false, error: "Method not allowed", data: null }, { status: 405 });
  }

  const { password } = body as { password?: unknown };
  const isDev = process.env.NODE_ENV === "development";

  // Check if password matches
  if (password === PASSWORD) {
    // Set cookie for authentication
    const cookie = serialize(SITE_ACCESS_COOKIE, SITE_ACCESS_GRANTED, siteAccessCookieOptions());

    // Log in development mode
    if (isDev) {
      console.log("Password authentication successful");
    }

    // Send the response with success and cookie
    return jsonResponse(request, { success: true, error: null, data: null }, { headers: { "Set-Cookie": cookie } });
  }

  // Log failed attempts in development
  if (isDev) {
    console.log("Password authentication failed");
  }

  // Password didn't match
  return jsonResponse(request, { success: false, error: "Invalid password", data: null }, { status: 401 });
}

export const { GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS } = routeHandler(verifyPassword);
