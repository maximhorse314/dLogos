import type { BlogCategory } from "@/interfaces/blog";

interface BlogCategoryFilterProps {
  categories: BlogCategory[];
  activeSlug: string | null;
  onSelect: (slug: string | null) => void;
}

export default function BlogCategoryFilter({
  categories,
  activeSlug,
  onSelect,
}: BlogCategoryFilterProps) {
  const sorted = [...categories].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
      <button
        onClick={() => onSelect(null)}
        className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition-all duration-200 ${
          activeSlug === null
            ? "bg-gradient-to-r from-dld-violetMid to-dld-violetLight text-white shadow-md shadow-dld-violet/20"
            : "bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-dld-white/20 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06]"
        }`}
      >
        All
      </button>
      {sorted.map((cat) => (
        <button
          key={cat.id}
          onClick={() => onSelect(cat.slug)}
          className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition-all duration-200 ${
            activeSlug === cat.slug
              ? "bg-gradient-to-r from-dld-violetMid to-dld-violetLight text-white shadow-md shadow-dld-violet/20"
              : "bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-dld-white/20 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06]"
          }`}
        >
          {cat.name}
        </button>
      ))}
    </div>
  );
}
