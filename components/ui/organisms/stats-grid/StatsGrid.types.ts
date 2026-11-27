export interface StatItem {
  icon: string;
  value: number;
  label: string;
}

export interface StatsGridProps {
  stats: StatItem[];
  className?: string;
  itemClassName?: string;
}

