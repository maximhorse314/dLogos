/**
 * Rank medal — the App Router copy of `RankBadge` in `components/v3/V3Primitives.tsx`, same classes: gold, silver
 * and bronze for 1st to 3rd, a plain disc after that, and "New" for a rank-0 row. The podium wears it; one badge, so
 * a rank never shows two ways.
 */
const RANK_BADGE_SIZE = { sm: "w-5 h-5 text-[10px]", md: "w-6 h-6 text-[11px]", lg: "w-7 h-7 text-xs" } as const;
const RANK_MEDAL: Record<number, string> = {
  1: "bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-gray-900",
  2: "bg-gradient-to-br from-gray-300 via-gray-200 to-gray-400 text-gray-900",
  3: "bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-white",
};

interface RankBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  rank: number;
  size?: keyof typeof RANK_BADGE_SIZE;
  [data: `data-${string}`]: unknown;
}

export function RankBadge({ rank, size = "md", className = "", ...rest }: RankBadgeProps) {
  if (rank === 0) {
    return (
      <span
        className={`inline-flex items-center justify-center px-2 h-6 rounded-full text-[10px] font-bold bg-dld-violet/15 text-dld-violet border border-dld-violet/30 whitespace-nowrap ${className}`}
        {...rest}
      >
        New
      </span>
    );
  }
  const look = RANK_MEDAL[rank] ?? "bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10";
  return (
    <span className={`inline-flex items-center justify-center rounded-full font-bold ${RANK_BADGE_SIZE[size]} ${look} ${className}`} {...rest}>
      {rank}
    </span>
  );
}
