import type { CSSProperties } from "react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "@/app/_shared/styles/polls.module.css";
import { PollCard } from "@/app/_shared/sections/polls/islands/PollCard";
import { Bone, skeletonId, skeletonTarget, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { loadRelated } from "../_lib/loaders";
import { RELATED_SLOTS, relatedDefault } from "../_lib/pollFit";

const vars = (v: Record<string, string | number>) => v as CSSProperties;

/**
 * The related polls while they stream: the section in its own markup (the heading's text as a bone)
 * and a card bone per related poll in the board's grid, each as tall as its card at the column's
 * width (`_lib/pollFit.ts`); the page's related fit sets the count and the shapes, and hides the
 * section when the poll has none.
 */
export function RelatedPollsSkeleton() {
  return (
    <section className={`${e.section} flow-root`} aria-hidden="true" style={{ display: "var(--sk-d-related,flow-root)" }} {...skeletonId("poll-related")}>
      <div className={e.sectionHeadRow}>
        <h2 className={e.sectionTitle}>
          <TextBone text="More on this show" />
        </h2>
      </div>
      {/* flow-root: the grid's negative bottom margin (`.skGrid`) stays inside the section. */}
      <div className={`${s.grid} ${s.skGrid}`} style={vars({ "--n": `var(--sk-rn,${RELATED_SLOTS})` })}>
        {Array.from({ length: RELATED_SLOTS }, (_, i) => {
          const { w, a } = relatedDefault(i);
          return (
            <div key={i} className={s.skSlot} style={vars({ "--i": i, "--w": `var(--sk-rw${i},${w})`, "--a": `var(--sk-ra${i},${a})` })}>
              <Bone className={`${s.skSlotBone} rounded-[18px]`} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** "More on this show" / "More about this guest" — `PollDetail`'s related
 *  section, streamed on its own read. Renders nothing when there are none. */
export async function RelatedPolls({ slug }: { slug: string }) {
  const related = await loadRelated(slug);
  const subject = related[0]?.subject;
  if (!subject) return null;
  return (
    <section className={e.section} {...skeletonTarget("poll-related")}>
      <div className={e.sectionHeadRow}>
        <h2 className={e.sectionTitle}>{subject.type === "podcast" ? "More on this show" : "More about this guest"}</h2>
      </div>
      <div className={s.grid}>
        {related.map((p) => (
          <PollCard key={p.id} poll={p} surface="polls_permalink_related" />
        ))}
      </div>
    </section>
  );
}
