// ops-runner/src/podcastIndex/bakeoff/score.ts
// Bake-off scoring (spec §10): names are what resolution depends on, so the
// headline metric is how often a vendor spells the known surnames right.

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const tokens = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

export interface NameAccuracy {
  perName: Array<{ name: string; exact: number; near: number; full: number }>;
  /** exact / (exact + near) over all names; 1 when nothing was mentioned. */
  accuracy: number;
}

export function nameAccuracy(text: string, names: string[]): NameAccuracy {
  const words = tokens(text);
  const perName = names.map((name) => {
    const parts = tokens(name);
    const surname = parts[parts.length - 1];
    let exact = 0;
    let near = 0;
    let full = 0;
    words.forEach((w, i) => {
      if (w === surname) {
        exact++;
        if (parts.length > 1 && words[i - 1] === parts[parts.length - 2]) full++;
      } else if (surname.length >= 4 && w[0] === surname[0]) {
        const d = levenshtein(w, surname);
        if (d >= 1 && d <= 2) near++;
      }
    });
    return { name, exact, near, full };
  });
  const exact = perName.reduce((n, p) => n + p.exact, 0);
  const near = perName.reduce((n, p) => n + p.near, 0);
  return { perName, accuracy: exact + near === 0 ? 1 : exact / (exact + near) };
}

export interface Utterance {
  speaker: string;
  start: number;
  end: number;
  text: string;
}

export interface SpeakerSummary {
  speakers: number;
  shares: number[];
}

export function speakerShares(utterances: Utterance[]): SpeakerSummary {
  const time = new Map<string, number>();
  for (const u of utterances) time.set(u.speaker, (time.get(u.speaker) ?? 0) + Math.max(0, u.end - u.start));
  const total = [...time.values()].reduce((a, b) => a + b, 0);
  const shares = [...time.values()]
    .sort((a, b) => b - a)
    .map((t) => (total === 0 ? 0 : Math.round((t / total) * 100) / 100));
  return { speakers: time.size, shares };
}

/**
 * Where an MP3's ID3v2 tag ends (0 when there is none). A tag can hold
 * megabytes of chapter artwork (Lex Fridman #501: 18 MB), so the first bytes of
 * a file may contain no audio at all; a clip must start after the tag.
 */
export function id3TagEnd(head: Buffer): number {
  if (head.length < 10 || head.toString("latin1", 0, 3) !== "ID3") return 0;
  const size = ((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f);
  const footer = head[5] & 0x10 ? 10 : 0;
  return size + 10 + footer;
}
