import { defineSection } from "@/components/admin/manage/types";
import { TopicsReview, type TopicRow } from "@/components/admin/ui/shared/TopicsReview";
import { hubTopicsAction } from "@/app/_shared/admin/hubActions";
import { TopicItemSchema } from "@/schemas/seeding";
import { podcastSeedVars } from "./_seedShared";

// New-pipeline podcast section: podcast-level Topics & Questions (topics table,
// speaker_x_handle NULL). Distinct id from the nomination `topics_questions`
// so SEED_SECTIONS (keyed by id) doesn't collide.
export const topicsQuestions = defineSection<TopicRow>({
  id: "podcast_topics_questions",
  label: "Topics & Questions",
  surface: "podcast",
  ai: {
    promptKey: "podcast.topics_questions",
    variables: podcastSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      // The hub's topics read (`hubTopicsAction`, the same rows the page shows). No `source`
      // filter: see nomination/topicsQuestions.ts for why.
      const res = await hubTopicsAction(accessToken, { podcastId: ctx.podcast_id });
      if (!res.success) throw new Error(res.message || "Couldn’t load the topics.");
      return res.data.map((t) => ({
        id: t.id,
        type: t.type as "statement" | "question",
        title: t.title,
        description: t.description ?? "",
        is_featured: !!t.is_featured,
        source: (t.source === "ai" ? "ai" : "user") as "ai" | "user",
      }));
    },
  },
  save: {
    attributable: true,
  },
  review: {
    Component: TopicsReview,
    rowSchema: TopicItemSchema,
    props: { title: "Topics & Questions", addRowLabel: "Add topic / question" },
    addActions: [
      { label: "Add topic", apply: (items) => [...items, { type: "statement", title: "", description: "" }] },
      { label: "Add question", apply: (items) => [...items, { type: "question", title: "", description: "" }] },
    ],
  },
});
