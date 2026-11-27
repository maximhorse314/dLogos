import type { WebPerson } from "./types";

export interface WikipediaImages {
  thumbnail: string | null;
  original: string | null;
}

const NONE: WikipediaImages = { thumbnail: null, original: null };

/** Wikipedia REST summary lookup — more reliable than LLM-supplied URLs.
 *  All failures → nulls (enrichment is best-effort, never throws). */
export async function fetchWikipediaImages(wikiUrl: string): Promise<WikipediaImages> {
  try {
    const u = new URL(wikiUrl);
    if (!u.hostname.endsWith("wikipedia.org")) return NONE;
    const titleMatch = u.pathname.match(/^\/wiki\/(.+)$/);
    if (!titleMatch) return NONE;
    const title = decodeURIComponent(titleMatch[1]);
    const lang = u.hostname.split(".")[0] || "en";
    const apiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const res = await fetch(apiUrl, {
      // Wikimedia UA policy requires a contact URL.
      headers: { "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return NONE;
    const data = (await res.json()) as {
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    return {
      thumbnail: data.thumbnail?.source ?? null,
      original: data.originalimage?.source ?? null,
    };
  } catch {
    return NONE;
  }
}

/** For when the model didn't include a wiki URL but the person likely has a page. */
export async function fetchWikipediaImagesByName(name: string): Promise<WikipediaImages> {
  const slug = name.trim().replace(/\s+/g, "_");
  return fetchWikipediaImages(`https://en.wikipedia.org/wiki/${slug}`);
}

/** Display enrichment (#1599 semantics): prefer the verifiable Wikipedia
 *  thumbnail over the LLM's guessed image_url; keep the guess as fallback. */
export async function enrichPeopleImages(people: WebPerson[]): Promise<WebPerson[]> {
  return Promise.all(
    people.map(async (person) => {
      const wikiProfile = person.profiles.find((p) => p.platform === "wikipedia");
      const images = wikiProfile
        ? await fetchWikipediaImages(wikiProfile.url)
        : await fetchWikipediaImagesByName(person.name);
      if (!images.thumbnail) return person;
      return { ...person, image_url: images.thumbnail };
    }),
  );
}
