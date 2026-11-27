// ops-runner/src/podcastIndex/speakers/identify.ts
// Spec §6.2 Step 5.2: pick by context, never by prominence. The web search
// ranks the most famous John Smith first; the guest is the John Smith whose
// headline fits what the episode says. One LLM call returns a key and the
// headline phrase that supports it; a phrase that is not in that headline
// (or no pick) means not_found.
import { IdentifyPickSchema, type IdentifyPick } from "@/schemas/podcast-index";
import type { CachedWebPerson } from "@/services/webPeopleSearch";
import type { Generate, LlmUsage } from "./llm";
import { nameNorm, squash } from "./text";

const MIN_PHRASE_CHARS = 4;

export function sameNamePeople(people: CachedWebPerson[], norm: string): CachedWebPerson[] {
  return people.filter((p) => nameNorm(p.name) === norm);
}

export function renderPeople(people: CachedWebPerson[]): string {
  return people.map((p, i) => `p${i + 1}: ${p.name}: ${p.headline || "(no headline)"}`).join("\n");
}

export function verifyPick(out: IdentifyPick, people: CachedWebPerson[]): CachedWebPerson | null {
  const m = out.key ? /^p(\d+)$/.exec(out.key) : null;
  const person = m ? people[Number(m[1]) - 1] : undefined;
  if (!person) return null;
  const phrase = squash(out.phrase);
  if (phrase.length < MIN_PHRASE_CHARS) return null;
  return ` ${squash(person.headline)} `.includes(` ${phrase} `) ? person : null;
}

export async function pickPerson(
  generate: Generate,
  input: { name: string; descriptor: string; showName: string; episodeTitle: string; people: CachedWebPerson[] },
): Promise<{ person: CachedWebPerson | null; usage: LlmUsage | null }> {
  if (input.people.length === 0) return { person: null, usage: null };
  const { data, usage } = await generate({
    promptKey: "speakers.identify_pick",
    schema: IdentifyPickSchema,
    variables: {
      name: input.name,
      descriptor: input.descriptor || "(nothing)",
      show_name: input.showName,
      episode_title: input.episodeTitle,
      people: renderPeople(input.people),
    },
  });
  return { person: verifyPick(data, input.people), usage };
}
