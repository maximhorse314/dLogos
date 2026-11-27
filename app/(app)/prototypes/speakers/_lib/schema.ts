import { z } from "zod";

/**
 * The speaker endgame prototype's data shapes (spec:
 * docs/archive/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md §6).
 *
 * The research dossier is REAL: every external fact carries a source URL. The mock
 * layer is invented dLogos activity (Ankit's ruling, covered by the page's Prototype
 * mark). Both are parsed once at load and in tests, so a malformed fact fails loudly
 * instead of rendering wrong.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isoDate = z.string().regex(ISO_DATE, "a YYYY-MM-DD date");
const httpsUrl = z
  .string()
  .url()
  .refine((u) => u.startsWith("https://"), "an https URL");
const youtubeId = z.string().regex(/^[A-Za-z0-9_-]{11}$/, "an 11-character YouTube id");

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Our own prose, in the German register (docs/german-copy.md): no em or en dashes, no exclamation marks. */
const prose = z
  .string()
  .min(1)
  .refine((t) => !/[–—]/.test(t), "no em or en dashes in our prose")
  .refine((t) => !t.includes("!"), "no exclamation marks in our prose");

/** A verbatim quote from the speaker: at most 15 words, always shown with its source. */
const shortQuote = z
  .string()
  .min(1)
  .refine((t) => wordCount(t) <= 15, "a quote is at most 15 words");

const SourceSchema = z.object({ url: httpsUrl, publisher: z.string().min(1) });

export const SPEAKER_KEYS = ["hassabis", "mamdani", "lebron", "musk"] as const;
export const SpeakerKeySchema = z.enum(SPEAKER_KEYS);
export type SpeakerKey = z.infer<typeof SpeakerKeySchema>;

/** A dLogos slug per database: prod (dlogos.xyz) and staging (testnet, previews, local). They differ. */
const DlogosSlugSchema = z.object({ prod: z.string().min(1), staging: z.string().min(1).nullable() });
export type DlogosSlug = z.infer<typeof DlogosSlugSchema>;

/** A show. The mock layer's shows carry their dLogos slugs, so a Vote can lock the pair; research appearances leave them out. */
const ShowRefSchema = z.object({ name: z.string().min(1), artworkUrl: httpsUrl, dlogosSlug: DlogosSlugSchema.optional() });
export type ShowRef = z.infer<typeof ShowRefSchema>;

const IdentitySchema = z.object({
  name: z.string().min(1),
  firstName: z.string().min(1),
  role: prose,
  domains: z.array(z.string().min(1)).min(1).max(3),
  portraitUrl: httpsUrl,
  sameAs: z.array(httpsUrl).min(1),
  awards: z.array(z.string().min(1)),
  xHandle: z
    .string()
    .regex(/^[A-Za-z0-9_]{1,15}$/)
    .nullable(),
  dlogosSlug: DlogosSlugSchema,
});

const MomentSchema = z.object({
  atSec: z.number().int().nonnegative(),
  label: prose,
  quote: shortQuote.nullable(),
});

const AppearanceSchema = z.object({
  id: z.string().min(1),
  show: ShowRefSchema,
  title: z.string().min(1),
  date: isoDate,
  durationSec: z.number().int().positive(),
  url: httpsUrl,
  youtubeId: youtubeId.nullable(),
  takeaways: z.array(prose).length(3),
  moments: z.array(MomentSchema).max(2),
  source: SourceSchema,
});

const ClipSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  youtubeId,
  showName: z.string().min(1),
  date: isoDate,
  durationSec: z.number().int().positive(),
  startSec: z.number().int().nonnegative(),
  source: SourceSchema,
});

export const BRIEF_KINDS = ["news", "paper", "book", "podcast", "talk"] as const;

const BriefItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(BRIEF_KINDS),
  title: prose,
  summary: prose,
  whyItMatters: prose,
  date: isoDate,
  publisher: z.string().min(1),
  url: httpsUrl,
});

const CauseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  org: z.object({
    name: z.string().min(1),
    url: httpsUrl,
    logoUrl: httpsUrl.nullable(),
    everyOrgSlug: z.string().min(1).nullable(),
  }),
  why: z.object({ context: prose, quote: shortQuote.nullable(), source: SourceSchema }),
  giving: z
    .array(
      z.object({
        label: prose,
        amountUsd: z.number().positive().nullable(),
        year: z.number().int().min(1990).max(2030).nullable(),
        source: SourceSchema,
      }),
    )
    .min(1),
  initiatives: z.array(z.string().min(1)).max(4),
});

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  return Array.from(dupes);
}

export const ResearchDossierSchema = z
  .object({
    key: SpeakerKeySchema,
    researchedAt: isoDate,
    identity: IdentitySchema,
    appearances: z.array(AppearanceSchema).min(6).max(10),
    clips: z.array(ClipSchema).min(3).max(6),
    briefing: z.object({
      synthesis: z.array(prose).length(3),
      items: z.array(BriefItemSchema).min(12).max(20),
    }),
    causes: z.array(CauseSchema).min(2).max(3),
  })
  .superRefine((d, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    const moments = d.appearances.reduce((n, a) => n + a.moments.length, 0);
    if (moments < 4) issue("at least 4 timestamped moments across the appearances");
    d.appearances.forEach((a, i) => {
      if (i > 0 && a.date > d.appearances[i - 1].date) issue(`appearances must be newest first (${a.id})`);
      if (a.date > d.researchedAt) issue(`${a.id}: dated after the research date`);
      for (const m of a.moments) if (m.atSec >= a.durationSec) issue(`${a.id}: a moment past the episode's end`);
    });
    for (const item of d.briefing.items) if (item.date > d.researchedAt) issue(`${item.id}: dated after the research date`);
    for (const clip of d.clips) if (clip.date > d.researchedAt) issue(`${clip.id}: dated after the research date`);
    const ids = [...d.appearances, ...d.clips, ...d.briefing.items, ...d.causes].map((x) => x.id);
    for (const id of duplicates(ids)) issue(`duplicate id ${id}`);
  });

export type ResearchDossier = z.infer<typeof ResearchDossierSchema>;
export type ResearchDossierInput = z.input<typeof ResearchDossierSchema>;
export type Appearance = ResearchDossier["appearances"][number];
export type Moment = Appearance["moments"][number];
export type Clip = ResearchDossier["clips"][number];
export type Briefing = ResearchDossier["briefing"];
export type BriefItem = Briefing["items"][number];
export type BriefKind = (typeof BRIEF_KINDS)[number];
export type Cause = ResearchDossier["causes"][number];

export const LIVE_KINDS = ["vote", "pledge", "question", "share", "follow"] as const;
export type LiveKind = (typeof LIVE_KINDS)[number];

export const MockLayerSchema = z.object({
  fanCount: z.number().int().positive(),
  requested: z
    .array(
      z.object({
        id: z.string().min(1),
        show: ShowRefSchema,
        votes: z.number().int().positive(),
        weekly: z.array(z.number().int().nonnegative()).length(8),
        backerIds: z.array(z.string().min(1)).max(3),
      }),
    )
    .min(5)
    .max(10),
  topics: z
    .array(
      z.object({
        id: z.string().min(1),
        kind: z.enum(["question", "theme"]),
        text: prose,
        upvotes: z.number().int().nonnegative(),
        showId: z.string().min(1).nullable(),
      }),
    )
    .min(6)
    .max(10),
  campaigns: z
    .array(
      z.object({
        id: z.string().min(1),
        // Only the first two causes: every dossier has at least two.
        causeIndex: z.number().int().min(0).max(1),
        showId: z.string().min(1),
        pledgedUsd: z.number().int().positive(),
        goalUsd: z.number().int().positive(),
        backers: z.number().int().positive(),
      }),
    )
    .min(2)
    .max(6),
  fans: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        votes: z.number().int().positive(),
        recruited: z.number().int().nonnegative(),
        questions: z.number().int().nonnegative(),
        pledgedUsd: z.number().int().nonnegative(),
        firstBackedAt: isoDate,
      }),
    )
    .min(9)
    .max(12),
  live: z
    .array(
      z.object({
        id: z.string().min(1),
        kind: z.enum(LIVE_KINDS),
        fanId: z.string().min(1),
        showId: z.string().min(1).nullable(),
        amountUsd: z.number().int().positive().nullable(),
        text: prose.nullable(),
        minutesAgo: z.number().int().nonnegative(),
      }),
    )
    .min(12)
    .max(24),
  // Mock dLogos share counts for the real clips, by position, highest first.
  clipShares: z.array(z.number().int().nonnegative()).length(6),
});

export type MockLayer = z.infer<typeof MockLayerSchema>;
export type MockLayerInput = z.input<typeof MockLayerSchema>;
export type RequestedShow = MockLayer["requested"][number];
export type Topic = MockLayer["topics"][number];
export type Campaign = MockLayer["campaigns"][number];
export type Fan = MockLayer["fans"][number];
export type LiveEvent = MockLayer["live"][number];
