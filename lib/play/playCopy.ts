/**
 * What a page's Spin and Swipe say. House register (docs/german-copy.md): the mechanism, plainly, no exclamation
 * marks, no hype words, no em dashes. Pure, so every line is pinned by a test.
 */

/** Words that make a "host" a company or a feed rather than a person (hosts are often stored as a domain or a network). */
const NOT_A_PERSON = /\b(podcast|podcasts|media|network|networks|radio|studio|studios|productions|inc|llc|ltd|news|show|daily|official|team|staff|group|fm|tv)\b/i;

/** A person's name as a host: two to four words of letters, not a domain, not a company. */
export function looksLikePersonName(value: string | null | undefined): boolean {
  const v = (value ?? "").trim();
  if (!v || v.length > 40 || /[.@/:&,|0-9]/.test(v) || NOT_A_PERSON.test(v)) return false;
  const words = v.split(/\s+/);
  return words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]*$/.test(w));
}

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export interface PlayCopy {
  title: string;
  subtitle: string;
}

export function podcastSpinCopy(podcast: { name: string; host?: string | null }): PlayCopy {
  const host = podcast.host?.trim();
  return {
    title: host && looksLikePersonName(host) ? `Who should ${host} talk to next?` : `Who should ${podcast.name} book next?`,
    subtitle: "One pull, one guest. Your vote goes on this show's leaderboard.",
  };
}

export function speakerSpinCopy(name: string): PlayCopy {
  return {
    title: `Which show should ${name} go on next?`,
    subtitle: `One pull, one show. Your vote counts for ${firstNameOf(name)} there.`,
  };
}

export function podcastSwipeCopy(showName: string): PlayCopy {
  return { title: `Match ${showName} with the perfect guest`, subtitle: "One at a time. Right to vote, left to skip." };
}

export function speakerSwipeCopy(name: string): PlayCopy {
  return { title: `Match ${firstNameOf(name)} with the perfect show`, subtitle: "One at a time. Right to vote, left to skip." };
}
