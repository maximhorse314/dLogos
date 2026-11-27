import type { NominationCatalystData, NominationQuestionData, NominationVoicesData } from "@/lib/share-templates/shared/types";

/** A nomination's inventory extras for its families: fans' words, the top question, the first catalyst. */
export interface NominationExtras {
  quotes: NominationVoicesData["quotes"];
  question: Pick<NominationQuestionData, "question" | "asker" | "wantCount">;
  catalyst: Pick<NominationCatalystData, "catalyst" | "descriptor">;
}

/** Nothing known: each family is withheld with its reason. */
export const EMPTY_EXTRAS: NominationExtras = {
  quotes: [],
  question: { question: null, asker: null, wantCount: null },
  catalyst: { catalyst: null, descriptor: null },
};
