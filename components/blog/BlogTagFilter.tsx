import type { BlogTag } from "@/interfaces/blog";

interface BlogTagFilterProps {
  tags: BlogTag[];
  activeSlug: string | null;
  onSelect: (slug: string | null) => void;
}

export default function BlogTagFilter({
  tags,
  activeSlug,
  onSelect,
}: BlogTagFilterProps) {
  if (tags.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tags.map((tag) => (
        <button
          key={tag.id}
          onClick={() => onSelect(activeSlug === tag.slug ? null : tag.slug)}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-all duration-200 ${
            activeSlug === tag.slug
              ? "bg-dld-violet/15 text-dld-violetLight border border-dld-violet/40 shadow-sm shadow-dld-violet/10"
              : "bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-dld-white/20"
          }`}
        >
          #{tag.name}
        </button>
      ))}
    </div>
  );
}
