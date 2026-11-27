export type BlogPostStatus = "draft" | "published" | "archived";
export type BlogPostCreatedBy = "admin" | "agent";

export interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  created_at: string;
}

export interface BlogTag {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  content_md: string | null;
  content_html: string | null;
  cover_image_url: string | null;
  category_id: string | null;
  status: BlogPostStatus;
  author_name: string;
  published_at: string | null;
  meta_title: string | null;
  meta_description: string | null;
  created_by: BlogPostCreatedBy;
  created_at: string;
  updated_at: string;
  // Joined fields
  category?: BlogCategory | null;
  tags?: BlogTag[];
}
