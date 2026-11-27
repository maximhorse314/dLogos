import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/utils";
import s from "./SectionSkeleton.module.css";

/**
 * THE PAGE'S SKELETONS — shadcn `Skeleton`, shaped like what they stand in for.
 *
 * One rule: a region shows exactly ONE skeleton at a time, and it has the shape
 * (and roughly the height) of the content that replaces it — a section's
 * streaming fallback draws the section frame, heading and body; a tab swap
 * draws only the body rows (the heading and tab bar stay). Tinted with the
 * page's ink, not the theme primary, so they sit quietly on the cream page.
 */

const TINT = "bg-[#342249]/[0.07] dark:bg-white/[0.06]";

/** A bone that brings its own background (a dark page's skeleton) keeps the utility tint, so
 *  `cn` lets its `bg-` win exactly as before. */
const OWN_BACKGROUND = /(^|\s)bg-/;

/**
 * One skeleton bone: the shadcn `Skeleton` look (pulse, `rounded-md` unless the bone names its own
 * radius) with the page's tint, as one CSS-module class (`SectionSkeleton.module.css`). Hundreds of
 * bones a page, each paid in the HTML and again in each RSC payload, so no `style` key is sent
 * when there is none.
 */
export function Bone({ className, style }: { className?: string; style?: React.CSSProperties }) {
  if (className && OWN_BACKGROUND.test(className)) return <Skeleton className={cn(TINT, className)} style={style} />;
  return <div className={cn(s.bone, "rounded-md", className)} {...(style ? { style } : null)} />;
}

/** A bone one text line tall in its parent's type: an invisible `text` sets the box, so the line
 *  keeps its exact height and roughly its width (a live count's skeleton). Phrasing content only
 *  (spans), so it can sit in a `<p>`. */
export function TextBone({ text = "000" }: { text?: string }) {
  return (
    <span className="relative inline-block" aria-hidden="true">
      <span className="invisible">{text}</span>
      <span className={cn("absolute inset-0 rounded-sm", s.bone)} />
    </span>
  );
}

/** The section frame + heading (`SectionShell`): title, subtitle. */
export function SectionHeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-2.5">
        <Bone className="h-7 w-64 max-w-[70vw] rounded-lg" />
        <Bone className="h-4 w-80 max-w-[80vw] rounded-full" />
      </div>
      {action && <Bone className="hidden h-9 w-40 rounded-lg sm:block" />}
    </div>
  );
}

/** An underline tab bar (Supporters / Shape). */
export function TabBarSkeleton({ tabs = 4 }: { tabs?: number }) {
  return (
    <div className="flex gap-8 border-b border-[#342249]/10 pb-4 dark:border-white/10">
      {Array.from({ length: tabs }).map((_, i) => (
        <Bone key={i} className="h-4 w-16 rounded-full" />
      ))}
    </div>
  );
}

/** List rows: avatar + two lines (supporters, topics, activity). */
export function RowsSkeleton({
  rows = 6,
  avatar = "round",
  className,
}: {
  rows?: number;
  avatar?: "round" | "square" | "tall";
  className?: string;
}) {
  const shape = avatar === "round" ? "h-10 w-10 rounded-full" : avatar === "tall" ? "h-[60px] w-12 rounded-lg" : "h-10 w-10 rounded-lg";
  return (
    <div className={cn("space-y-5", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Bone className={cn("shrink-0", shape)} />
          <div className="flex-1 space-y-2">
            <Bone className="h-3.5 w-2/5 rounded-full" />
            <Bone className="h-3 w-1/4 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Cards in a grid (voices, related, sponsors, catalysts). */
export function CardsSkeleton({
  cards = 4,
  className = "grid grid-cols-1 gap-6 md:grid-cols-2",
  cardClassName = "h-44",
}: {
  cards?: number;
  className?: string;
  cardClassName?: string;
}) {
  return (
    <div className={className} aria-busy="true" aria-label="Loading">
      {Array.from({ length: cards }).map((_, i) => (
        <Bone key={i} className={cn("rounded-2xl", cardClassName)} />
      ))}
    </div>
  );
}

/** Paragraph lines. */
export function TextSkeleton({ lines = 4 }: { lines?: number }) {
  const widths = ["w-full", "w-11/12", "w-10/12", "w-3/4", "w-2/3"];
  return (
    <div className="space-y-3">
      {Array.from({ length: lines }).map((_, i) => (
        <Bone key={i} className={cn("h-3.5 rounded-full", i === lines - 1 ? "w-1/2" : widths[i % widths.length])} />
      ))}
    </div>
  );
}

export type SectionSkeletonBody =
  | { kind: "rows"; rows?: number; tabs?: number; avatar?: "round" | "square" | "tall" }
  | { kind: "cards"; cards?: number; className?: string; cardClassName?: string; tabs?: number }
  | { kind: "text"; lines?: number }
  /** Several shapes one under another (a row of cards over paragraph lines). */
  | { kind: "stack"; parts: Exclude<SectionSkeletonBody, { kind: "stack" }>[] }
  /** A section-specific shape (a podium over a table), built from `Bone`s by the page. */
  | { kind: "node"; node: React.ReactNode };

function BodyShapes({ body }: { body: SectionSkeletonBody }) {
  if (body.kind === "stack") return <>{body.parts.map((part, i) => <BodyShapes key={i} body={part} />)}</>;
  if (body.kind === "node") return <>{body.node}</>;
  return (
    <>
      {"tabs" in body && body.tabs ? <TabBarSkeleton tabs={body.tabs} /> : null}
      {body.kind === "rows" && <RowsSkeleton rows={body.rows} avatar={body.avatar} />}
      {body.kind === "cards" && <CardsSkeleton cards={body.cards} className={body.className} cardClassName={body.cardClassName} />}
      {body.kind === "text" && <TextSkeleton lines={body.lines} />}
    </>
  );
}

/**
 * Geometry markers for `npm run check:skeletons`: a skeleton root carries `data-skeleton="<id>"`
 * and the region that replaces it `data-skeleton-target="<id>"`; the script fails when the two
 * boxes differ (docs/playbooks/page.md §5).
 */
export const skeletonId = (id: string | undefined) => (id ? { "data-skeleton": id } : {});
export const skeletonTarget = (id: string) => ({ "data-skeleton-target": id });

/**
 * A section's streaming fallback: the same frame as `SectionShell`
 * (`pt-10 sm:pt-16 border-t`), its heading, and a body of the right kind.
 * `framed={false}` drops the frame, for a page whose sections draw their own
 * (the podcast page's `SectionFrame`). `id` is the section id (`data-skeleton`).
 */
export function SectionSkeleton({
  body,
  action = false,
  framed = true,
  id,
  className,
  bodyClassName,
}: {
  body: SectionSkeletonBody;
  action?: boolean;
  framed?: boolean;
  id?: string;
  /** Extra classes on the root (a section whose frame differs from `SectionShell`'s). */
  className?: string;
  /** The body's measured height per breakpoint (`h-[516px] sm:h-[405px]`): the tab bar and the
   *  body shapes are clipped to it, so the skeleton has the section's final size. The shapes are
   *  enough to fill it: a skeleton is bones to its edge, never blank space. */
  bodyClassName?: string;
}) {
  const shapes = <BodyShapes body={body} />;
  return (
    <div
      {...skeletonId(id)}
      className={cn(framed ? "space-y-8 border-t border-[#342249]/10 pt-10 sm:pt-16 dark:border-white/10" : "space-y-8", className)}
      style={bodyClassName ? undefined : { contentVisibility: "auto" as const }}
      aria-hidden="true"
    >
      <SectionHeaderSkeleton action={action} />
      {bodyClassName ? <div className={cn("space-y-8 overflow-hidden", bodyClassName)}>{shapes}</div> : shapes}
    </div>
  );
}

/** A block of a known height (the stats card, the rail cards). */
export function BlockSkeleton({ className, id }: { className: string; id?: string }) {
  return (
    <div {...skeletonId(id)} aria-hidden="true">
      <Bone className={cn("rounded-xl", className)} />
    </div>
  );
}

export function SectionFailed({ title }: { title?: string }) {
  return (
    <p className="rounded-lg border border-dashed border-gray-300 px-4 py-6 text-sm text-gray-500 dark:border-white/10 dark:text-gray-400">
      {title ? `${title} couldn't load.` : "This section couldn't load."} The rest of the page is unaffected.
    </p>
  );
}
