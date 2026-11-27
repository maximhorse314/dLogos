import { useEffect, useState } from "react";

interface TocItem {
  id: string;
  text: string;
}

interface BlogTocProps {
  /** Selector for the article container whose h2s we should scan. */
  containerSelector: string;
  /** Minimum number of headings to render the TOC. Defaults to 3. */
  minHeadings?: number;
}

/**
 * Sticky table of contents built client-side from the rendered article's
 * h2[id] elements. Highlights the section currently in view via
 * IntersectionObserver. Hidden under md (article collapses to single column).
 */
export default function BlogToc({
  containerSelector,
  minHeadings = 3,
}: BlogTocProps) {
  const [items, setItems] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Discover h2[id] elements once after mount.
  useEffect(() => {
    const container = document.querySelector(containerSelector);
    if (!container) return;
    const hs = Array.from(container.querySelectorAll<HTMLHeadingElement>("h2[id]"));
    setItems(
      hs.map((h) => ({
        id: h.id,
        // .num spans hold "§ 02 / Mechanics" — exclude them from the TOC label.
        text:
          (h.querySelector(".num")
            ? h.textContent
                ?.replace(h.querySelector(".num")?.textContent ?? "", "")
                .trim()
            : h.textContent?.trim()) ?? "",
      })),
    );
  }, [containerSelector]);

  // Track which heading is currently in view.
  useEffect(() => {
    if (items.length < minHeadings) return;
    const headings = items
      .map((i) => document.getElementById(i.id))
      .filter((h): h is HTMLElement => !!h);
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
          // Determine the most recently passed heading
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
  }, [items, minHeadings]);

  if (items.length < minHeadings) return null;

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
