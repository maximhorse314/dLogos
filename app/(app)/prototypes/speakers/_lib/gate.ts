/**
 * The preview gate every prototype route shares (as app/(standalone)/swipe/page.tsx).
 * next.config.js sets NEXT_PUBLIC_PREVIEW_ROUTES to "false" on Vercel production builds only.
 */
export function previewRoutesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PREVIEW_ROUTES === "true";
}
