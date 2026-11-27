import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { cn } from "@/utils/utils";

/** `var(<v>, <d>)` text lines in the parent's type, `1lh` each: bars, clipped to the count (the
 *  skeleton fit sets the count, `_lib/skeletonFit.ts`). */
export function LinesBone({ v, d = 1, className, bar = "w-3/4" }: { v: string; d?: number | string; className?: string; bar?: string }) {
  return (
    <div className={cn("overflow-hidden", className)} style={{ height: `calc(var(${v},${d}) * 1lh)` }}>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex h-[1lh] items-center">
          <Bone className={cn("h-[0.7lh] rounded-md", bar)} />
        </div>
      ))}
    </div>
  );
}

/** A box in its real classes (padding, type) around invisible text, filled by a bone: a button, a chip. */
export function BoxBone({ className, text, radius = "rounded-lg" }: { className: string; text: string; radius?: string }) {
  return (
    <span className={cn("relative", className)}>
      <Bone className={cn("absolute inset-0", radius)} />
      <span className="invisible">{text}</span>
    </span>
  );
}
