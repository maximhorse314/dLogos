import { createHash } from "crypto";
import type { WebPerson } from "./types";

export function normalizePersonName(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, " ");
}

/** Stable hash identifying a person WITHIN a cached search result (spec D3):
 *  normalized name + sorted, trailing-slash-stripped profile URLs (name-only
 *  when the model returned no profiles). NOT globally unique — only unique
 *  enough to re-reference one person inside one results array. */
export function personKey(person: WebPerson): string {
  const urls = person.profiles
    .map((p) => p.url.toLowerCase().replace(/\/+$/, ""))
    .sort();
  const material = `${normalizePersonName(person.name)}|${urls.join(",")}`;
  return createHash("sha256").update(material).digest("hex").slice(0, 16);
}
