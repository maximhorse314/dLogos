import { ChevronUp } from "lucide-react";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { rankTopics } from "../../_lib/derive";
import { formatInt } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { RequestedShow, Topic } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import s from "../endgame.module.css";

function TopicRow({ topic, show }: { topic: Topic; show: RequestedShow | undefined }) {
  return (
    <li className={s.topicRow}>
      <span className={s.upvote}>
        <ChevronUp className="h-4 w-4" aria-hidden />
        <span className={s.upvoteCount}>{formatInt(topic.upvotes)}</span>
        <span className={s.srOnly}> upvotes</span>
      </span>
      <div className={s.topicBody}>
        <p className={s.topicText}>{topic.text}</p>
        <p className={s.topicShow}>
          {show ? (
            <>
              <ShowPlate show={show.show} sizes="24px" className={s.topicPlate} />
              <span>For {show.show.name}</span>
            </>
          ) : (
            <span>For any show</span>
          )}
        </p>
      </div>
    </li>
  );
}

function Column({ title, topics, shows }: { title: string; topics: Topic[]; shows: Map<string, RequestedShow> }) {
  if (topics.length === 0) return null;
  return (
    <div className={cn(s.topicColumn, s.card)}>
      <h3 className={s.h3}>{title}</h3>
      <ol className={s.topicList} aria-label={title}>
        {topics.map((topic) => (
          <TopicRow key={topic.id} topic={topic} show={topic.showId ? shows.get(topic.showId) : undefined} />
        ))}
      </ol>
    </div>
  );
}

/** Topics (spec §3): the questions and themes fans want covered, most upvoted first, each tied to a show where it has one. */
export async function TopicsBody({ model }: { model: PageModel }) {
  const { topics, shows } = await loadSection(model, "topics");
  const ranked = rankTopics(topics);
  const byId = new Map(shows.map((show) => [show.id, show]));
  return (
    <div className={cn(s.topics, s.reveal)} data-section-body>
      <Column title="Questions" topics={ranked.filter((t) => t.kind === "question")} shows={byId} />
      <Column title="Themes" topics={ranked.filter((t) => t.kind === "theme")} shows={byId} />
    </div>
  );
}

/** The streaming fallback: two columns of upvoted rows. */
export function TopicsSkeleton() {
  return (
    <div className={s.topics} aria-busy="true" aria-label="Loading the topics">
      {[0, 1].map((column) => (
        <div key={column} className={cn(s.topicColumn, s.card)}>
          <Bone className={s.boneLineS} />
          <div className={s.topicList}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={s.topicRow}>
                <Bone className={s.boneUpvote} />
                <div className={s.boneStack}>
                  <Bone className={s.boneLineL} />
                  <Bone className={s.boneLineS} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
