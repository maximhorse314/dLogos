export type PageType = "podcast" | "nomination" | "speaker";

export interface SeedingOverviewRow {
  page_id: string;
  page_type: PageType;
  name: string;
  subtitle: string;
  image_url: string | null;
  href: string;
  section_flags: Record<string, boolean>;
  sections_seeded: number;
  sections_total: number;
  last_seeded_at: string | null;
  nominations_count: number | null;
}

export interface SeedingOverviewResponse {
  rows: SeedingOverviewRow[];
  total: number;
}

export interface SectionMeta {
  key: string;
  label: string;
}
