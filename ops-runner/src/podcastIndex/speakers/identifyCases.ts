// ops-runner/src/podcastIndex/speakers/identifyCases.ts
// The P3 gate's same-name cases (spec §11 P3: "creation lane picks the right
// person on 20 hand-checked same-name cases"). A person authors each case:
// the name and descriptor as an episode gives them, and who the right person
// is (an X handle or a Wikipedia URL), or null when no namesake is right.
// Files live in __fixtures__/identify/*.json, each a JSON array of cases.
import fs from "fs";
import path from "path";
import { z } from "zod";
import type { CachedWebPerson } from "@/services/webPeopleSearch";

export const IdentifyCaseSchema = z.object({
  name: z.string().min(3),
  descriptor: z.string(),
  showName: z.string().min(1),
  episodeTitle: z.string().min(1),
  expected: z
    .object({ xHandle: z.string().min(1).nullable(), wikipediaUrl: z.string().url().nullable() })
    .refine((e) => Boolean(e.xHandle || e.wikipediaUrl), "name the right person by X handle or Wikipedia URL")
    .nullable(),
  labelledBy: z.string().min(1),
  labelledAt: z.string().min(1),
});
export type IdentifyCase = z.infer<typeof IdentifyCaseSchema>;

export const MIN_IDENTIFY_CASES = 20;

export function loadIdentifyCases(dir: string): IdentifyCase[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => z.array(IdentifyCaseSchema).parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
}

const trimUrl = (u: string) => u.toLowerCase().replace(/\/+$/, "");

export function pickMatches(c: IdentifyCase, person: CachedWebPerson | null): boolean {
  if (!c.expected) return person === null;
  if (!person) return false;
  const handle = c.expected.xHandle?.replace(/^@/, "").toLowerCase() ?? null;
  const wiki = c.expected.wikipediaUrl ? trimUrl(c.expected.wikipediaUrl) : null;
  return person.profiles.some((p) => {
    if (handle && p.platform === "x") {
      const h = (p.handle ?? p.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i)?.[1] ?? "").replace(/^@/, "").toLowerCase();
      if (h === handle) return true;
    }
    return Boolean(wiki && p.platform === "wikipedia" && trimUrl(p.url) === wiki);
  });
}
