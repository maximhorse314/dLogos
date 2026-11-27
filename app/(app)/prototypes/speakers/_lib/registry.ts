import hassabisResearch from "../_data/research/hassabis.json";
import lebronResearch from "../_data/research/lebron.json";
import mamdaniResearch from "../_data/research/mamdani.json";
import muskResearch from "../_data/research/musk.json";
import { hassabisMock } from "../_data/mock/hassabis";
import { lebronMock } from "../_data/mock/lebron";
import { mamdaniMock } from "../_data/mock/mamdani";
import { muskMock } from "../_data/mock/musk";
import { MockLayerSchema, ResearchDossierSchema, SPEAKER_KEYS, type MockLayer, type ResearchDossier, type SpeakerKey } from "./schema";

export type SpeakerEntry = { research: ResearchDossier; mock: MockLayer };

const RAW: Record<SpeakerKey, { research: unknown; mock: unknown }> = {
  hassabis: { research: hassabisResearch, mock: hassabisMock },
  mamdani: { research: mamdaniResearch, mock: mamdaniMock },
  lebron: { research: lebronResearch, mock: lebronMock },
  musk: { research: muskResearch, mock: muskMock },
};

export function isSpeakerKey(value: string): value is SpeakerKey {
  return (SPEAKER_KEYS as readonly string[]).includes(value);
}

const parsed = new Map<SpeakerKey, SpeakerEntry>();

/** The speaker's dossier and mock layer, parsed once per process. A bad file throws: a test or build error, never a quiet wrong render. */
export function speakerEntry(key: SpeakerKey): SpeakerEntry {
  const hit = parsed.get(key);
  if (hit) return hit;
  const raw = RAW[key];
  const entry = { research: ResearchDossierSchema.parse(raw.research), mock: MockLayerSchema.parse(raw.mock) };
  parsed.set(key, entry);
  return entry;
}

const PROD_SUPABASE_REF = "dicjduxihmitmrniptqe";

/** The speaker's slug in this deployment's database: prod when NEXT_PUBLIC_SUPABASE_URL is the prod project, staging otherwise. */
export function voteSlug(slug: { prod: string; staging: string | null }, supabaseUrl: string): string {
  return supabaseUrl.includes(PROD_SUPABASE_REF) ? slug.prod : (slug.staging ?? slug.prod);
}
