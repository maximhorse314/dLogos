// Hardcoded Growth-team Linear ids for the "Simple Campaign Template 2" flow. Fetched
// live via the SDK on 2026-07-21 (see project journal j79) — re-verify if the Growth
// team's states/labels/members are ever renamed or removed in Linear.
export const GROWTH_TEAM_ID = "1f6ad712-52b7-4a3a-9502-ca49a5f5efcd";

export const GROWTH_STATE_IDS = {
  backlog: "a66dc81a-32ff-4730-92b4-61fe4a5f0f3f",
} as const;

export const GROWTH_LABEL_IDS = {
  copy: "3b3fbf0a-0187-4abc-88a2-1ce91a5b523f",
  contentAndCopy: "0db4d62d-f738-4653-a4b7-393a2aeca7d6",
  designAndVisualAssets: "765c56ef-e64c-4ca7-8184-5e14c0d2b594",
  distributionAndOutreach: "ea2ff091-bcbc-4ede-be99-2278fe304ee9",
  strategyOpsAndPlanning: "cae29855-4247-42ae-ae73-e007ed37a597",
} as const;

export const GROWTH_USER_IDS = {
  pruthvi: "f9c59b52-3382-4a03-afd0-da982bf15d1f",
  brian: "e9c7f000-538e-470d-9878-5347f675170b",
  dagim: "60a4e594-e65c-4d69-be75-9d13108fec92",
  arnob: "8745f13e-5501-4f00-b487-08df93ac5fd5",
  // Fetched live 2026-08-10 off the real Lite-tier reference projects (LITE CAMPAIGN:
  // Dario Amodei x Hard Fork / Andrew Wilson x Candace Owens) — Lite issues are the
  // first place the campaign templates assign outside the four names above.
  tj: "2b048b35-841f-4968-a869-8c18e82c09ac",
  sufyan: "85abb0e8-7f59-4984-af6c-4ba4530583d1",
} as const;
