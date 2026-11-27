import { SwipeMini } from "./swipe/SwipeMini";
import { loadSwipeDeckFor } from "./load";
import { RecordScreen } from "./islands/RecordScreen";
import type { SwipeDeckData, SwipeScope, SwipeSurface } from "@/lib/swipe/types";
import s from "./play.module.css";

interface PageSwipeProps {
  scope: SwipeScope;
  surface: Exclude<SwipeSurface, "swipe">;
  title: string;
  subtitle: string;
  /** The deck, already read by the page in its own statement (`pagePlayOf`); null when that read failed. Absent: read here. */
  data?: SwipeDeckData | null;
}

/**
 * A page's own Swipe (server): the page's nominations one at a time, right to vote, left to skip,
 * in the frame the page's Spin stands in. The deck is read here (content tier, keyed by the page's
 * subject); nothing renders when it is empty.
 */
export async function PageSwipe({ scope, surface, title, subtitle, data: preRead }: PageSwipeProps) {
  const data = preRead !== undefined ? preRead : await loadSwipeDeckFor(scope.podcastId ?? null, scope.nomineeProfileId ?? null);
  if (data && data.rooms.length === 0) return null;
  return (
    <section data-page-swipe={surface}>
      <div className={`${s.frame} ${s.wide}`}>
        <div>
          <p className={s.kicker}>Swipe</p>
          <h3 className={`${s.title} font-author`}>{title}</h3>
          {subtitle && <p className={s.sub}>{subtitle}</p>}
        </div>
        <div className={s.deck}>
          <SwipeMini data={data} surface={surface} tone="page" expandHref={null} />
        </div>
        <RecordScreen />
      </div>
    </section>
  );
}
