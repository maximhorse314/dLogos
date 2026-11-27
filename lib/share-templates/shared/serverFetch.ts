/**
 * Where the share-card code reads the app's own endpoints and public files from
 * when it runs outside a browser (the server mint, the release script). In the
 * browser a relative URL is enough; on the server it needs the deployment's
 * origin, and some routes turn away a non-browser user agent.
 */

export const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** `SHARE_RENDER_APP_BASE` (the release script sets it), else this deployment's site URL. */
export function serverAppBase(): string {
  return (
    process.env.SHARE_RENDER_APP_BASE ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "https://dlogos.xyz"
  ).replace(/\/+$/, "");
}

/** `fetch` for a same-origin path: unchanged in the browser, absolute + browser UA on the server. */
export function appFetch(path: string, init?: RequestInit): Promise<Response> {
  if (typeof window !== "undefined" || !path.startsWith("/")) return fetch(path, init);
  const headers = new Headers(init?.headers);
  if (!headers.has("User-Agent")) headers.set("User-Agent", BROWSER_UA);
  return fetch(`${serverAppBase()}${path}`, { ...init, headers });
}
