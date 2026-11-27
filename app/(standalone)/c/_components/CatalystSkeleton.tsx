import { Bone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { Stage } from "./CatalystView";
import s from "./catalyst.module.css";

/**
 * The hero while the page's head read is in flight (the hero region's boundary): the card, the
 * momentum line, the words, the action and "Champion it and", at the sizes of a page nobody has
 * championed yet (the common case: every invite before its yes) on a phone and a laptop (measured on
 * the demo's /c/noraquinn). A championed page has no "Champion it and" list, so it comes in shorter;
 * nothing sits below this skeleton in the shell, so nothing moves (docs/routes/catalyst-claim.md,
 * "Skeleton fit": the page is read per visit, so no fit can arrive before the hero itself).
 */
export function CatalystHeroSkeleton() {
  const bone = "bg-white/[0.06]";
  return (
    <div aria-hidden className={s.layout} {...skeletonId("catalyst-hero")}>
      <div className={s.left}>
        <div className={s.cardStage}>
          <Bone className={`h-[399px] w-full rounded-3xl min-[980px]:h-[375px] ${bone}`} />
        </div>
        <div className={s.momentum}>
          <div className="h-[107px]">
            <Bone className={`mb-4 h-[26px] w-1/2 rounded-full ${bone}`} />
            <Bone className={`mb-3 h-4 w-full rounded ${bone}`} />
            <Bone className={`mb-4 h-2 w-full rounded-full ${bone}`} />
            <Bone className={`h-4 w-2/5 rounded ${bone}`} />
          </div>
        </div>
      </div>
      <div className={s.right}>
        <div className={s.hero}>
          <div className="h-[107px] min-[980px]:h-[208px]">
            <Bone className={`mb-3 h-4 w-32 rounded ${bone}`} />
            <Bone className={`mb-3 h-9 w-full rounded-lg min-[980px]:h-14 ${bone}`} />
            <Bone className={`mb-3 h-9 w-4/5 rounded-lg max-[979px]:hidden min-[980px]:h-14 ${bone}`} />
            <Bone className={`h-4 w-3/4 rounded ${bone}`} />
          </div>
        </div>
        <div className={s.bar0}>
          <Bone className={`h-[82px] w-full rounded-[28px] ${bone}`} />
        </div>
        <div className={s.gets}>
          <Bone className={`mb-[14px] h-8 w-48 rounded-lg min-[980px]:h-[33px] ${bone}`} />
          <div className={s.getList}>
            <Bone className={`h-[138px] w-full rounded-2xl min-[980px]:h-[118px] ${bone}`} />
            <Bone className={`h-[95px] w-full rounded-2xl min-[980px]:h-[75px] ${bone}`} />
            <Bone className={`h-[95px] w-full rounded-2xl min-[980px]:h-[75px] ${bone}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * "Also from" while its own read is in flight: its title and `count` rows (the head read knows how
 * many), each the height of a row whose names fit on one line.
 */
export function CatalystOthersSkeleton({ count }: { count: number }) {
  return (
    <section aria-hidden className={s.sec} {...skeletonId("catalyst-others")}>
      <Bone className="mb-[14px] h-[29px] w-48 rounded-lg bg-white/[0.06]" />
      <div className={s.more}>
        {Array.from({ length: count }, (_, i) => (
          <Bone key={i} className="h-[66px] w-full rounded-[18px] bg-white/[0.06]" />
        ))}
      </div>
    </section>
  );
}

/**
 * The whole page until its viewer hole answers (`page`, for every visitor: the viewer's own version,
 * or the visitor's regions): the same stage as the visitor's page (its top bar, "Live" included, so
 * nothing moves) and the hero's skeleton.
 */
export function CatalystSkeleton() {
  return (
    <Stage>
      <CatalystHeroSkeleton />
    </Stage>
  );
}
