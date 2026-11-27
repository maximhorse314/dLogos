import { cn } from "@/utils/utils";
import type { PodiumItem } from "@/lib/play/podium";
import { GoldRingAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { RankBadge } from "@/app/_shared/primitives/RankBadge";

/**
 * The three most-voted at the top right of a hero — the App Router copy of
 * `components/nomination/TopThreePodium.tsx`, same markup and classes: guests on a podcast page (gold rings),
 * shows on a speaker page (violet plates). 2nd, 1st, 3rd from left to right, the leader larger in the middle, each
 * wearing the leaderboard's rank medal on its top-left corner. Names live in each place's tooltip and the link's
 * label. The whole podium is one link down to the full ranking (the original's button scrolls there).
 *
 * Server-rendered: the marks draw their initials under the image, an `AvatarPhoto` that is hidden if it fails
 * (`ImageFallbacks`); a show's mark is the shared `ShowArtwork`.
 */

type Place = 1 | 2 | 3;

// Left to right on the podium: 2nd, 1st, 3rd.
const PODIUM_ORDER: Place[] = [2, 1, 3];
const ORDINAL: Record<Place, string> = { 1: "1st", 2: "2nd", 3: "3rd" };
// Outer mark size in px. Every slot is kept, filled or not, so the leader stays centred over the page's main button.
const MARK_PX: Record<Place, number> = { 1: 64, 2: 48, 3: 48 };
const SLOT: Record<Place, string> = { 1: "w-16", 2: "w-12", 3: "w-12" };
const MARK_BOX: Record<Place, string> = { 1: "h-16 w-16", 2: "h-12 w-12", 3: "h-12 w-12" };
// A show plate's gradient ring and spacer add 5px on each side of the artwork.
const PLATE_INSET_PX = 10;

const count = new Intl.NumberFormat("en-US");

// One row, bottom-aligned: the larger leader stands taller and the three counts share a baseline.
const ROW = "flex items-end justify-center gap-4 self-center";
const PLACE = "flex flex-col items-center gap-1.5";

interface TopThreePodiumProps {
  /** Already the top three, best first (`pickTopThree`). */
  items: PodiumItem[];
  kind: "person" | "show";
  /** What the link does, read after the three places: "See the guest ranking". */
  openLabel: string;
  /** Where the full ranking is (a section anchor). */
  href: string;
}

export function TopThreePodium({ items, kind, openLabel, href }: TopThreePodiumProps) {
  const top = items.slice(0, 3);
  if (top.length === 0) return null;

  const label = `${top.map((n, i) => `${ORDINAL[(i + 1) as Place]} ${n.name}, ${count.format(n.votes)} ${n.votes === 1 ? "vote" : "votes"}`).join("; ")}. ${openLabel}.`;

  return (
    <a
      href={href}
      aria-label={label}
      className={cn(ROW, "group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/60 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent")}
      data-podium={kind}
    >
      {PODIUM_ORDER.map((place) => {
        const item = top[place - 1];
        if (!item) return <span key={place} aria-hidden data-podium-empty className={SLOT[place]} />;
        return (
          <span key={place} data-testid="podium-place" data-place={place} title={item.name} className={cn(PLACE, SLOT[place])}>
            <span className="relative transition-transform duration-200 group-hover:-translate-y-0.5">
              {kind === "person" ? (
                <GoldRingAvatar name={item.name} imageUrl={item.imageUrl} size={place === 1 ? "xl" : "lg"} />
              ) : (
                <ShowArtwork name={item.name} src={item.imageUrl} alt="" width={MARK_PX[place] - PLATE_INSET_PX} frameClassName={MARK_BOX[place]} />
              )}
              <RankBadge
                rank={place}
                size={place === 1 ? "md" : "sm"}
                aria-hidden
                data-podium-rank
                className="absolute -left-1 -top-1 ring-2 ring-white dark:ring-gray-950"
              />
            </span>
            <span
              data-podium-votes
              className={cn(
                "whitespace-nowrap text-xs leading-4 tabular-nums",
                place === 1 ? "font-semibold text-gray-900 dark:text-white" : "font-medium text-gray-500 dark:text-gray-400",
              )}
            >
              {count.format(item.votes)}
            </span>
          </span>
        );
      })}
    </a>
  );
}

/** The loading state: three bare slots, the leader's taller, while the ranking streams in. */
export function TopThreePodiumSkeleton({ kind }: { kind: "person" | "show" }) {
  return (
    <div data-testid="podium-loading" role="status" aria-busy="true" aria-label="Loading the top three" className={ROW}>
      {PODIUM_ORDER.map((place) => (
        <span key={place} className={cn(PLACE, SLOT[place])}>
          <span
            className={cn("animate-pulse bg-gray-200 dark:bg-dld-white/10", kind === "person" ? "rounded-full" : "rounded-xl")}
            style={{ width: MARK_PX[place], height: MARK_PX[place] }}
          />
          <span className="h-4 w-7 animate-pulse rounded bg-gray-200 dark:bg-dld-white/10" />
        </span>
      ))}
    </div>
  );
}

