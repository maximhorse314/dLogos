import { Fragment } from "react";
import { ArrowUpRight, BookOpen, FlaskConical, Mic, Newspaper, Presentation, type LucideIcon } from "lucide-react";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { sourceCount } from "../../_lib/derive";
import { formatDate } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import { BRIEF_KINDS, type BriefKind } from "../../_lib/schema";
import { AgentGlyph } from "../AgentGlyph";
import { Bone } from "../Bone";
import s from "../endgame.module.css";

const KIND: Record<BriefKind, { one: string; many: string; Icon: LucideIcon }> = {
  news: { one: "News", many: "News", Icon: Newspaper },
  paper: { one: "Paper", many: "Papers", Icon: FlaskConical },
  book: { one: "Book", many: "Books", Icon: BookOpen },
  podcast: { one: "Podcast", many: "Podcasts", Icon: Mic },
  talk: { one: "Talk", many: "Talks", Icon: Presentation },
};

/** How many entries show under "All" before "Show all" (endgame.module.css carries the same number). */
const VISIBLE = 8;

/**
 * Intelligence (spec §3): the research agent's briefing. Every entry is server markup with its
 * source; the filter is CSS only (radio inputs + :has()), so crawlers read every entry.
 */
export async function IntelligenceBody({ model }: { model: PageModel }) {
  const { briefing, sources, researchedAt } = await loadSection(model, "intelligence");
  const items = [...briefing.items].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const kinds = BRIEF_KINDS.filter((k) => items.some((item) => item.kind === k));
  return (
    <div className={cn(s.sheet, s.card, s.reveal)} data-section-body>
      <div className={s.sheetHead}>
        <div className={s.agent}>
          <AgentGlyph />
          <div>
            <p className={s.agentName}>dLogos research agent</p>
            <p className={s.meta}>
              Compiled from {sources} sources, as of {formatDate(researchedAt)}
            </p>
          </div>
        </div>
        <fieldset className={s.filters}>
          <legend className={s.srOnly}>Filter the briefing</legend>
          <input type="radio" name="brief-filter" id="brief-all" value="all" defaultChecked className={s.filterInput} />
          <label htmlFor="brief-all" className={s.filterLabel}>
            All
          </label>
          {kinds.map((k) => (
            <Fragment key={k}>
              <input type="radio" name="brief-filter" id={`brief-${k}`} value={k} className={s.filterInput} />
              <label htmlFor={`brief-${k}`} className={s.filterLabel}>
                {KIND[k].many}
              </label>
            </Fragment>
          ))}
        </fieldset>
      </div>

      <div className={s.synthesis}>
        <p className={s.synthesisLabel}>This month</p>
        <ul className={s.synthesisList}>
          {briefing.synthesis.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>

      <ol className={s.entries}>
        {items.map((item) => {
          const { one, Icon } = KIND[item.kind];
          return (
            <li key={item.id} className={s.entry} data-kind={item.kind}>
              <div className={s.entryWhen}>
                <time dateTime={item.date}>{formatDate(item.date)}</time>
                <span className={s.kind}>
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {one}
                </span>
              </div>
              <article>
                <h3 className={s.entryTitle}>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title}
                  </a>
                </h3>
                <p className={s.entrySummary}>{item.summary}</p>
                <p className={s.entryWhy}>{item.whyItMatters}</p>
                <p className={s.entrySource}>
                  {item.publisher}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </p>
              </article>
            </li>
          );
        })}
      </ol>

      {items.length > VISIBLE ? (
        <div className={s.moreRow}>
          <input type="checkbox" id="brief-more" className={s.filterInput} />
          <label htmlFor="brief-more" className={s.moreLabel}>
            Show all {items.length}
          </label>
        </div>
      ) : null}
    </div>
  );
}

/** The streaming fallback, and the agentic moment: status lines cycle while a scan line crosses ghost rows. */
export function IntelligenceSkeleton({ model }: { model: PageModel }) {
  const sources = sourceCount(model.research);
  return (
    <div className={cn(s.sheet, s.card)} aria-busy="true" aria-label="The research agent is compiling the briefing">
      <div className={s.sheetHead}>
        <div className={s.agent}>
          <AgentGlyph working />
          <div>
            <p className={s.agentName}>dLogos research agent</p>
            <p className={s.agentStatus}>
              <span>Reading {sources} sources</span>
              <span>Cross-checking dates and figures</span>
              <span>Writing the briefing</span>
            </p>
          </div>
        </div>
      </div>
      <div className={s.agentWork}>
        <span className={s.scan} aria-hidden />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={s.ghostRow}>
            <Bone className={s.boneLineS} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineL} />
              <Bone className={s.boneLineL} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
