import { Suspense, type JSX } from "react";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { sectionHeads } from "../../_lib/copy";
import type { PageModel } from "../../_lib/model";
import { SECTIONS, type SectionId } from "../../_lib/sections";
import { SectionHead } from "../SectionHead";
import { ConversationsBody, ConversationsSkeleton } from "./Conversations";
import { IntelligenceBody, IntelligenceSkeleton } from "./Intelligence";
import { RequestedBody, RequestedSkeleton } from "./Requested";
import { TopicsBody, TopicsSkeleton } from "./Topics";
import { CausesBody, CausesSkeleton } from "./Causes";
import { FansBody, FansSkeleton } from "./Fans";
import { LiveBody, LiveSkeleton } from "./Live";
import s from "../endgame.module.css";

type Entry = {
  Body: (props: { model: PageModel }) => Promise<JSX.Element>;
  Skeleton: (props: { model: PageModel }) => JSX.Element;
  label: string;
};

/** Section id → body and skeleton. Each section task adds its entry; an id without one renders nothing yet. */
const REGISTRY: Partial<Record<SectionId, Entry>> = {
  conversations: { Body: ConversationsBody, Skeleton: ConversationsSkeleton, label: "Conversations" },
  intelligence: { Body: IntelligenceBody, Skeleton: IntelligenceSkeleton, label: "The briefing" },
  requested: { Body: RequestedBody, Skeleton: RequestedSkeleton, label: "Requested" },
  topics: { Body: TopicsBody, Skeleton: TopicsSkeleton, label: "Topics" },
  causes: { Body: CausesBody, Skeleton: CausesSkeleton, label: "Causes" },
  fans: { Body: FansBody, Skeleton: FansSkeleton, label: "Biggest fans" },
  live: { Body: LiveBody, Skeleton: LiveSkeleton, label: "Live" },
};

/**
 * Every section in page order: its anchor, its head (at once, from the dossier), and its body
 * behind an error boundary and a Suspense boundary whose fallback is shaped like the body.
 */
export function SectionSlots({ model }: { model: PageModel }) {
  const heads = sectionHeads(model.research, model.mock);
  return (
    <>
      {SECTIONS.map(({ id }) => {
        const entry = REGISTRY[id];
        if (!entry) return null;
        const { Body, Skeleton, label } = entry;
        return (
          <section key={id} id={id} className={s.section} aria-labelledby={`${id}-title`}>
            <div className={s.container}>
              <SectionHead id={id} {...heads[id]} />
              <SectionErrorBoundary
                sectionId={id}
                fallback={<p className={s.failed}>{label} could not load. The rest of the page is unaffected.</p>}
              >
                <Suspense fallback={<Skeleton model={model} />}>
                  <Body model={model} />
                </Suspense>
              </SectionErrorBoundary>
            </div>
          </section>
        );
      })}
    </>
  );
}
