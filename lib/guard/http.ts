import { INTERNAL_API_IDENTIFIER } from "@/constants";

/**
 * The HTTP checks a request goes through, over plain header reads, so `guard`/`guardRequest` and
 * the legacy `withApiSecurity` (utils/apiSecurity.ts) run one implementation.
 */

/** Reads one request header (lower-case name); undefined when absent. */
export type HeaderRead = (name: string) => string | undefined;

export const headerReader = (headers: Headers): HeaderRead => (name) => headers.get(name) ?? undefined;

export const ALLOWED_ORIGINS = [
  process.env.NEXT_PUBLIC_BASE_URL,
  // Vercel auto-injects these on every deploy. VERCEL_URL is the unique
  // deployment URL; VERCEL_BRANCH_URL is the branch alias (e.g.
  // dlogos-git-<branch>-<team>.vercel.app). Including them lets preview
  // deployments call their own API without being rejected as cross-origin.
  process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
  process.env.VERCEL_BRANCH_URL && `https://${process.env.VERCEL_BRANCH_URL}`,
  process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
  "https://podcastshaper.com",
  "https://www.podcastshaper.com",
  "http://podcastshaper.local:3000",
  "http://localhost:3002",
  "http://127.0.0.1:3002",
].filter(Boolean) as string[];

const LOCALHOST = /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/;

/** The client IP as the rate-limit key uses it (the whole `x-forwarded-for`, as the routes always did). */
export function clientIp(read: HeaderRead, fallback?: string): string {
  return read("x-forwarded-for") || read("x-real-ip") || fallback || "unknown";
}

/** Origin (or Referer) check: same-origin, localhost and the allow-listed origins pass. */
export function checkOrigin(read: HeaderRead, method: string | undefined): { isValid: boolean; error?: string } {
  const origin = read("origin");
  const referer = read("referer");

  // For GET requests without authentication, we can be more lenient
  if (method === "GET" && !read("authorization")) return { isValid: true };

  // Allow same-origin requests (frontend and API share the same Vercel deployment)
  const host = read("host");
  if (origin && host && origin === `https://${host}`) return { isValid: true };

  // Allow any localhost port in development
  if (origin && LOCALHOST.test(origin)) return { isValid: true };

  if (origin && !ALLOWED_ORIGINS.includes(origin)) return { isValid: false, error: "Origin not allowed" };

  // Fallback to referer if no origin
  if (!origin && referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      // Localhost dev: any port, as above (worktrees and debug ports send only Referer).
      if (LOCALHOST.test(refererOrigin)) return { isValid: true };
      if (!ALLOWED_ORIGINS.includes(refererOrigin)) return { isValid: false, error: "Referer not allowed" };
    } catch {
      return { isValid: false, error: "Invalid referer URL" };
    }
  }

  return { isValid: true };
}

const BOT_PATTERNS = [/bot/i, /crawler/i, /spider/i, /scraper/i, /curl/i, /wget/i, /python/i, /go-http-client/i, /postman/i, /insomnia/i];

export function detectBot(userAgent: string | undefined): { isBot: boolean; error?: string } {
  if (!userAgent || userAgent.length < 10) return { isBot: true, error: "Invalid user agent" };
  if (userAgent.includes(INTERNAL_API_IDENTIFIER)) return { isBot: false };
  if (BOT_PATTERNS.some((pattern) => pattern.test(userAgent))) return { isBot: true, error: "Automated requests not allowed" };
  return { isBot: false };
}

export type CorsMode = boolean | "public";

/**
 * The CORS headers `withApiSecurity` sets: an allow-listed origin with credentials; `"public"`
 * (a public read) answers `*` to GET and OPTIONS, without credentials.
 */
export function corsHeaders(read: HeaderRead, method: string | undefined, mode: CorsMode, methods: string[]): Headers {
  const out = new Headers();
  if (!mode) return out;
  const origin = read("origin");
  if (origin && ALLOWED_ORIGINS.includes(origin)) out.set("Access-Control-Allow-Origin", origin);
  else if (mode === "public" && (method === "GET" || method === "OPTIONS")) out.set("Access-Control-Allow-Origin", "*");
  out.set("Access-Control-Allow-Methods", methods.join(", ") || "*");
  out.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (mode !== "public") out.set("Access-Control-Allow-Credentials", "true");
  return out;
}
