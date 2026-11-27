// The event pages' show (`constants/podcastEvents.ts` names it by its production and staging slugs; the
// demo has it at the first) and one manager, a demo fan, so the four event routes render in demo mode and
// `check:skeletons` and the strict walk reach them. No responses: the host's list starts empty.
import type { Row } from "../store";
import { IDS } from "./ids";

export const eventPodcasts: Row[] = [
  {
    id: IDS.podcastBeyondTomorrow,
    name: "The Beyond Tomorrow Podcast",
    slug: "the-beyond-tomorrow-podcast-with-julian-issa-7bf16e9d",
    description: "Julian Issa's conversations about the future: AI, science and the people building it.",
    image_url: null,
    seo_image_url: null,
    host: null,
    page_config: null,
    total_episodes_count: 0,
    created_at: "2026-05-01T10:00:00Z",
    updated_at: "2026-05-01T10:00:00Z",
  },
];

export const podcastManagers: Row[] = [
  {
    id: IDS.managerBeyondTomorrow,
    podcast_id: IDS.podcastBeyondTomorrow,
    email: "marcus.webb@example.com",
    added_by_email: "ops@dlogos.xyz",
    created_at: "2026-05-01T10:00:00Z",
  },
];
