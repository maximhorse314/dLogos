import Image from "next/image";
import { cn } from "@/utils/utils";

/**
 * The welcome's marks: speakers in their gold ring, shows on their violet plate (the house marks), with no
 * animation library, so the favorites prompt can show a few on /explore without loading one. The animated
 * fan and the constellation (`./ui`) are built from these.
 */

export interface MarkItem {
  src: string;
  name: string;
  kind: "speaker" | "podcast";
}

/** One mark. `spacer` is the gap's color: the surface the mark sits on (onboarding's field by default). */
export function Mark({ item, size, className, spacer = "bg-[#09090b]" }: { item: MarkItem; size: number; className?: string; spacer?: string }) {
  if (item.kind === "speaker") {
    return (
      <div
        className={cn("rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-[0_8px_24px_-8px_rgba(255,204,95,0.35)]", className)}
        style={{ width: size, height: size }}
      >
        <div className={cn("h-full w-full rounded-full p-[2px]", spacer)}>
          <Image src={item.src} alt="" width={size * 2} height={size * 2} className="h-full w-full rounded-full object-cover" />
        </div>
      </div>
    );
  }
  const outer = Math.round(size * 0.24);
  return (
    <div
      className={cn("p-[2px] shadow-[0_8px_24px_-8px_rgba(130,107,255,0.45)]", className)}
      style={{ width: size, height: size, borderRadius: outer, background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
    >
      <div className={cn("h-full w-full p-[2px]", spacer)} style={{ borderRadius: outer - 2 }}>
        <Image src={item.src} alt="" width={size * 2} height={size * 2} className="h-full w-full object-cover" style={{ borderRadius: outer - 4 }} />
      </div>
    </div>
  );
}

/** The fan above the welcome's heading: shows and speakers taking turns, the largest in the middle. */
export const STRIP: { item: MarkItem; size: number }[] = [
  { item: { src: "/podcasts/all_in.jpg", name: "All-In Podcast", kind: "podcast" }, size: 40 },
  { item: { src: "/faces/obama.jpg", name: "Obama", kind: "speaker" }, size: 48 },
  { item: { src: "/podcasts/the_joe_rogan_experience.webp", name: "Joe Rogan Experience", kind: "podcast" }, size: 56 },
  { item: { src: "/faces/sam_altman.jpg", name: "Sam Altman", kind: "speaker" }, size: 64 },
  { item: { src: "/podcasts/lex_fridman_podcast.webp", name: "Lex Fridman Podcast", kind: "podcast" }, size: 56 },
  { item: { src: "/faces/beyonce.jpg", name: "Beyonce", kind: "speaker" }, size: 48 },
  { item: { src: "/podcasts/huberman_lab.jpg", name: "Huberman Lab", kind: "podcast" }, size: 40 },
];

/** The small fan, standing still: the middle five at about two thirds the size (the favorites prompt). */
export function MarkFan({ className, spacer }: { className?: string; spacer?: string }) {
  const middle = (FAN.length - 1) / 2;
  return (
    <div className={cn("flex items-center", className)} aria-hidden data-onboarding-marks>
      {FAN.map(({ item, size }, i) => (
        <div key={item.src} className="relative" style={{ marginLeft: i ? -FAN_OVERLAP : 0, zIndex: 10 - Math.abs(middle - i) }}>
          <Mark item={item} size={fanSize(size)} spacer={spacer} />
        </div>
      ))}
    </div>
  );
}

const FAN = STRIP.slice(1, 6);
const FAN_OVERLAP = 7;
const fanSize = (size: number) => Math.round(size * 0.66);

/** `MarkFan`'s box, for a skeleton of the favorites prompt. */
export const MARK_FAN_BOX = {
  width: FAN.reduce((sum, { size }) => sum + fanSize(size), 0) - FAN_OVERLAP * (FAN.length - 1),
  height: Math.max(...FAN.map(({ size }) => fanSize(size))),
};
