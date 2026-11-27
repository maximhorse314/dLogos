import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { getBackendSupabaseUser } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { readServerIdentity, identityCookies } from "@/utils/serverIdentity";
import { identityToRestore } from "@/services/auth";
import { callService } from "@/lib/services/callService";
import { rateLimitStore } from "@/lib/rateLimit/store";
import { ALLOWED_ORIGINS, checkOrigin, detectBot as detectBotAgent, type HeaderRead } from "@/lib/guard/http";

// Security configuration options
export interface SecurityConfig {
  allowedMethods?: string[];
  requireAuth?: boolean;
  allowPublicRead?: boolean; // For GET endpoints that can be public
  rateLimit?: {
    maxRequests: number;
    windowMs: number;
  };
  cors?: {
    enabled: boolean;
    allowCredentials?: boolean;
    allowedHeaders?: string[];
  };
  validateOrigin?: boolean;
  blockBots?: boolean;
}

// Default security configuration
const DEFAULT_CONFIG: SecurityConfig = {
  allowedMethods: ["GET", "POST", "PUT", "DELETE"],
  requireAuth: false,
  allowPublicRead: false,
  rateLimit: {
    maxRequests: 60, // 60 requests per minute
    windowMs: 60000,
  },
  cors: {
    enabled: true,
    allowCredentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
  },
  validateOrigin: true,
  blockBots: true,
};

// Rate limiting. Exported so Server Actions share this limiter, keyed on the real client IP
// rather than the server's egress IP; counts in the one store every limiter uses
// (lib/rateLimit/store.ts), so `guard`, the routes and the actions share one budget per key.
export function rateLimit(ip: string, maxRequests: number, windowMs: number, path?: string): Promise<boolean> {
  return rateLimitStore.hit(path ? `${ip}:${path}` : ip, maxRequests, windowMs);
}

/** A Pages request's headers as `lib/guard/http.ts` reads them (one implementation for both). */
const readHeaders = (req: NextApiRequest): HeaderRead => (name) => {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
};

function validateOrigin(req: NextApiRequest) {
  return checkOrigin(readHeaders(req), req.method);
}

function detectBot(req: NextApiRequest) {
  return detectBotAgent(req.headers["user-agent"]);
}

// Get client IP
export function getClientIP(req: NextApiRequest): string {
  return req.headers["x-forwarded-for"] as string || 
         req.headers["x-real-ip"] as string || 
         req.socket?.remoteAddress || 
         "unknown";
}

// Authentication check
async function checkAuthentication(req: NextApiRequest, requireAuth: boolean) {
  if (!requireAuth) return { authenticated: true };

  try {
    // Try Supabase authentication first
    const user = await getBackendSupabaseUser(req);
    if (user) {
      return { authenticated: true, user, authType: "supabase" };
    }

    // Try Dynamic authentication
    try {
      const { dynamicUserId } = await getDeepAuthUserIds(req);
      if (dynamicUserId) {
        return { authenticated: true, dynamicUserId, authType: "dynamic" };
      }
    } catch {
      // getDeepAuthUserIds throws when dynamicUserId is missing, continue to email check
    }

    // Try email-based custom token authentication
    const authHeader = req.headers.authorization;
    if (authHeader) {
      try {
        const token = authHeader.startsWith("Bearer ") ? authHeader.substring(7) : authHeader;
        const decoded = jwt.verify(token, process.env.SUPABASE_JWT_SECRET!) as { email?: string };
        if (decoded.email) {
          return { authenticated: true, email: decoded.email, authType: "email" };
        }
      } catch {
        // Token verification failed
      }
    }

    return { authenticated: false, error: "Authentication required" };
  } catch (error) {
    return { authenticated: false, error: "Authentication failed" };
  }
}

// Main security middleware
export async function withApiSecurity(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  config: Partial<SecurityConfig> = {}
) {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };
  const clientIp = getClientIP(req);

  try {
    // 1. Handle CORS
    if (finalConfig.cors?.enabled) {
      const origin = req.headers.origin;
      
      // Set CORS headers
      if (origin && ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
      } else if (finalConfig.allowPublicRead && (req.method === "GET" || req.method === "OPTIONS")) {
        res.setHeader("Access-Control-Allow-Origin", "*");
      }
      
      res.setHeader("Access-Control-Allow-Methods", finalConfig.allowedMethods?.join(", ") || "*");
      res.setHeader("Access-Control-Allow-Headers", finalConfig.cors.allowedHeaders?.join(", ") || "Content-Type, Authorization");
      
      if (finalConfig.cors.allowCredentials) {
        res.setHeader("Access-Control-Allow-Credentials", "true");
      }

      // Handle preflight requests
      if (req.method === "OPTIONS") {
        return res.status(200).end();
      }
    }

    // 2. Method validation
    if (finalConfig.allowedMethods && !finalConfig.allowedMethods.includes(req.method!)) {
      return res.status(405).json(
        errorResponse(`Method ${req.method} not allowed`)
      );
    }

    // 3. Rate limiting (keyed per endpoint path)
    if (finalConfig.rateLimit) {
      const { maxRequests, windowMs } = finalConfig.rateLimit;
      if (!(await rateLimit(clientIp, maxRequests, windowMs, req.url?.split("?")[0]))) {
        return res.status(429).json(
          errorResponse("Too many requests. Please try again later.")
        );
      }
    }

    // 4. Origin validation (skip for public GET endpoints)
    if (finalConfig.validateOrigin && !(finalConfig.allowPublicRead && req.method === "GET")) {
      const originCheck = validateOrigin(req);
      if (!originCheck.isValid) {
        console.warn("Origin validation failed:", originCheck.error, {
          origin: req.headers.origin,
          referer: req.headers.referer,
          ip: clientIp,
          userAgent: req.headers["user-agent"]?.substring(0, 100)
        });
        return res.status(403).json(
          errorResponse("Access denied: Invalid origin")
        );
      }
    }

    // 5. Bot detection (skip for public GET endpoints)
    if (finalConfig.blockBots && !(finalConfig.allowPublicRead && req.method === "GET")) {
      const botCheck = detectBot(req);
      if (botCheck.isBot) {
        console.warn("Bot detected:", botCheck.error, {
          ip: clientIp,
          userAgent: req.headers["user-agent"]?.substring(0, 100)
        });
        return res.status(403).json(
          errorResponse("Access denied: Automated requests not allowed")
        );
      }
    }

    // 6. Authentication check
    const authResult = await checkAuthentication(req, finalConfig.requireAuth || false);
    if (!authResult.authenticated) {
      return res.status(401).json(
        errorResponse(authResult.error || "Authentication required")
      );
    }

    // Side-effect: restore a missing or stale identity cookie, only for a verified Supabase user
    // (services/auth identityToRestore). Best-effort: never blocks the request.
    if (authResult.user) {
      try {
        const { data: profile } = await callService(identityToRestore, { user: authResult.user, cookie: readServerIdentity(req) });
        if (profile) res.setHeader("Set-Cookie", identityCookies(profile));
      } catch (err) {
        console.warn("[withApiSecurity] identity cookie refresh failed:", err);
      }
    }

    // Return success with auth info
    return {
      success: true,
      authResult,
      clientIp,
    };
  } catch (error) {
    console.error("API Security error:", error);
    return res.status(500).json(
      errorResponse("Internal security error")
    );
  }
}

// // Convenience function for endpoints that require authentication
// export async function withAuthenticatedApi(
//   req: NextApiRequest,
//   res: NextApiResponse<ApiResponse>,
//   config: Partial<SecurityConfig> = {}
// ) {
//   return withApiSecurity(req, res, { ...config, requireAuth: true });
// }

// Convenience function for public read endpoints (like listing petitions)
export async function withPublicReadApi(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  config: Partial<SecurityConfig> = {}
) {
  return withApiSecurity(req, res, { 
    ...config, 
    allowPublicRead: true,
    rateLimit: config.rateLimit ?? { maxRequests: 60, windowMs: 60000 },
    validateOrigin: false,
    blockBots: false,
    cors: { ...config.cors, enabled: true, allowCredentials: false }
  });
}

// Convenience function for highly sensitive endpoints
export async function withHighSecurityApi(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  config: Partial<SecurityConfig> = {}
) {
  return withApiSecurity(req, res, {
    ...config,
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Stricter rate limiting
    validateOrigin: true,
    blockBots: true,
  });
}

/**
 * Gate a server-to-server API route with a single shared bearer token
 * (`process.env.PRODUCT_API_KEY`). Intended for consumers like the
 * orchestrator — NOT for user-facing traffic.
 *
 * On failure, writes 401 + errorResponse and returns a rejected result;
 * the caller should bail the same way as with withApiSecurity.
 */
export async function withProductApi(
  req: NextApiRequest,
  res: NextApiResponse,
  opts: { allowedMethods?: string[] } = {}
): Promise<{ success: true } | { success: false }> {
  const allowed = opts.allowedMethods ?? ["GET", "OPTIONS"];

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return { success: false };
  }
  if (!allowed.includes(req.method ?? "")) {
    res.status(405).json({ success: false, error: "Method not allowed" });
    return { success: false };
  }

  const expected = process.env.PRODUCT_API_KEY;
  if (!expected) {
    console.error("[withProductApi] PRODUCT_API_KEY not configured");
    res.status(500).json({ success: false, error: "server misconfigured" });
    return { success: false };
  }

  const header = req.headers.authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const presented = match?.[1] ?? "";

  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  const ok =
    a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!ok) {
    console.warn("[withProductApi] unauthorized", {
      path: req.url,
      hasAuth: !!header,
    });
    res.status(401).json({ success: false, error: "unauthorized" });
    return { success: false };
  }

  return { success: true };
}

