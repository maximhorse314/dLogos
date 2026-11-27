// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { BlogPost, BlogPostStatus } from "@/interfaces/blog";

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.message || errorData.error || "Failed to fetch");
  }
  return response.json();
};

interface UseBlogPostsOptions {
  status?: BlogPostStatus | "all";
  category_id?: string;
  tag_id?: string;
  page?: number;
  per_page?: number;
  sort?: "newest" | "oldest";
  search?: string;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useBlogPosts(options: UseBlogPostsOptions = {}) {
  const params = new URLSearchParams();
  if (options.status) params.set("status", options.status);
  if (options.category_id) params.set("category_id", options.category_id);
  if (options.tag_id) params.set("tag_id", options.tag_id);
  if (options.page) params.set("page", String(options.page));
  if (options.per_page) params.set("per_page", String(options.per_page));
  if (options.sort) params.set("sort", options.sort);
  if (options.search) params.set("search", options.search);

  const queryString = params.toString();
  const url = `/api/v2/blog/posts${queryString ? `?${queryString}` : ""}`;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });

  return {
    posts: (data?.data?.posts as BlogPost[]) || [],
    pagination: data?.data?.pagination || { total: 0, page: 1, per_page: 10, total_pages: 0 },
    isLoading,
    error,
    mutate,
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useBlogPostBySlug(slug: string | null) {
  const url = slug ? `/api/v2/blog/posts/by-slug/${slug}` : null;

  const { data, error, isLoading } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });

  return {
    post: (data?.data?.post as BlogPost) || null,
    isLoading,
    error,
  };
}
