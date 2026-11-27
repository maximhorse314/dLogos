import { lastHour, liveLines, sourceCount, type LastHour, type LiveLine } from "./derive";
import type { PageModel } from "./model";
import type {
  Appearance,
  Briefing,
  Campaign,
  Cause,
  Clip,
  Fan,
  MockLayer,
  RequestedShow,
  ResearchDossier,
  Topic,
} from "./schema";
import type { SectionId } from "./sections";
import { sectionDelayMs } from "./stream";

export type SectionData = {
  conversations: { appearances: Appearance[]; clips: Clip[]; clipShares: number[] };
  intelligence: { briefing: Briefing; sources: number; researchedAt: string };
  requested: { shows: RequestedShow[]; fans: Fan[] };
  topics: { topics: Topic[]; shows: RequestedShow[] };
  causes: { causes: Cause[]; campaigns: Campaign[]; shows: RequestedShow[] };
  fans: { fans: Fan[]; fanCount: number };
  live: { lines: LiveLine[]; lastHour: LastHour };
};

const PICK: { [S in SectionId]: (research: ResearchDossier, mock: MockLayer) => SectionData[S] } = {
  conversations: (r, m) => ({ appearances: r.appearances, clips: r.clips, clipShares: m.clipShares }),
  intelligence: (r) => ({ briefing: r.briefing, sources: sourceCount(r), researchedAt: r.researchedAt }),
  requested: (_r, m) => ({ shows: m.requested, fans: m.fans }),
  topics: (_r, m) => ({ topics: m.topics, shows: m.requested }),
  causes: (r, m) => ({ causes: r.causes, campaigns: m.campaigns, shows: m.requested }),
  fans: (_r, m) => ({ fans: m.fans, fanCount: m.fanCount }),
  live: (_r, m) => ({ lines: liveLines(m), lastHour: lastHour(m) }),
};

/**
 * A section's data after its staged delay (spec §5): the seam a real read would replace. The delay
 * exists so the skeletons are visible in a demo; it is zero with ?stream=off.
 */
export async function loadSection<S extends SectionId>(model: PageModel, section: S): Promise<SectionData[S]> {
  const ms = sectionDelayMs(section, model.profile);
  if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
  return PICK[section](model.research, model.mock);
}
