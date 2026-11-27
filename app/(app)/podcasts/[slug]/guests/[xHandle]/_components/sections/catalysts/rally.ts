import type { SocialLink, SocialPlatform } from "@/services/catalysts";

/**
 * Pure rally helpers copied from `components/nomination/NominationCatalystsSection.tsx`
 * (a "use client" module, so they can't be imported on the server). Keep in
 * step with the originals.
 */

export function buildRallyMessage(args: {
  catalystName: string;
  catalystXHandle: string | null;
  guestXHandle?: string | null;
  nominationUrl: string;
  urlSeparate?: boolean;
}): string {
  const guest = args.guestXHandle ? `@${args.guestXHandle.replace(/^@/, "")}` : "this guest";
  const at = args.catalystXHandle ? `Hey @${args.catalystXHandle.replace(/^@/, "")},` : `Hey ${args.catalystName},`;
  const body = `${at} would love to hear ${guest} on the dLogos podcast. Help amplify?`;
  return args.urlSeparate ? body : `${body} ${args.nominationUrl}`;
}

export function buildXRallyUrl(message: string, nominationUrl: string): string {
  return `https://x.com/intent/tweet?text=${encodeURIComponent(message)}&url=${encodeURIComponent(nominationUrl)}`;
}

export function pickRallyTarget(
  socialLinks: SocialLink[],
): { platform: SocialPlatform; url: string; xHandle: string | null } | null {
  if (socialLinks.length === 0) return null;
  const x = socialLinks.find((l) => l.platform === "x");
  if (x) {
    const handle = x.url.replace(/\/+$/, "").split("/").pop() || null;
    return { platform: "x", url: x.url, xHandle: handle };
  }
  const li = socialLinks.find((l) => l.platform === "linkedin");
  if (li) return { platform: "linkedin", url: li.url, xHandle: null };
  return { platform: socialLinks[0].platform, url: socialLinks[0].url, xHandle: null };
}

/** Where the Rally button goes. X gets the compose intent (the original's
 *  `window.open`); other platforms open the catalyst's profile — the original
 *  also copies the message to the clipboard first, which needs JS. */
export function rallyHref(
  target: NonNullable<ReturnType<typeof pickRallyTarget>>,
  catalystName: string,
  guestXHandle: string | null | undefined,
  nominationUrl: string,
): string {
  if (target.platform !== "x") return target.url;
  const message = buildRallyMessage({
    catalystName,
    catalystXHandle: target.xHandle,
    guestXHandle,
    nominationUrl,
    urlSeparate: true,
  });
  return buildXRallyUrl(message, nominationUrl);
}

export function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ") + "…";
}

/** The catalyst's dLogos profile handle, from its first X link. */
export function profileHandleOf(socialLinks: SocialLink[]): string | null {
  const xSocial = socialLinks.find((l) => l.platform === "x");
  if (!xSocial) return null;
  try {
    const seg = new URL(xSocial.url).pathname.replace(/\/+$/, "").split("/").filter(Boolean);
    const h = seg[0]?.replace(/^@/, "");
    if (h && !["i", "intent", "search", "home"].includes(h.toLowerCase())) return h;
  } catch {
    // Malformed URL: no profile link, same as the original.
  }
  return null;
}
