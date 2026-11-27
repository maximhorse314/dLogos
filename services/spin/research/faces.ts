/**
 * A face that actually loads. Production profile photos are often X's CDN,
 * and those URLs rot (a changed avatar 404s the old one), which puts initials
 * on the reel and on the share card. So every face is checked when a person
 * joins the pool, and a dead one is replaced by the lead photo of the person's
 * Wikipedia article, which is stable and free to use.
 *
 * A replacement is only taken from a plain article whose title is the person's
 * name: never a disambiguation page, never a near miss.
 */
const UA = "Mozilla/5.0 (dLogos Spin research)";
const WIKI_SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary/";

async function loads(url: string, fetchImpl: typeof fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15000) });
    const ok = res.ok && (res.headers.get("content-type") ?? "").startsWith("image/");
    await res.arrayBuffer().catch(() => undefined);
    // Wikimedia answers bursts with 429; the page's loader retries those, so they are not dead.
    return ok || res.status === 429;
  } catch {
    return false;
  }
}

/** "Nigel Farage MP" -> "Nigel Farage": an honorific in a profile name is not in the article title. */
function articleTitle(name: string): string {
  return name.replace(/\s+(MP|PhD|MD|Jr\.?|Sr\.?)$/i, "").trim();
}

export async function wikipediaFace(name: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const title = articleTitle(name);
  try {
    const res = await fetchImpl(WIKI_SUMMARY + encodeURIComponent(title.replace(/ /g, "_")), {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { type?: string; title?: string; thumbnail?: { source?: string } };
    if (body.type !== "standard" || body.title?.toLowerCase() !== title.toLowerCase()) return null;
    const src = body.thumbnail?.source;
    if (!src || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(src)) return null;
    // Kept at the width Wikipedia chose (330px today): the thumbnail host now answers 400 for widths off its
    // standard list, so asking for a round 400px gets an error page, not a face.
    return src.replace(/[?#].*$/, "");
  } catch {
    return null;
  }
}

/** The face to use: the one given if it loads, else the Wikipedia lead photo, else the one given (initials will show). */
export async function liveFace(url: string, name: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (await loads(url, fetchImpl)) return url;
  const wiki = await wikipediaFace(name, fetchImpl);
  return wiki && (await loads(wiki, fetchImpl)) ? wiki : url;
}
