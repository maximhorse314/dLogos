export interface Metric {
  value: number;
  label: string;
  prefix?: string; // e.g., "+" for "+15,475 Shares"
}

export interface CommunityGrowthCardProps {
  title: string;
  description: string;
  metrics: Metric[];
  avatars: Array<{
    src: string;
    alt: string;
    name?: string;
  }>;
  className?: string;
}

