import { defineSection } from "@/components/admin/manage/types";
import { TopicsReview, type TopicRow } from "@/components/admin/ui/shared/TopicsReview";
import { hubTopicsAction } from "@/app/_shared/admin/hubActions";
import { TopicItemSchema } from "@/schemas/seeding";
import { nominationVars, nomineeFilter } from "./_shared";

export const topicsQuestions = defineSection<TopicRow>({
  id: "topics_questions",
  label: "Topics & Questions",
  surface: "nomination",
  ai: {
    promptKey: "nomination.topics_questions",
    variables: nominationVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      // The hub's topics read (`hubTopicsAction`, the same rows the page shows). No `source`
      // filter: admins need to see and moderate fan-submitted topics/questions here too, not just
      // AI-seeded ones (that's what the `source` badge in TopicsReview is for).
      const filter = nomineeFilter(ctx, "speakerProfileId", "speakerXHandle");
      const res = await hubTopicsAction(accessToken, { podcastId: ctx.podcast_id, ...filter });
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
      // Append — new rows go to the bottom (consistent across manage + seed).
      { label: "Add topic",    apply: (items) => [...items, { type: "statement", title: "", description: "" }] },
      { label: "Add question", apply: (items) => [...items, { type: "question",  title: "", description: "" }] },
    ],
  },
});
