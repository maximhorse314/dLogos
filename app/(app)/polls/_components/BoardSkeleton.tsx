import type { CSSProperties } from "react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "@/app/_shared/styles/polls.module.css";
import { Bone, skeletonId, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { POLLS_BOARD_LIMIT } from "@/app/_shared/sections/polls/reads";
import { BOARD_REFERENCE, slotDefault } from "../_lib/boardFit";

/**
 * The board while its read streams: the sticky toolbar in the board's own markup (the search row,
 * the category pills, Filters and sort, with bones for their labels, so it wraps where the board
 * does at every width) and a card bone per poll the board can hold, in the board's own grid, each
 * as tall as its card at the column's width (`_lib/boardFit.ts`). The defaults are the reference
 * board; the page's fit corrects the count and the cards' shapes to this build's polls.
 */
const PILLS = ["All categories", "Technology", "Finance", "Politics"];
const SORTS = ["Most voted", "Newest", "Answered"];

const vars = (v: Record<string, string | number>) => v as CSSProperties;

export function BoardSkeleton() {
  return (
    <div aria-hidden="true" {...skeletonId("polls-board")}>
      <div className={e.toolbar}>
        <div className={e.container}>
          <div className={e.toolbarRow}>
            <div className={e.searchWrap}>
              <span className="text-[15px]">
                <TextBone text="Search polls..." />
              </span>
            </div>
          </div>
          <div className={e.filterRow}>
            <div className={e.pillRow}>
              {PILLS.map((label) => (
                <span key={label} className={e.pill}>
                  <TextBone text={label} />
                </span>
              ))}
            </div>
            <div className={e.filterEnd}>
              <span className={`${e.pill} ${s.showTrigger}`}>
                <TextBone text="Filters" />
              </span>
              <div className={e.sortSeg}>
                {SORTS.map((label) => (
                  <span key={label} className={e.sortSegBtn}>
                    <TextBone text={label} />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className={e.container}>
        {/* flow-root: the grid's negative bottom margin (`.skGrid`) stays inside the section. */}
        <section className={`${e.section} flow-root`}>
          <div className={e.sectionHeadRow}>
            <h2 className={e.sectionTitle}>Open questions</h2>
          </div>
          <div className={`${s.grid} ${s.skGrid}`} style={vars({ "--n": `var(--sk-n,${BOARD_REFERENCE.length})` })}>
            {Array.from({ length: POLLS_BOARD_LIMIT }, (_, i) => {
              const { w, a } = slotDefault(i);
              return (
                <div key={i} className={s.skSlot} style={vars({ "--i": i, "--w": `var(--sk-w${i},${w})`, "--a": `var(--sk-a${i},${a})` })}>
                  <Bone className={`${s.skSlotBone} rounded-[18px]`} />
                </div>
              );
            })}
          </div>
          <p className={s.empty} style={{ display: "var(--sk-d-empty,none)" }}>
            <TextBone text="No polls are open right now." />
          </p>
        </section>
      </div>
    </div>
  );
}
