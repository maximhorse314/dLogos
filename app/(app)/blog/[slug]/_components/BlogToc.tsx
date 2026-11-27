"use client";

import { useEffect, useState } from "react";
import type { TocItem } from "../_lib/content";

/**
 * Sticky table of contents — copy of `components/blog/BlogToc.tsx` with the
 * same markup and classes. The items come from the server (`extractToc`), so
 * the list is in the first paint; the island only keeps the scroll-spy, which
 * highlights the section in view via IntersectionObserver. The page renders it
 * only when there are at least 3 headings (the original's `minHeadings`).
 * Hidden under md (article collapses to single column).
 */
export function BlogToc({ items }: { items: TocItem[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  // Track which heading is currently in view.
  useEffect(() => {
    const headings = items.map((i) => document.getElementById(i.id)).filter((h): h is HTMLElement => !!h);
    if (headings.length === 0) return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        // Pick the first visible heading in document order, else fall back to
        // the last heading scrolled past.
        if (visible.size > 0) {
          const firstVisible = items.find((i) => visible.has(i.id));
          if (firstVisible) setActiveId(firstVisible.id);
        } else {
          const scrollY = window.scrollY + 200;
          let passed: string | null = null;
          for (const h of headings) {
            if (h.offsetTop <= scrollY) passed = h.id;
            else break;
          }
          if (passed) setActiveId(passed);
        }
      },
      { rootMargin: "-100px 0px -65% 0px", threshold: 0 },
    );
    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [items]);

  return (
    <aside className="hidden md:block sticky top-24 self-start font-sans">
      <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-dld-textMute mb-4 pb-3 border-b border-dld-rule/[0.12]">
        In this article
      </div>
      <ul className="list-none p-0 m-0">
        {items.map((item) => (
          <li key={item.id} className="mb-3">
            <a
              href={`#${item.id}`}
              className={`block text-[13px] leading-[1.4] pl-3 border-l-2 transition-colors ${
                activeId === item.id
                  ? "text-dld-violet border-dld-violet font-semibold"
                  : "text-dld-textSoft border-dld-rule/[0.12] hover:text-dld-violet hover:border-dld-violet"
              }`}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
