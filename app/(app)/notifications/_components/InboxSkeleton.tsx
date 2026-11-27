import { Bone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import s from "./notifications.module.css";

/**
 * The inbox until the viewer's action answers: its header, then the filters and the rows at the fan's inbox's
 * height (`--nf-l-*`, the page's `fit` viewer hole, `_lib/inboxFit.ts`; six rows' 472 px by default). Until the fit
 * lands the list's bones keep their box unseen (`--nf-v`), so nothing painted is resized. The region and this
 * skeleton share a screen-tall minimum (`.inbox`).
 */
export function InboxSkeleton() {
  return (
    <div className={s.inbox} {...skeletonId("notifications-inbox")} aria-busy="true" aria-label="Loading your notifications">
      <header className={s.head}>
        <h1 className={s.title}>Notifications</h1>
        <button type="button" disabled className={s.markAll}>
          Mark all as read
        </button>
      </header>
      <div className="flex h-[var(--nf-l-m,472px)] flex-col overflow-hidden [visibility:var(--nf-v,hidden)] min-[561px]:h-[var(--nf-l-d,472px)]">
        <Bone className="mt-[18px] h-[33.5px] w-72 max-w-full shrink-0 rounded-full" />
        <div className="mt-[30px] min-h-0 flex-1 animate-pulse rounded-xl bg-[repeating-linear-gradient(to_bottom,rgb(52_34_73/0.07)_0_64px,transparent_64px_76px)] dark:bg-[repeating-linear-gradient(to_bottom,rgb(255_255_255/0.06)_0_64px,transparent_64px_76px)]" />
      </div>
    </div>
  );
}
