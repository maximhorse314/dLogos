import { capitalize, numberWord } from "./format";
import type { MockLayer, ResearchDossier } from "./schema";
import type { SectionId } from "./sections";

export type SectionHeadCopy = { title: string; muted: string };

/**
 * Every section head, from the dossier alone, so the heads render at once (crawlers get them in
 * order) while the bodies stream (spec §4). The delphi two-tone form: a statement, then a muted line.
 */
export function sectionHeads(research: ResearchDossier, mock: MockLayer): Record<SectionId, SectionHeadCopy> {
  const first = research.identity.firstName;
  return {
    conversations: {
      title: `${capitalize(numberWord(research.appearances.length))} conversations.`,
      muted: `What ${first} said, and what moved people.`,
    },
    intelligence: { title: "The briefing.", muted: `Everything new about ${first}, read and sourced by our research agent.` },
    requested: { title: `Where fans want ${first} next.`, muted: `${mock.requested.length} shows, ranked by demand.` },
    topics: { title: `What fans want ${first} to talk about.`, muted: "Questions and themes, ranked by upvotes." },
    causes: {
      title: `The causes ${first} backs.`,
      muted: `Why they matter to ${first}, and what dLogos campaigns are raising for them.`,
    },
    fans: { title: `${first}'s biggest fans.`, muted: "The people building the case, ranked by the voters they brought." },
    live: { title: "Live.", muted: "Votes, pledges and questions as they land." },
  };
}
